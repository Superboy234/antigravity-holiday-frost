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
import { readConfigDetailed, writeConfig, resolveConfigPath, getConfigMtimeSignature } from '../src/config-store.mjs';
import { probeActiveTargets, isEligibleAntigravityTarget, isAllowedTargetUrl } from './cdp-discovery.mjs';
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

/**
 * True when the config file exists but cannot be read as a JSON object right now (hand edit with a typo,
 * half-written, locked). readConfig() answers defaults then, which must not be mistaken for the user's
 * settings. A missing file is not unreadable: deleting it is the way to go back to defaults.
 */
export function isConfigFileUnreadable(configPath) {
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const value = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    return !value || typeof value !== 'object' || Array.isArray(value);
  } catch (err) {
    return err?.code !== 'ENOENT';
  }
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

/** Host functions exposed to the app's page: config save, and hot reload / update actions. */
const BINDING_NAMES = Object.freeze(['__agHolidayFrostSaveConfig', '__agHolidayFrostAction']);

/** Evaluated by value on every target poll: 'object' while the runtime is alive in the current document. */
export const RUNTIME_HEALTH_EXPRESSION = 'typeof globalThis.__AG_HOLIDAY_FROST_RUNTIME__';

/**
 * Evaluated by value before a page gets the bindings or the bundle: is this document the app's own UI?
 *
 * The app's built-in browser tabs live in the same process, behind the same debugging port, and may show
 * a dev server on localhost, so a loopback URL alone proves nothing. Marker (static reading of the
 * 2.43.0 shell, dist/preload.js): the hub preload exposes nativeStorage, nativeNotifications, agent,
 * extensions and (local and SSH windows) electronNative through contextBridge; built-in browser tabs,
 * splash and overlay views have no such preload (dist/wcvBrowserRegistry.js). contextBridge defines them
 * as own properties when the document is created, before the app shell renders, so a hub that is still
 * loading passes; an own-property test also ignores elements that merely carry such an id. Two of the
 * five are enough, so one renamed bridge does not lock the plugin out. Older builds serve the workbench
 * from vscode-file:, a scheme web content cannot use.
 *
 * It tells the app's UI from other local pages; it is not a defence against a local page that
 * deliberately imitates those globals.
 */
export const HOST_CHECK_EXPRESSION = `(() => {
  const names = ['nativeStorage', 'nativeNotifications', 'agent', 'extensions', 'electronNative'];
  const own = (k) => Object.prototype.hasOwnProperty.call(globalThis, k) && globalThis[k] !== null && typeof globalThis[k] === 'object';
  return { host: location.protocol === 'vscode-file:' || names.filter(own).length >= 2, url: String(location.href) };
})()`;

