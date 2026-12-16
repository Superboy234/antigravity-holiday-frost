/**
 * Antigravity Holiday Frost — Reusable Zero-Dependency CDP Bridge (antigravity/cdp-bridge.mjs)
 *
 * Shared by both the standalone CLI daemon (cdp-daemon.mjs) and the managed
 * official Sidecar Studio server (studio-server.mjs --with-cdp).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig, writeConfig, resolveConfigPath, getConfigMtimeSignature } from '../src/config-store.mjs';
import { probeActiveTargets } from './cdp-discovery.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENGINE_PATH = path.join(ROOT_DIR, 'src', 'engine-core.js');
const BOOTSTRAP_PATH = path.join(__dirname, 'runtime-bootstrap.js');

export function buildInjectedBundle(configObj) {
  const engineSrc = fs.readFileSync(ENGINE_PATH, 'utf8');
  const bootstrapSrc = fs.readFileSync(BOOTSTRAP_PATH, 'utf8');
  const bootJson = JSON.stringify(configObj);
  return `globalThis.__AG_HOLIDAY_FROST_BOOT_CONFIG__ = ${bootJson};\n${engineSrc}\n${bootstrapSrc}\n`;
}

export function buildConfigSyncSnippet(configObj) {
  const payload = JSON.stringify(configObj);
  return `if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__) { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.updateConfig(${payload}); }`;
}

export function buildDestroySnippet() {
  return `if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__) { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.destroy(); }`;
}

/**
 * Lightweight native-WebSocket CDP session for a single Electron/Chromium page target.
 */
export class CdpTargetSession {
  constructor(target, { onSaveConfig, onClosed } = {}) {
    this.targetId = target.id;
    this.wsUrl = target.webSocketDebuggerUrl;
    this.url = target.url;
    this._onSaveConfig = onSaveConfig;
    this._onClosed = onClosed;
    this._ws = null;
    this._nextId = 1;
    this._pending = new Map();
    this._closed = false;
  }

  connect(timeoutMs = 3500) {
    return new Promise((resolve, reject) => {
      if (typeof globalThis.WebSocket !== 'function') {
        reject(new Error('Node.js >= 22 with built-in WebSocket is required'));
        return;
      }
      const ws = new globalThis.WebSocket(this.wsUrl);
      this._ws = ws;
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {}
          reject(new Error(`CDP connect timeout for ${this.targetId}`));
        }
      }, timeoutMs);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve();
        }
      });

      ws.addEventListener('message', (event) => {
        this._handleMessage(String(event.data || ''));
      });

      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error('CDP WebSocket error'));
        }
      });

      ws.addEventListener('close', () => {
        clearTimeout(timer);
        this._cleanupPending();
        if (!this._closed) {
          this._closed = true;
          this._onClosed?.(this.targetId);
        }
      });
    });
  }

  _cleanupPending() {
    for (const [, entry] of this._pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('CDP session closed'));
    }
    this._pending.clear();
  }

  _handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (typeof msg.id === 'number' && this._pending.has(msg.id)) {
      const entry = this._pending.get(msg.id);
      this._pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        entry.reject(new Error(msg.error.message || 'CDP command failed'));
      } else {
        entry.resolve(msg.result || {});
      }
      return;
    }

    if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agHolidayFrostSaveConfig') {
      try {
        const parsed = JSON.parse(String(msg.params.payload || '{}'));
        this._onSaveConfig?.(parsed, this.targetId);
      } catch {}
    }
  }

  send(method, params = {}, timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      if (!this._ws || this._ws.readyState !== 1) {
        reject(new Error('CDP socket is not open'));
        return;
      }
      const id = this._nextId++;
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, timeoutMs);
      this._pending.set(id, { resolve, reject, timer });
      try {
        this._ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(err);
      }
    });
  }

  async inject(bundleSource) {
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Runtime.addBinding', { name: '__agHolidayFrostSaveConfig' });
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: bundleSource });
    await this.send('Runtime.evaluate', {
      expression: bundleSource,
      awaitPromise: false,
      silent: true
    });
  }

  async evaluate(expression, returnByValue = false) {
    return this.send('Runtime.evaluate', {
      expression,
      awaitPromise: false,
      silent: true,
      returnByValue
    });
  }

  close() {
    this._closed = true;
    this._cleanupPending();
    try {
      this._ws?.close();
    } catch {}
  }
}

