/**
 * Antigravity Holiday Frost — Reusable Zero-Dependency CDP Bridge (antigravity/cdp-bridge.mjs)
 *
 * Features:
 *   - Built-in Node >= 22 WebSocket CDP client (zero external npm packages)
 *   - Reload-proof injection: every new document is injected at DOM-ready with the config that is current
 *     at that moment, and the target poll re-injects any window whose runtime is gone (nothing is
 *     registered to run in future documents, so no stale config or build meta can be replayed)
 *   - Event-driven fs.watch hot-reload (0 idle statSync syscalls; automatic fallback polling)
 *   - Lazy bundle construction (0 disk reads / allocations when all targets are already attached)
 *   - Adaptive target probe cadence (15s when connected; exponential backoff when idle)
 *   - Bidirectional RPC binding (__agHolidayFrostAction) for in-UI hot reload & GitHub updates
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig, writeConfig, resolveConfigPath, getConfigMtimeSignature } from '../src/config-store.mjs';
import { probeActiveTargets, isEligibleAntigravityTarget } from './cdp-discovery.mjs';
import { getLocalBuildInfo, checkForUpdates, applyUpdate } from './updater.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENGINE_PATH = path.join(ROOT_DIR, 'src', 'engine-core.js');
const BOOTSTRAP_PATH = path.join(__dirname, 'runtime-bootstrap.js');
const PKG_PATH = path.join(ROOT_DIR, 'package.json');

export function getSourceBundleSignature() {
  const parts = [];
  for (const p of [ENGINE_PATH, BOOTSTRAP_PATH, PKG_PATH]) {
    try {
      const st = fs.statSync(p, { throwIfNoEntry: false });
      parts.push(st ? `${st.mtimeMs}:${st.size}` : '0:0');
    } catch {
      parts.push('0:0');
    }
  }
  return parts.join('|');
}

export function buildInjectedBundle(configObj, meta = {}) {
  const engineSrc = fs.readFileSync(ENGINE_PATH, 'utf8');
  const bootstrapSrc = fs.readFileSync(BOOTSTRAP_PATH, 'utf8');
  const bootJson = JSON.stringify(configObj);
  const metaJson = JSON.stringify(meta);
  return `globalThis.__AG_HOLIDAY_FROST_BOOT_CONFIG__ = ${bootJson};\nglobalThis.__AG_HOLIDAY_FROST_META__ = ${metaJson};\n${engineSrc}\n${bootstrapSrc}\n`;
}

export function buildConfigSyncSnippet(configObj) {
  const payload = JSON.stringify(configObj);
  return `if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__) { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.updateConfig(${payload}); }`;
}

export function buildActionResultSnippet(reqId, resultObj) {
  const payload = JSON.stringify({ reqId, result: resultObj });
  return `if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__ && typeof globalThis.__AG_HOLIDAY_FROST_RUNTIME__.onHostActionResult === 'function') { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.onHostActionResult(${payload}); }`;
}

export function buildDestroySnippet() {
  return `if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__) { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.destroy(); }`;
}

/** Evaluated by value on every target poll: 'object' while the runtime is alive in the current document. */
export const RUNTIME_HEALTH_EXPRESSION = 'typeof globalThis.__AG_HOLIDAY_FROST_RUNTIME__';

/** The bundle reached the page but threw while booting (Runtime.evaluate answered with exceptionDetails). */
export class CdpInjectionError extends Error {
  constructor(exceptionDetails) {
    const detail = exceptionDetails?.exception?.description || exceptionDetails?.text || 'unknown exception';
    super(`Bundle threw in the page: ${String(detail).split('\n')[0].slice(0, 200)}`);
    this.name = 'CdpInjectionError';
    this.exceptionDetails = exceptionDetails || null;
  }
}