/** The page answered the host check and is not the Antigravity UI: no bindings, no bundle. */
export class CdpForeignPageError extends Error {
  constructor(url) {
    super(`Not the Antigravity UI: ${String(url || 'unknown page').slice(0, 120)}`);
    this.name = 'CdpForeignPageError';
  }
}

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
  constructor(target, { onSaveConfig, onAction, onClosed, onDomReady, onNavigated, WebSocketImpl = null } = {}) {
    this.targetId = target.id;
    this.wsUrl = target.webSocketDebuggerUrl;
    // Main-frame URL; kept current from Page.frameNavigated so eligibility can be re-checked later
    this.url = target.url;
    // Set by the bridge. portTrust: 'explicit' | 'app' | 'default' (see discoverCandidatePorts)
    this.port = null;
    this.portTrust = null;
    this.injectedAt = null; // ISO time of the last successful boot in this window
    this.outdated = false; // the latest injection failed: a runtime that is still alive is an older one
    this._onSaveConfig = onSaveConfig;
    this._onAction = onAction;
    this._onClosed = onClosed;
    this._onDomReady = onDomReady;
    this._onNavigated = onNavigated;
    // Optional WebSocket constructor (tests); the Node >= 22 built-in is looked up at connect time
    this._WebSocketImpl = typeof WebSocketImpl === 'function' ? WebSocketImpl : null;
    this._ws = null;
    this._nextId = 1;
    this._pending = new Map();
    this._closed = false;
    this._domainsEnabled = false;
    this._bindingsRequested = false; // some may exist: revoke() has to remove them
    this._bindingsReady = false; // the browser confirmed all of them
    this.revoked = false;
    this._documentSeq = 0; // counts main-frame navigations
    this._mainFrameId = null;
    this._contextFrames = new Map(); // execution context id -> frame id
    // True only while the current main-frame document has passed the host check
    this.hostVerified = false;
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
          this._onClosed?.(this);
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
      // The bindings survive navigations inside the target; whoever calls them now may not be the app
      if (!this.trusted || this._isSubframeContext(msg.params?.executionContextId)) return;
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

    if (msg.method === 'Runtime.executionContextCreated') {
      const context = msg.params?.context;
      if (context?.auxData?.frameId) this._contextFrames.set(context.id, context.auxData.frameId);
      return;
    }
    if (msg.method === 'Runtime.executionContextDestroyed') {
      this._contextFrames.delete(msg.params?.executionContextId);
      return;
    }
    if (msg.method === 'Runtime.executionContextsCleared') {
      this._contextFrames.clear();
      return;
    }

    if (msg.method === 'Page.frameNavigated') {
      const frame = msg.params?.frame;
      if (frame && !frame.parentId && typeof frame.url === 'string') {
        this._mainFrameId = frame.id || null;
        this.url = frame.url;
        this._documentSeq += 1;
        this.hostVerified = false;
        this._onNavigated?.(this);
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

  /**
   * Bindings appear in every same-process frame, and a sidecar page embedded in the app is one. Only the
   * main frame, where the bundle runs, is served. Unknown contexts pass: this must not cost the app itself
   * its settings if an event was missed.
   */
  _isSubframeContext(contextId) {
    const frameId = this._contextFrames.get(contextId);
    return Boolean(frameId && this._mainFrameId && frameId !== this._mainFrameId);
  }

  /** The current main-frame document is the Antigravity UI: it may be served and may receive config. */
  get trusted() {
    return this.hostVerified && !this.revoked && !this._closed && isAllowedTargetUrl(this.url);
  }

  /**
   * Bring the session to the point where the bundle may be evaluated: event domains on, the current
   * document checked to be the Antigravity UI, host bindings exposed. In that order, so a page that is
   * not the app never sees a binding. Cheap when nothing changed; the host check runs again after every
   * main-frame navigation. Rejects with CdpForeignPageError when the page is something else.
   */
  async prepare() {
    if (this.revoked) throw new Error('CDP session revoked');
    if (!this._domainsEnabled) {
      await this.send('Runtime.enable');
      await this.send('Page.enable');
      try {
        this._mainFrameId ??= (await this.send('Page.getFrameTree')).frameTree?.frame?.id ?? null;
      } catch {}
      this._domainsEnabled = true;
    }
    if (!this.hostVerified) await this._verifyHost();
    if (!this._bindingsReady) {
      // Without them the page looks fine and silently saves nothing, so a failed round is repeated with the
      // next injection. Asking twice for the same name is harmless.
      this._bindingsRequested = true;
      for (const name of BINDING_NAMES) await this.send('Runtime.addBinding', { name });
      this._bindingsReady = true;
    }
  }

  async _verifyHost() {
    const documentSeq = this._documentSeq;
    const res = await this.evaluate(HOST_CHECK_EXPRESSION, true);
    const verdict = res?.result?.value;
    if (res?.exceptionDetails || !verdict || typeof verdict !== 'object') {
      throw new Error('Host check gave no answer');
    }
    if (documentSeq !== this._documentSeq) {
      throw new Error('Page navigated during the host check');
    }
    if (verdict.host !== true || !isAllowedTargetUrl(verdict.url)) {
      throw new CdpForeignPageError(verdict.url);
    }
    this.url = verdict.url;
    this.hostVerified = true;
  }

  /**
   * Evaluate the bundle in the current document of the main frame, after prepare().
   *
   * Nothing is registered with Page.addScriptToEvaluateOnNewDocument: such a script would run before
   * <body> exists, in every frame and on whatever URL the target visits next, and would replay the
   * config and build meta of the moment it was registered. The bridge re-injects on
   * Page.domContentEventFired instead, with a bundle assembled from the then-current state.
   *
   * Rejects with CdpInjectionError when the bundle throws inside the page.
   */
  async inject(bundleSource) {
    await this.prepare();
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

  /** Stop serving this page at once, take the bindings back, then close. Never rejects. */
  async revoke() {
    this.revoked = true;
    this.hostVerified = false;
    if (this._bindingsRequested) {
      await Promise.allSettled(BINDING_NAMES.map((name) => this.send('Runtime.removeBinding', { name }, 1500)));
    }
    this.close();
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
  allowDefaultPort = false,
  probe: probeTargets = probeActiveTargets,
  WebSocketImpl = null
} = {}) {
  const probe = await probeTargets({ channel, explicitPort, allowDefaultPort });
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
  allowDefaultPort = false,
  pollTargetMs = 15000,
  idleRetryMinMs = 3000,
  idleRetryMaxMs = 12000,
  fallbackPollConfigMs = 5000,
  configRetryMs = 500, // first pause before a locked config file is read again; doubles up to 30 s
  saveRetryMs = 2500, // longer than the cool-down of writeConfig(), which gives up at once until then
  onRestartRequested = null,
  onStatus = null, // called with a status snapshot whenever it changed between start() and stop()
  logger = null,
  // Injection seams (tests / embedders); the defaults keep the production behaviour
  probe: probeTargets = probeActiveTargets,
  WebSocketImpl = null,
  getBuildInfo = getLocalBuildInfo,
  daemonStartedAt = new Date().toISOString(), // start of the host process, for display
  updater = { checkForUpdates, applyUpdate }
} = {}) {
  const HEALTH_PROBE_TIMEOUT_MS = 2500;
  const MAX_INJECT_SKIP_POLLS = 20;
  const MAX_SAVE_RETRIES = 5;
  let lastConfigSig = getConfigMtimeSignature(configPath);
  const initialConfig = readConfigDetailed(configPath);
  let currentConfig = initialConfig.config;
  // False while the file exists but nobody could read it yet: currentConfig is only the defaults then, and a
  // window that got them would write them over the user's settings with its next save.
  let configKnown = initialConfig.status !== 'unreadable';
  let configReadFailures = 0; // in a row
  let configRetryTimer = null;
  let unwritten = null; // { patch }: settings from a window that are not on disk yet
  let saveRetryTimer = null;
  let lastSourceSig = getSourceBundleSignature();
  let activePort = null;
  let activeSource = null;
  let appVersion = null;
  let started = false;
  let lastPublished = '';
  let targetTimer = null;
  let fallbackConfigTimer = null;
  let configDebounceTimer = null;
  let sourceDebounceTimer = null;
  let idleRetryDelayMs = idleRetryMinMs;
  let syncing = false;
  let reloading = false;
  let updatesRunning = 0; // while git rewrites the sources, they are no reason to reload
  let queuedReload = null; // { reason, notice, promise, resolve }: at most one follow-up pass waits for the running one
  let stopped = false;
  let hotReloadCount = 0;
  let hotReloadedAt = null; // ISO time of the last hot reload; null until there was one
  let lastInjectedAt = null; // ISO time of the last successful injection into any window
  let cachedBuildMeta = null;
  const sessions = new Map();
  const injectChains = new WeakMap(); // session -> its latest injection; the next one waits for it
  const backoffs = new Map(); // target id -> { url, failures, skipPolls }, only while it keeps failing
  let lastError = null; // { message, at } of the latest failure; kept after a recovery
  const watchers = [];

  function isInjectable(sess) {
    return isEligibleAntigravityTarget({ type: 'page', url: sess.url, webSocketDebuggerUrl: sess.wsUrl });
  }

  /** Polls to skip after n consecutive failures: 0, 1, 3, 7, 15, then MAX_INJECT_SKIP_POLLS. */
  const backoffPolls = (failures) => Math.min(MAX_INJECT_SKIP_POLLS, 2 ** (failures - 1) - 1);

  function dropSession(sess) {
    if (sessions.get(sess.targetId) === sess) sessions.delete(sess.targetId);
    void sess.revoke();
  }

  /**
   * Remember that this target could not be served: `lastError` for the status, and a growing number of
   * polls to skip. Kept per URL and never for good. A page that is not the Antigravity UI is an expected
   * answer (the app may simply not be there yet), so it only backs off.
   */
  function noteFailure({ targetId, url }, err) {
    const known = backoffs.get(targetId);
    const failures = known && known.url === url ? known.failures + 1 : 1;
    backoffs.set(targetId, { url, failures, skipPolls: backoffPolls(failures) });
    if (err instanceof CdpForeignPageError) {
      if (failures === 1) logger?.(`[holiday-frost] Leaving target ${targetId} alone: it is not the Antigravity UI.`);
      return;
    }
    if (failures === 1) logger?.(`[holiday-frost] ${err?.message || err} (target ${targetId}); will retry.`);
    recordError(err);
  }

  function recordError(err) {
    lastError = { message: String(err?.message || err || 'Unknown error').slice(0, 300), at: new Date().toISOString() };
    publishStatus();
  }

  function getStatusSnapshot() {
    // Windows that have run the bundle; one that is connected but still failing does not count
    const attachedTargets = [...sessions.values()].filter((sess) => sess.injectedAt).length;
    return {
      state: stopped ? 'stopped' : attachedTargets > 0 ? 'attached' : 'searching',
      port: activePort,
      portSource: activeSource,
      appVersion,
      attachedTargets,
      lastInjectedAt,
      lastError,
      hotReloadCount,
      hotReloadedAt
    };
  }

  /** Report transitions only: called wherever something may have changed, silent when nothing did. */
  function publishStatus() {
    if (!started || typeof onStatus !== 'function') return;
    const snapshot = getStatusSnapshot();
    const key = JSON.stringify(snapshot);
    if (key === lastPublished) return;
    lastPublished = key;
    try {
      onStatus(snapshot);
    } catch {}
  }

  /** False while this target still has polls to sit out; each call counts as one poll. */
  function isDue({ id, url }) {
    const known = backoffs.get(id);
    if (!known || known.url !== url || known.skipPolls <= 0) return true;
    known.skipPolls -= 1;
    return false;
  }

  /**
   * Boot the bundle in one window. The bundle is assembled when the injection actually runs, from the
   * config and build meta that are current then, and injections into the same window are serialised,
   * so whichever runs last is never older than the one before it.
   *
   * Resolves true when the runtime booted, else false; never rejects. Every failure (the bundle threw,
   * CDP timeout, connection lost) goes through noteFailure(). The session is kept while its connection is
   * open, so DOM-ready or the next due poll can still repair the window; only a page that turns out not to
   * be the Antigravity UI is let go. `meta` is only passed by hot reloads: every other boot drops
   * lastReloadReason so a fresh document does not replay a "hot reloaded" notice.
   */
  function injectSession(sess, { meta = null } = {}) {
    const isCurrent = () => !stopped && sessions.get(sess.targetId) === sess;
    const run = async () => {
      if (!isCurrent()) return false;
      const url = sess.url;
      try {
        await sess.prepare();
        if (!isCurrent()) return false;
        let bootMeta = meta;
        if (!bootMeta) {
          const { lastReloadReason: _reason, lastReloadNotice: _notice, ...rest } = cachedBuildMeta || (await refreshBuildMeta());
          bootMeta = rest;
        }
        const injectedAt = new Date().toISOString();
        await sess.inject(buildInjectedBundle(currentConfig, { ...bootMeta, injectedAt }));
        sess.injectedAt = injectedAt;
        sess.outdated = false;
        lastInjectedAt = injectedAt;
      } catch (err) {
        // Dropped on purpose meanwhile (navigated away, bridge stopped): not a failure
        if (stopped || sess.revoked) return false;
        sess.outdated = true;
        noteFailure({ targetId: sess.targetId, url }, err);
        if (err instanceof CdpForeignPageError) dropSession(sess);
        return false;
      }
      backoffs.delete(sess.targetId);
      return true;
    };
    const result = (injectChains.get(sess) || Promise.resolve()).then(run);
    injectChains.set(sess, result);
    return result;
  }

  /**
   * The main frame has a new document. On an eligible URL the DOM-ready event does the rest (host check,
   * bundle). Anywhere else (a website, a data: splash, an error page) this target is no longer ours: take
   * the bindings back and let go of it now, and look again soon in case it is only passing through.
   */
  function handleNavigated(sess) {
    if (stopped || sessions.get(sess.targetId) !== sess || isInjectable(sess)) return;
    logger?.(`[holiday-frost] Target ${sess.targetId} left the Antigravity UI; detached.`);
    dropSession(sess);
    publishStatus();
    idleRetryDelayMs = idleRetryMinMs;
    scheduleNextTargetSync(1500);
  }

  /** Let go of windows whose own port answered and no longer lists them as an eligible page. */
  function dropUnlistedSessions(endpoints) {
    for (const sess of [...sessions.values()]) {
      const endpoint = endpoints.find((item) => item.port === sess.port);
      if (endpoint && !endpoint.targets.some((target) => target.id === sess.targetId)) dropSession(sess);
    }
  }

  function handleDomReady(targetId) {
    const sess = sessions.get(targetId);
    if (stopped || !sess || !isInjectable(sess)) return;
    void injectSession(sess).then((booted) => {
      if (booted) logger?.(`[holiday-frost] Re-injected target ${targetId} after a page load.`);
      publishStatus();
    });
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
   * missed, earlier boot threw) gets the bundle again, so it heals within one poll. So does a window whose
   * last hot reload did not get through: its runtime is alive, but it is the previous one.
   */
  async function repairAttachedSessions(targets) {
    const due = [];
    for (const target of targets) {
      const sess = sessions.get(target.id);
      if (!sess) continue;
      // Not target.url: after history.pushState it differs from the address the failures were noted under
      if (isDue({ id: target.id, url: sess.url })) due.push(sess);
    }
    if (due.length === 0) return 0;
    const verdicts = await Promise.all(due.map(probeRuntime));
    let repaired = 0;
    for (let i = 0; i < due.length; i++) {
      if (stopped) break;
      if (verdicts[i] === 'unknown' || (verdicts[i] === 'alive' && !due[i].outdated)) continue;
      if (await injectSession(due[i])) repaired++;
    }
    if (repaired > 0) {
      logger?.(`[holiday-frost] Restored the overlay in ${repaired} window(s).`);
    }
    return repaired;
  }

  /**
   * What the UI shows about the running build. Three different times, all ISO strings: daemonStartedAt,
   * hotReloadedAt (null until a hot reload happened) and, per window, injectedAt (this boot).
   */
  async function refreshBuildMeta() {
    const info = await getBuildInfo();
    cachedBuildMeta = {
      ...info,
      hotReloadCount,
      hotReloadedAt,
      daemonStartedAt
    };
    return cachedBuildMeta;
  }

  async function broadcastConfig(cfg, skipTargetId = null) {
    currentConfig = cfg;
    lastConfigSig = getConfigMtimeSignature(configPath);
    if (sessions.size === 0) return;
    const snippet = buildConfigSyncSnippet(cfg);
    for (const [tid, sess] of sessions.entries()) {
      // A window between two documents gets the current config with its next boot
      if (tid === skipTargetId || !sess.trusted) continue;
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
   * `notice` is shown by the new runtimes; they do not get the answer to a request of the old ones.
   */
  async function hotReloadAll(reason = 'file-change', notice = '') {
    if (stopped) return 0;
    if (reloading) {
      if (queuedReload) {
        queuedReload.reason = reason;
        queuedReload.notice ||= notice;
      } else {
        let resolve;
        const promise = new Promise((res) => {
          resolve = res;
        });
        queuedReload = { reason, notice, promise, resolve };
      }
      return queuedReload.promise;
    }
    reloading = true;
    try {
      return await runHotReloadPass(reason, notice);
    } finally {
      reloading = false;
      const next = queuedReload;
      if (next) {
        queuedReload = null;
        hotReloadAll(next.reason, next.notice).then(next.resolve, () => next.resolve(0));
      }
    }
  }

  /**
   * Load the config file into currentConfig; a damaged or locked one keeps the last good settings. Damaged
   * content is looked at again when the file changes. A lock leaves no trace when it ends, so that file is
   * read again after a pause.
   */
  function reloadConfig() {
    const signature = getConfigMtimeSignature(configPath);
    const { config, status, error } = readConfigDetailed(configPath);
    if (status === 'unreadable') {
      lastConfigSig = null;
      if (configReadFailures === 0) {
        recordError(new Error(`Config file cannot be read (${error?.code || 'error'}), will retry: ${path.basename(configPath)}`));
        logger?.(`[holiday-frost] ${lastError.message}`);
      }
      scheduleConfigRetry(Math.min(30000, configRetryMs * 2 ** configReadFailures));
      configReadFailures = Math.min(configReadFailures + 1, 10);
      return false;
    }
    configReadFailures = 0;
    lastConfigSig = signature;
    const firstRead = !configKnown;
    configKnown = true;
    if (status === 'corrupt') {
      const fallback = firstRead ? 'using the defaults' : 'keeping the last good settings';
      if (firstRead) currentConfig = config;
      recordError(new Error(`Config file is not valid JSON, ${fallback}: ${path.basename(configPath)}`));
      logger?.(`[holiday-frost] ${lastError.message}`);
      return false;
    }
    currentConfig = config;
    return true;
  }

  function scheduleConfigRetry(delayMs) {
    if (!started || stopped || configRetryTimer) return;
    configRetryTimer = setTimeout(() => {
      configRetryTimer = null;
      const wasKnown = configKnown;
      checkConfigChange();
      if (!wasKnown && configKnown) scheduleNextTargetSync(0); // the windows were waiting for this
    }, delayMs);
    configRetryTimer.unref?.();
  }

  async function runHotReloadPass(reason, notice) {
    reloadConfig();
    lastSourceSig = getSourceBundleSignature();
    hotReloadCount += 1;
    hotReloadedAt = new Date().toISOString();
    const meta = await refreshBuildMeta();
    meta.lastReloadReason = reason;
    if (notice) meta.lastReloadNotice = notice;
    let updated = 0;
    for (const sess of [...sessions.values()]) {
      if (stopped) break;
      if (!isInjectable(sess)) continue;
      if (await injectSession(sess, { meta })) updated++;
    }
    if (updated > 0) {
      logger?.(`[holiday-frost] Hot-reloaded ${updated} target(s) (${reason}, #${hotReloadCount}).`);
    }
    publishStatus();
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
    persistFromRenderer(safeObj, sourceTargetId);
  }

  function persistFromRenderer(patch, sourceTargetId, attempts = 0) {
    clearTimeout(saveRetryTimer);
    saveRetryTimer = null;
    const full = { ...unwritten?.patch, ...patch };
    unwritten = null;
    let saved;
    try {
      // writeConfig() merges onto the file; when that is unreadable, merge onto the last good settings
      const base = isConfigFileUnreadable(configPath) ? currentConfig : null;
      saved = writeConfig(base ? { ...base, ...full } : full, configPath);
    } catch (err) {
      if (attempts === 0) {
        recordError(new Error(`Settings could not be saved (${err?.code || err?.message || 'error'}): ${path.basename(configPath)}`));
        logger?.(`[holiday-frost] ${lastError.message}`);
      }
      if (attempts >= MAX_SAVE_RETRIES || stopped) return;
      // Windows send their whole config. Keep what differs, so that the retry cannot undo a change that
      // another program saves in the meantime.
      const changed = Object.fromEntries(
        Object.entries(full).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(currentConfig[key]))
      );
      unwritten = { patch: changed };
      saveRetryTimer = setTimeout(() => persistFromRenderer({}, sourceTargetId, attempts + 1), saveRetryMs);
      saveRetryTimer.unref?.();
      return;
    }
    void broadcastConfig(saved, attempts === 0 ? sourceTargetId : null);
  }

  async function handleActionFromRenderer(payload, sourceTargetId) {
    const reqId = payload?.reqId || '';
    const action = String(payload?.action || '');
    const reply = async (result) => {
      const sess = sessions.get(sourceTargetId);
      // The action may have taken long enough for the page to navigate away
      if (!sess || !sess.trusted || !reqId) return;
      try {
        await sess.evaluate(buildActionResultSnippet(reqId, result));
      } catch {}
    };

    try {
      if (action === 'getMeta') {
        const meta = await refreshBuildMeta();
        await reply({ ok: true, meta: { ...meta, injectedAt: sessions.get(sourceTargetId)?.injectedAt ?? null } });
        return;
      }
      if (action === 'hotReload') {
        const count = await hotReloadAll('manual');
        const cached = cachedBuildMeta || (await refreshBuildMeta());
        const meta = { ...cached, injectedAt: sessions.get(sourceTargetId)?.injectedAt ?? null };
        await reply({ ok: true, count, meta, message: `已完成熱重載 (#${meta.hotReloadCount})` });
        return;
      }
      if (action === 'checkUpdate') {
        const res = await updater.checkForUpdates();
        await reply(res);
        return;
      }
      if (action === 'applyUpdate') {
        const sess = sessions.get(sourceTargetId);
        if (!sess?.trusted) return;
        // The opt-in 9222 / 9223 guess is good enough to draw snow, not to let the page start a git pull
        if (sess.portTrust === 'default') {
          await reply({
            ok: false,
            applied: false,
            status: 'error',
            message: '目前連線使用預設除錯埠（--allow-default-port），已停用一鍵更新；請以 --port 指定 Antigravity 的除錯埠後再試'
          });
          return;
        }
        // A source-change reload in the middle would replace the runtime that waits for the answer, and load
        // half-written files. After a success one reload follows; after a failure the loaded code stays.
        updatesRunning += 1;
        let res;
        let canRestart = false;
        try {
          res = await updater.applyUpdate();
          if (res.ok && res.applied) {
            // The host process still runs the old modules; an embedder without a restart hook (the Studio
            // started with --with-cdp) cannot replace itself, so say so instead of reporting full success
            canRestart = typeof onRestartRequested === 'function';
            if (res.needsDaemonRestart && !canRestart) {
              const message = `${res.message || ''}；背景程式也有更新，請手動重新啟動後才會生效`;
              res = { ...res, manualRestartRequired: true, message };
            }
            await hotReloadAll('git-update', res.manualRestartRequired ? res.message : '');
          }
        } finally {
          updatesRunning -= 1;
          lastSourceSig = getSourceBundleSignature();
        }
        if (res.ok && res.applied) {
          await reply(res);
          if (res.needsDaemonRestart && canRestart) {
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
    if (!configKnown && !reloadConfig() && !configKnown) return 0;
    syncing = true;
    try {
      const probe = await probeTargets({ channel, explicitPort, allowDefaultPort });
      if (stopped) return 0;
      const endpoints = probe.endpoints || (probe.port ? [probe] : []);
      dropUnlistedSessions(endpoints);
      // While windows are attached, one unanswered probe is no reason to forget their port
      if (probe.port !== activePort && (probe.port || sessions.size === 0)) {
        activePort = probe.port;
        activeSource = probe.source;
        appVersion = null;
        if (activePort) {
          logger?.(`[holiday-frost] Connected to Antigravity CDP on 127.0.0.1:${probe.port} (${probe.source})`);
        }
      }
      if (probe.port && probe.appVersion) appVersion = probe.appVersion;
      if (probe.targets.length === 0) return 0;

      // Attached windows first: cheap liveness probe, bundle only where the runtime is gone
      let injectedNow = await repairAttachedSessions(probe.targets);
      if (stopped) return injectedNow;

      // Lazy bundle build: source files are only read & assembled when a window really needs the bundle
      const endpointOf = new Map(
        endpoints.flatMap((endpoint) => endpoint.targets.map((target) => [target.id, endpoint]))
      );
      const newTargets = probe.targets.filter((target) => !sessions.has(target.id) && isDue(target));
      for (const id of [...backoffs.keys()]) {
        if (!probe.targets.some((target) => target.id === id)) backoffs.delete(id);
      }
      for (const target of newTargets) {
        if (stopped) break;
        const session = new CdpTargetSession(target, {
          WebSocketImpl,
          onSaveConfig: handleSaveFromRenderer,
          onAction: (payload, tid) => {
            void handleActionFromRenderer(payload, tid);
          },
          onDomReady: handleDomReady,
          onNavigated: handleNavigated,
          onClosed: (closed) => {
            // A late close of a replaced connection must not unregister its successor
            if (sessions.get(closed.targetId) === closed) sessions.delete(closed.targetId);
            if (!syncing) publishStatus(); // a running sync reports its own outcome
            if (!stopped && sessions.size === 0) {
              idleRetryDelayMs = idleRetryMinMs;
              scheduleNextTargetSync(1500);
            }
          }
        });
        session.port = endpointOf.get(target.id)?.port ?? null;
        session.portTrust = endpointOf.get(target.id)?.trust ?? null;
        try {
          await session.connect();
        } catch (err) {
          session.close();
          if (!stopped) noteFailure(session, err);
          continue;
        }
        if (stopped) {
          session.close();
          break;
        }
        // Registered before the first boot so a DOM-ready event that lands meanwhile is not lost
        sessions.set(target.id, session);
        if (await injectSession(session)) injectedNow++;
      }
      if (sessions.size > 0) {
        idleRetryDelayMs = idleRetryMinMs;
      }
      return injectedNow;
    } catch (err) {
      recordError(err);
      logger?.(`[holiday-frost] Target sync failed: ${lastError.message}`);
      return 0;
    } finally {
      syncing = false;
      publishStatus();
    }
  }

  function checkConfigChange() {
    if (stopped) return;
    if (getConfigMtimeSignature(configPath) !== lastConfigSig && reloadConfig()) {
      void broadcastConfig(currentConfig);
    }
  }

  function checkSourceChange() {
    if (stopped || updatesRunning > 0) return;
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
    started = true;
    publishStatus();
    idleRetryDelayMs = idleRetryMinMs;
    setupFileWatchers();
    // The bridge may have been created long ago (a daemon standing by for another one)
    configKnown = false;
    reloadConfig();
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
    clearTimeout(configRetryTimer);
    configRetryTimer = null;
    clearTimeout(saveRetryTimer);
    saveRetryTimer = null;
    while (watchers.length > 0) {
      const w = watchers.pop();
      try {
        w.close();
      } catch {}
    }
    for (const sess of sessions.values()) sess.close();
    sessions.clear();
    activePort = null;
    activeSource = null;
    appVersion = null;
    publishStatus();
    started = false;
  }

  function getStatus() {
    return {
      port: activePort,
      source: activeSource,
      connectedTargets: sessions.size,
      hotReloadCount,
      hotReloadedAt,
      lastInjectedAt,
      lastError,
      watchMode: fallbackConfigTimer ? 'poll-fallback' : watchers.length > 0 ? 'fs.watch' : 'stopped'
    };
  }

  return {
    start,
    stop,
    syncTargets,
    hotReloadAll,
    broadcastConfig,
    getStatus,
    reportError: recordError
  };
}
