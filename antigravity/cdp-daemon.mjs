#!/usr/bin/env node
/**
 * Antigravity Holiday Frost — Zero-Dependency Live CDP Injector Daemon (antigravity/cdp-daemon.mjs)
 *
 * Uses Node 22+ built-in WebSocket to attach to Antigravity's local CDP endpoint without
 * touching Antigravity binaries or interfering with other CDP plugins (e.g. antigravity-codex-theme).
 *
 * Usage:
 *   node antigravity/cdp-daemon.mjs [--once] [--uninstall-live] [--port 9222] [--channel auto] [--quiet]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig, writeConfig, resolveConfigPath, getConfigMtimeSignature } from '../src/config-store.mjs';
import { probeActiveTargets } from './cdp-discovery.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const ENGINE_PATH = path.join(REPO_ROOT, 'src', 'engine-core.js');
const BOOTSTRAP_PATH = path.join(__dirname, 'runtime-bootstrap.js');

export const PID_FILE_PATH = path.join(os.homedir(), '.gemini', 'antigravity', 'holiday-frost-daemon.pid');

function parseCliArgs(argv = process.argv.slice(2)) {
  const has = (flag) => argv.includes(flag);
  const get = (flag, fallback = null) => {
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === flag && i + 1 < argv.length) return argv[i + 1];
      if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1);
    }
    return fallback;
  };
  const rawPort = get('--port', null);
  return {
    once: has('--once'),
    uninstallLive: has('--uninstall-live'),
    quiet: has('--quiet'),
    port: rawPort ? Number.parseInt(rawPort, 10) : null,
    channel: get('--channel', 'auto'),
    configPath: get('--config', '')
  };
}

function buildInjectedBundle(configObj) {
  const engineSrc = fs.readFileSync(ENGINE_PATH, 'utf8');
  const bootstrapSrc = fs.readFileSync(BOOTSTRAP_PATH, 'utf8');
  const bootJson = JSON.stringify(configObj);
  return `globalThis.__AG_HOLIDAY_FROST_BOOT_CONFIG__ = ${bootJson};\n${engineSrc}\n${bootstrapSrc}\n`;
}

function buildConfigSyncSnippet(configObj) {
  const payload = JSON.stringify(configObj);
  return `if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__) { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.updateConfig(${payload}); }`;
}

function buildDestroySnippet() {
  return `if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__) { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.destroy(); }`;
}

/**
 * Lightweight native-WebSocket CDP client for one page target.
 */
class CdpTargetSession {
  constructor(target, { onSaveConfig, onClosed }) {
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
      this._ws.send(JSON.stringify({ id, method, params }));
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

  async evaluate(expression) {
    return this.send('Runtime.evaluate', {
      expression,
      awaitPromise: false,
      silent: true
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

async function runUninstallLive(opts) {
  const probe = await probeActiveTargets({ channel: opts.channel, explicitPort: opts.port });
  if (probe.targets.length === 0) {
    if (!opts.quiet) console.log('[holiday-frost] No active Antigravity CDP targets found.');
    return 0;
  }
  let cleaned = 0;
  for (const target of probe.targets) {
    const session = new CdpTargetSession(target, {});
    try {
      await session.connect();
      await session.evaluate(buildDestroySnippet());
      cleaned++;
    } catch {
      // Ignore unreachable single target
    } finally {
      session.close();
    }
  }
  if (!opts.quiet) {
    console.log(`[holiday-frost] Removed live overlay from ${cleaned} target(s) on port ${probe.port}.`);
  }
  return cleaned;
}

async function main() {
  const opts = parseCliArgs();
  const configPath = resolveConfigPath(opts.configPath);

  if (opts.uninstallLive) {
    await runUninstallLive(opts);
    return;
  }

  let currentConfig = readConfig(configPath);
  let lastConfigSig = getConfigMtimeSignature(configPath);
  const sessions = new Map(); // targetId -> CdpTargetSession
  let activePort = null;

  const log = (msg) => {
    if (!opts.quiet) console.log(msg);
  };

  const broadcastConfig = async (cfg, skipTargetId = null) => {
    const snippet = buildConfigSyncSnippet(cfg);
    for (const [tid, sess] of sessions.entries()) {
      if (tid === skipTargetId) continue;
      try {
        await sess.evaluate(snippet);
      } catch {}
    }
  };

  const handleSaveFromRenderer = (partialCfg, sourceTargetId) => {
    currentConfig = writeConfig(partialCfg, configPath);
    lastConfigSig = getConfigMtimeSignature(configPath);
    void broadcastConfig(currentConfig, sourceTargetId);
  };

  const syncTargets = async () => {
    const probe = await probeActiveTargets({ channel: opts.channel, explicitPort: opts.port });
    if (probe.targets.length === 0) return 0;

    if (probe.port !== activePort) {
      activePort = probe.port;
      log(`[holiday-frost] Connected to Antigravity CDP on 127.0.0.1:${probe.port} (${probe.source})`);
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
  };

  if (opts.once) {
    const count = await syncTargets();
    log(`[holiday-frost] One-shot inject completed (${count} target(s) updated).`);
    for (const sess of sessions.values()) sess.close();
    return;
  }

  // Write PID file for clean management by install.mjs
  try {
    fs.mkdirSync(path.dirname(PID_FILE_PATH), { recursive: true });
    fs.writeFileSync(PID_FILE_PATH, String(process.pid), 'utf8');
  } catch {}

  const cleanupAndExit = () => {
    for (const sess of sessions.values()) sess.close();
    sessions.clear();
    try {
      if (fs.existsSync(PID_FILE_PATH) && fs.readFileSync(PID_FILE_PATH, 'utf8').trim() === String(process.pid)) {
        fs.unlinkSync(PID_FILE_PATH);
      }
    } catch {}
    process.exit(0);
  };

  process.on('SIGINT', cleanupAndExit);
  process.on('SIGTERM', cleanupAndExit);

  await syncTargets();

  // Poll targets every 4s (quiet) and hot-reload config file every 1s
  setInterval(() => {
    void syncTargets();
  }, 4000);

  setInterval(() => {
    const nextSig = getConfigMtimeSignature(configPath);
    if (nextSig !== lastConfigSig) {
      lastConfigSig = nextSig;
      currentConfig = readConfig(configPath);
      void broadcastConfig(currentConfig);
    }
  }, 1000);
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[holiday-frost] Fatal error: ${err.message}`);
    process.exit(1);
  });
}