export class CdpTargetSession {
  constructor(target, { onSaveConfig, onAction, onClosed, onDomReady, WebSocketImpl = null } = {}) {
    this.targetId = target.id;
    this.wsUrl = target.webSocketDebuggerUrl;
    // Main-frame URL; kept current from Page.frameNavigated so eligibility can be re-checked later
    this.url = target.url;
    this._onSaveConfig = onSaveConfig;
    this._onAction = onAction;
    this._onClosed = onClosed;
    this._onDomReady = onDomReady;
    // Optional WebSocket constructor (tests); the Node >= 22 built-in is looked up at connect time
    this._WebSocketImpl = typeof WebSocketImpl === 'function' ? WebSocketImpl : null;
    this._ws = null;
    this._nextId = 1;
    this._pending = new Map();
    this._closed = false;
    this._prepared = false;
  }

  connect(timeoutMs = 3500) {
    return new Promise((resolve, reject) => {
      const WebSocketCtor = this._WebSocketImpl || globalThis.WebSocket;
      if (typeof WebSocketCtor !== 'function') {
        reject(new Error('Node.js >= 22 with built-in WebSocket is required'));
        return;
      }
      const ws = new WebSocketCtor(this.wsUrl);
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

    if (msg.method === 'Runtime.bindingCalled') {
      const name = msg.params?.name;
      if (name === '__agHolidayFrostSaveConfig') {
        try {
          const parsed = JSON.parse(String(msg.params.payload || '{}'));
          this._onSaveConfig?.(parsed, this.targetId);
        } catch {}
      } else if (name === '__agHolidayFrostAction') {
        try {
          const parsed = JSON.parse(String(msg.params.payload || '{}'));
          this._onAction?.(parsed, this.targetId);
        } catch {}
      }
      return;
    }

    if (msg.method === 'Page.frameNavigated') {
      const frame = msg.params?.frame;
      if (frame && !frame.parentId && typeof frame.url === 'string') {
        this.url = frame.url;
      }
      return;
    }

    if (msg.method === 'Page.domContentEventFired') {
      // Fired once per main-frame document (window reload, hub re-navigation after a language-server
      // restart): the previous runtime died with the old document and <body> exists now.
      try {
        this._onDomReady?.(this.targetId);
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

  /** Enable the domains whose events the bridge needs and expose the host bindings (once per session). */
  async prepare() {
    if (this._prepared) return;
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Runtime.addBinding', { name: '__agHolidayFrostSaveConfig' });
    await this.send('Runtime.addBinding', { name: '__agHolidayFrostAction' });
    this._prepared = true;
  }

  /**
   * Evaluate the bundle in the current document of the main frame.
   *
   * Nothing is registered with Page.addScriptToEvaluateOnNewDocument: such a script would run before
   * <body> exists, in every frame and on whatever URL the target visits next, and would replay the
   * config and build meta of the moment it was registered. The bridge re-injects on
   * Page.domContentEventFired instead, with a bundle assembled from the then-current state.
   *
   * Rejects with CdpInjectionError when the bundle throws inside the page.
   */
  async inject(bundleSource, isHotReload = false) {
    if (!isHotReload || !this._prepared) {
      await this.prepare();
    }
    const res = await this.send('Runtime.evaluate', {
      expression: bundleSource,
      awaitPromise: false,
      silent: true
    });
    if (res && res.exceptionDetails) {
      throw new CdpInjectionError(res.exceptionDetails);
    }
  }

  async evaluate(expression, returnByValue = false, timeoutMs = 4000) {
    return this.send(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise: false,
        silent: true,
        returnByValue
      },
      timeoutMs
    );
  }

  close() {
    this._closed = true;
    this._cleanupPending();
    try {
      this._ws?.close();
    } catch {}
  }
}

export async function removeLiveOverlay({
  channel = 'auto',
  explicitPort = null,
  probe: probeTargets = probeActiveTargets,
  WebSocketImpl = null
} = {}) {
  const probe = await probeTargets({ channel, explicitPort });
  if (probe.targets.length === 0) {
    return { port: null, cleaned: 0 };
  }
  let cleaned = 0;
  for (const target of probe.targets) {
    const session = new CdpTargetSession(target, { WebSocketImpl });
    try {
      await session.connect();
      await session.evaluate(buildDestroySnippet());
      cleaned++;
    } catch {
      // Ignore unreachable target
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
  pollTargetMs = 15000,
  idleRetryMinMs = 3000,
  idleRetryMaxMs = 12000,
  fallbackPollConfigMs = 5000,
  onRestartRequested = null,
  logger = null,
  // Injection seams (tests / embedders); the defaults keep the production behaviour
  probe: probeTargets = probeActiveTargets,
  WebSocketImpl = null,
  getBuildInfo = getLocalBuildInfo
} = {}) {
  const HEALTH_PROBE_TIMEOUT_MS = 2500;
  const MAX_INJECT_SKIP_POLLS = 20;
  let currentConfig = readConfig(configPath);
  let lastConfigSig = getConfigMtimeSignature(configPath);
  let lastSourceSig = getSourceBundleSignature();
  let activePort = null;
  let activeSource = null;
  let targetTimer = null;
  let fallbackConfigTimer = null;
  let configDebounceTimer = null;
  let sourceDebounceTimer = null;
  let idleRetryDelayMs = idleRetryMinMs;
  let syncing = false;
  let reloading = false;
  let queuedReload = null; // { reason, promise, resolve }: at most one follow-up pass waits for the running one
  let stopped = false;
  let hotReloadCount = 0;
  let cachedBuildMeta = null;
  const sessions = new Map();
  const injectStates = new WeakMap(); // session -> { chain, failures, skipPolls }
  const watchers = [];

  function injectStateOf(sess) {
    let st = injectStates.get(sess);
    if (!st) {
      st = { chain: Promise.resolve(), failures: 0, skipPolls: 0 };
      injectStates.set(sess, st);
    }
    return st;
  }

  function isInjectable(sess) {
    return isEligibleAntigravityTarget({ type: 'page', url: sess.url, webSocketDebuggerUrl: sess.wsUrl });
  }

  /**
   * Boot the bundle in one window. The bundle is assembled when the injection actually runs, from the
   * config and build meta that are current then, and injections into the same window are serialised,
   * so whichever runs last is never older than the one before it.
   *
   * Resolves true when the runtime booted and false when the bundle threw inside the page; rejects on
   * transport errors (socket closed, CDP timeout). `meta` is only passed by hot reloads: every other
   * boot drops lastReloadReason so a fresh document does not replay a "hot reloaded" notice.
   */
  function injectSession(sess, { firstAttach = false, meta = null } = {}) {
    const st = injectStateOf(sess);
    const run = async () => {
      if (stopped) return false;
      let bootMeta = meta;
      if (!bootMeta) {
        const { lastReloadReason: _dropped, ...rest } = cachedBuildMeta || (await refreshBuildMeta());
        bootMeta = rest;
      }
      const bundle = buildInjectedBundle(currentConfig, bootMeta);
      try {
        await sess.inject(bundle, !firstAttach);
      } catch (err) {
        if (!(err instanceof CdpInjectionError)) throw err;
        st.failures += 1;
        // Retry on the next poll, then after 1, 3, 7, 15 and at most MAX_INJECT_SKIP_POLLS skipped polls
        st.skipPolls = Math.min(MAX_INJECT_SKIP_POLLS, 2 ** (st.failures - 1) - 1);
        if (st.failures === 1) {
          logger?.(`[holiday-frost] ${err.message} (target ${sess.targetId}); will retry.`);
        }
        return false;
      }
      st.failures = 0;
      st.skipPolls = 0;
      return true;
    };
    const result = st.chain.then(run);
    st.chain = result.then(
      () => {},
      () => {}
    );
    return result;
  }

  function handleDomReady(targetId) {
    const sess = sessions.get(targetId);
    if (stopped || !sess || !isInjectable(sess)) return;
    injectSession(sess).then(
      (booted) => {
        if (booted) logger?.(`[holiday-frost] Re-injected target ${targetId} after a page load.`);
      },
      () => {}
    );
  }

  async function probeRuntime(sess) {
    try {
      const res = await sess.evaluate(RUNTIME_HEALTH_EXPRESSION, true, HEALTH_PROBE_TIMEOUT_MS);
      if (!res || res.exceptionDetails) return 'unknown';
      return res.result?.value === 'object' ? 'alive' : 'missing';
    } catch {
      // Busy or closing renderer: not evidence that the runtime is gone
      return 'unknown';
    }
  }

  /**
   * Health check that rides on the target poll (no timer of its own): one by-value `typeof` per attached
   * window that discovery still lists as eligible. A window whose runtime is gone (DOM-ready event
   * missed, earlier boot threw) gets the bundle again, so it heals within one poll.
   */
  async function repairAttachedSessions(targets) {
    const due = [];
    for (const target of targets) {
      const sess = sessions.get(target.id);
      if (!sess) continue;
      if (typeof target.url === 'string' && target.url) sess.url = target.url;
      const st = injectStateOf(sess);
      if (st.skipPolls > 0) {
        st.skipPolls -= 1;
        continue;
      }
      due.push(sess);
    }
    if (due.length === 0) return 0;
    const verdicts = await Promise.all(due.map(probeRuntime));
    let repaired = 0;
    for (let i = 0; i < due.length; i++) {
      if (stopped) break;
      if (verdicts[i] !== 'missing') continue;
      try {
        if (await injectSession(due[i])) repaired++;
      } catch {}
    }
    if (repaired > 0) {
      logger?.(`[holiday-frost] Restored the overlay in ${repaired} window(s).`);
    }
    return repaired;
  }

  async function refreshBuildMeta() {
    const info = await getBuildInfo();
    cachedBuildMeta = {
      ...info,
      hotReloadCount,
      hotReloadedAt: new Date().toISOString()
    };
    return cachedBuildMeta;
  }

  async function broadcastConfig(cfg, skipTargetId = null) {
    currentConfig = cfg;
    lastConfigSig = getConfigMtimeSignature(configPath);
    if (sessions.size === 0) return;
    const snippet = buildConfigSyncSnippet(cfg);
    for (const [tid, sess] of sessions.entries()) {
      if (tid === skipTargetId) continue;
      try {
        await sess.evaluate(snippet);
      } catch {}
    }
  }

  /**
   * Re-read config, build meta and sources and re-inject every attached window.
   * A request that arrives while a pass is running is not dropped: the running pass read its inputs
   * before the request, so exactly one follow-up pass is run when it ends (requests in between share
   * it, the latest reason wins) and the queued callers get that pass's result.
   */
  async function hotReloadAll(reason = 'file-change') {
    if (stopped) return 0;
    if (reloading) {
      if (queuedReload) {
        queuedReload.reason = reason;
      } else {
        let resolve;
        const promise = new Promise((res) => {
          resolve = res;
        });
        queuedReload = { reason, promise, resolve };
      }
      return queuedReload.promise;
    }
    reloading = true;
    try {
      return await runHotReloadPass(reason);
    } finally {
      reloading = false;
      const next = queuedReload;
      if (next) {
        queuedReload = null;
        hotReloadAll(next.reason).then(next.resolve, () => next.resolve(0));
      }
    }
  }

  async function runHotReloadPass(reason) {
    currentConfig = readConfig(configPath);
    lastConfigSig = getConfigMtimeSignature(configPath);
    lastSourceSig = getSourceBundleSignature();
    hotReloadCount += 1;
    const meta = await refreshBuildMeta();
    meta.lastReloadReason = reason;
    if (sessions.size === 0) return 0;
    let updated = 0;
    for (const sess of [...sessions.values()]) {
      if (stopped) break;
      if (!isInjectable(sess)) continue;
      try {
        if (await injectSession(sess, { meta })) updated++;
      } catch {}
    }
    if (updated > 0) {
      logger?.(`[holiday-frost] Hot-reloaded ${updated} target(s) (${reason}, #${hotReloadCount}).`);
    }
    return updated;
  }

  function handleSaveFromRenderer(partialCfg, sourceTargetId) {
    if (!partialCfg || typeof partialCfg !== 'object' || Array.isArray(partialCfg)) return;
    // Strip any prototype keys before merging on the Node host side (defense-in-depth)
    const safeObj = Object.create(null);
    for (const k of Object.keys(partialCfg)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      safeObj[k] = partialCfg[k];
    }
    const saved = writeConfig(safeObj, configPath);
    void broadcastConfig(saved, sourceTargetId);
  }

  async function handleActionFromRenderer(payload, sourceTargetId) {
    const reqId = payload?.reqId || '';
    const action = String(payload?.action || '');
    const reply = async (result) => {
      const sess = sessions.get(sourceTargetId);
      if (!sess || !reqId) return;
      try {
        await sess.evaluate(buildActionResultSnippet(reqId, result));
      } catch {}
    };

    try {
      if (action === 'getMeta') {
        const meta = await refreshBuildMeta();
        await reply({ ok: true, meta });
        return;
      }
      if (action === 'hotReload') {
        const count = await hotReloadAll('manual');
        const meta = cachedBuildMeta || (await refreshBuildMeta());
        await reply({ ok: true, count, meta, message: `已完成熱重載 (#${meta.hotReloadCount})` });
        return;
      }
      if (action === 'checkUpdate') {
        const res = await checkForUpdates();
        await reply(res);
        return;
      }
      if (action === 'applyUpdate') {
        const res = await applyUpdate();
        if (res.ok && res.applied) {
          await hotReloadAll('git-update');
          await reply(res);
          if (res.needsDaemonRestart && typeof onRestartRequested === 'function') {
            setTimeout(() => onRestartRequested(), 600);
          }
        } else {
          await reply(res);
        }
        return;
      }
      await reply({ ok: false, message: `Unknown action: ${action}` });
    } catch (err) {
      await reply({ ok: false, message: err?.message || 'Action failed' });
    }
  }

  function scheduleNextTargetSync(delayOverrideMs = null) {
    if (stopped) return;
    if (targetTimer) {
      clearTimeout(targetTimer);
      targetTimer = null;
    }
    const delay =
      typeof delayOverrideMs === 'number'
        ? delayOverrideMs
        : sessions.size > 0
          ? pollTargetMs
          : idleRetryDelayMs;
    targetTimer = setTimeout(async () => {
      targetTimer = null;
      if (stopped) return;
      await syncTargets();
      if (sessions.size > 0) {
        idleRetryDelayMs = idleRetryMinMs;
      } else {
        idleRetryDelayMs = Math.min(idleRetryMaxMs, Math.round(idleRetryDelayMs * 1.6));
      }
      scheduleNextTargetSync();
    }, delay);
    targetTimer.unref?.();
  }

  async function syncTargets() {
    if (stopped || syncing) return 0;
    syncing = true;
    try {
      const probe = await probeTargets({ channel, explicitPort });
      if (stopped || probe.targets.length === 0) return 0;

      if (probe.port !== activePort) {
        activePort = probe.port;
        activeSource = probe.source;
        logger?.(`[holiday-frost] Connected to Antigravity CDP on 127.0.0.1:${probe.port} (${probe.source})`);
      }

      // Attached windows first: cheap liveness probe, bundle only where the runtime is gone
      let injectedNow = await repairAttachedSessions(probe.targets);
      if (stopped) return injectedNow;

      // Lazy bundle build: source files are only read & assembled when a window really needs the bundle
      const newTargets = probe.targets.filter((target) => !sessions.has(target.id));
      for (const target of newTargets) {
        if (stopped) break;
        const session = new CdpTargetSession(target, {
          WebSocketImpl,
          onSaveConfig: handleSaveFromRenderer,
          onAction: (payload, tid) => {
            void handleActionFromRenderer(payload, tid);
          },
          onDomReady: handleDomReady,
          onClosed: (tid) => {
            sessions.delete(tid);
            if (!stopped && sessions.size === 0) {
              idleRetryDelayMs = idleRetryMinMs;
              scheduleNextTargetSync(1500);
            }
          }
        });
        try {
          await session.connect();
          if (stopped) {
            session.close();
            break;
          }
          // Registered before the first boot so a DOM-ready event that lands meanwhile is not lost.
          // A boot that throws in the page keeps the session: DOM-ready or the next poll retries it.
          sessions.set(target.id, session);
          if (await injectSession(session, { firstAttach: true })) injectedNow++;
        } catch {
          if (sessions.get(target.id) === session) sessions.delete(target.id);
          session.close();
        }
      }
      if (sessions.size > 0) {
        idleRetryDelayMs = idleRetryMinMs;
      }
      return injectedNow;
    } catch {
      return 0;
    } finally {
      syncing = false;
    }
  }

  function checkConfigChange() {
    if (stopped) return;
    const nextSig = getConfigMtimeSignature(configPath);
    if (nextSig !== lastConfigSig) {
      lastConfigSig = nextSig;
      const fresh = readConfig(configPath);
      void broadcastConfig(fresh);
    }
  }

  function checkSourceChange() {
    if (stopped) return;
    const nextSourceSig = getSourceBundleSignature();
    if (nextSourceSig !== lastSourceSig) {
      lastSourceSig = nextSourceSig;
      void hotReloadAll('source-change');
    }
  }

  function scheduleConfigCheck() {
    if (stopped) return;
    if (configDebounceTimer) clearTimeout(configDebounceTimer);
    configDebounceTimer = setTimeout(() => {
      configDebounceTimer = null;
      checkConfigChange();
    }, 220);
    configDebounceTimer.unref?.();
  }

  function scheduleSourceCheck() {
    if (stopped) return;
    if (sourceDebounceTimer) clearTimeout(sourceDebounceTimer);
    sourceDebounceTimer = setTimeout(() => {
      sourceDebounceTimer = null;
      checkSourceChange();
    }, 280);
    sourceDebounceTimer.unref?.();
  }

  function ensureFallbackConfigPoll() {
    if (stopped || fallbackConfigTimer) return;
    fallbackConfigTimer = setInterval(() => {
      checkSourceChange();
      checkConfigChange();
    }, fallbackPollConfigMs);
    fallbackConfigTimer.unref?.();
  }

  function setupFileWatchers() {
    const watchSpecs = [
      {
        dir: path.dirname(configPath),
        names: new Set([path.basename(configPath)]),
        trigger: scheduleConfigCheck
      },
      {
        dir: path.dirname(ENGINE_PATH),
        names: new Set([path.basename(ENGINE_PATH)]),
        trigger: scheduleSourceCheck
      },
      {
        dir: path.dirname(BOOTSTRAP_PATH),
        names: new Set([path.basename(BOOTSTRAP_PATH)]),
        trigger: scheduleSourceCheck
      },
      {
        dir: ROOT_DIR,
        names: new Set([path.basename(PKG_PATH)]),
        trigger: scheduleSourceCheck
      }
    ];

    let allWatched = true;
    for (const spec of watchSpecs) {
      try {
        if (!fs.existsSync(spec.dir)) {
          fs.mkdirSync(spec.dir, { recursive: true });
        }
        const watcher = fs.watch(spec.dir, { persistent: false }, (_eventType, filename) => {
          if (stopped) return;
          if (!filename || spec.names.has(String(filename))) {
            spec.trigger();
          }
        });
        watcher.on('error', () => {
          ensureFallbackConfigPoll();
        });
        watchers.push(watcher);
      } catch {
        allWatched = false;
      }
    }
    if (!allWatched) {
      ensureFallbackConfigPoll();
    }
  }

  function start() {
    stopped = false;
    idleRetryDelayMs = idleRetryMinMs;
    setupFileWatchers();
    void syncTargets().then(() => {
      scheduleNextTargetSync();
    });
  }

  function stop() {
    stopped = true;
    if (targetTimer) {
      clearTimeout(targetTimer);
      targetTimer = null;
    }
    if (fallbackConfigTimer) {
      clearInterval(fallbackConfigTimer);
      fallbackConfigTimer = null;
    }
    if (configDebounceTimer) {
      clearTimeout(configDebounceTimer);
      configDebounceTimer = null;
    }
    if (sourceDebounceTimer) {
      clearTimeout(sourceDebounceTimer);
      sourceDebounceTimer = null;
    }
    while (watchers.length > 0) {
      const w = watchers.pop();
      try {
        w.close();
      } catch {}
    }
    for (const sess of sessions.values()) sess.close();
    sessions.clear();
  }

  function getStatus() {
    return {
      port: activePort,
      source: activeSource,
      connectedTargets: sessions.size,
      hotReloadCount,
      watchMode: fallbackConfigTimer ? 'poll-fallback' : watchers.length > 0 ? 'fs.watch' : 'stopped'
    };
  }

  return {
    start,
    stop,
    syncTargets,
    hotReloadAll,
    broadcastConfig,
    getStatus
  };
}