export async function removeLiveOverlay({ channel = 'auto', explicitPort = null } = {}) {
  const probe = await probeActiveTargets({ channel, explicitPort });
  if (probe.targets.length === 0) {
    return { port: null, cleaned: 0 };
  }
  let cleaned = 0;
  for (const target of probe.targets) {
    const session = new CdpTargetSession(target);
    try {
      await session.connect();
      await session.evaluate(buildDestroySnippet());
      cleaned++;
    } catch {
      // Ignore single unreachable target
    } finally {
      session.close();
    }
  }
  return { port: probe.port, cleaned };
}

export function createCdpBridge({
  configPath = resolveConfigPath(),
  channel = 'auto',
  explicitPort = null,
  pollTargetMs = 4000,
  pollConfigMs = 1000,
  logger = null
} = {}) {
  let currentConfig = readConfig(configPath);
  let lastConfigSig = getConfigMtimeSignature(configPath);
  let activePort = null;
  let activeSource = null;
  let targetTimer = null;
  let configTimer = null;
  let syncing = false;
  let stopped = false;
  const sessions = new Map();

  async function broadcastConfig(cfg, skipTargetId = null) {
    currentConfig = cfg;
    lastConfigSig = getConfigMtimeSignature(configPath);
    const snippet = buildConfigSyncSnippet(cfg);
    for (const [tid, sess] of sessions.entries()) {
      if (tid === skipTargetId) continue;
      try {
        await sess.evaluate(snippet);
      } catch {}
    }
  }

  function handleSaveFromRenderer(partialCfg, sourceTargetId) {
    const saved = writeConfig(partialCfg, configPath);
    void broadcastConfig(saved, sourceTargetId);
  }

  async function syncTargets() {
    if (stopped || syncing) return 0;
    syncing = true;
    try {
      const probe = await probeActiveTargets({ channel, explicitPort });
      if (probe.targets.length === 0) return 0;

      if (probe.port !== activePort) {
        activePort = probe.port;
        activeSource = probe.source;
        logger?.(`[holiday-frost] Connected to Antigravity CDP on 127.0.0.1:${probe.port} (${probe.source})`);
      }

      const bundle = buildInjectedBundle(currentConfig);
      let injectedNow = 0;
      for (const target of probe.targets) {
        if (sessions.has(target.id)) continue;
        const session = new CdpTargetSession(target, {
          onSaveConfig: handleSaveFromRenderer,
          onClosed: (tid) => {
            sessions.delete(tid);
          }
        });
        try {
          await session.connect();
          await session.inject(bundle);
          sessions.set(target.id, session);
          injectedNow++;
        } catch {
          session.close();
        }
      }
      return injectedNow;
    } catch {
      return 0;
    } finally {
      syncing = false;
    }
  }

  function start() {
    stopped = false;
    void syncTargets();
    if (!targetTimer) {
      targetTimer = setInterval(() => {
        void syncTargets();
      }, pollTargetMs);
      targetTimer.unref?.();
    }
    if (!configTimer) {
      configTimer = setInterval(() => {
        const nextSig = getConfigMtimeSignature(configPath);
        if (nextSig !== lastConfigSig) {
          lastConfigSig = nextSig;
          const fresh = readConfig(configPath);
          void broadcastConfig(fresh);
        }
      }, pollConfigMs);
      configTimer.unref?.();
    }
  }

  function stop() {
    stopped = true;
    if (targetTimer) {
      clearInterval(targetTimer);
      targetTimer = null;
    }
    if (configTimer) {
      clearInterval(configTimer);
      configTimer = null;
    }
    for (const sess of sessions.values()) sess.close();
    sessions.clear();
  }

  function getStatus() {
    return {
      port: activePort,
      source: activeSource,
      connectedTargets: sessions.size
    };
  }

  return {
    start,
    stop,
    syncTargets,
    broadcastConfig,
    getStatus
  };
}
