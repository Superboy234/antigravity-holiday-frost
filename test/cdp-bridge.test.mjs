import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createCdpBridge, removeLiveOverlay, HOST_CHECK_EXPRESSION } from '../antigravity/cdp-bridge.mjs';
import { readConfig, writeConfig } from '../src/config-store.mjs';
import { installFakeDom } from '../test-support/fake-dom.mjs';
import { STORAGE_KEY } from '../test-support/runtime-loader.mjs';
import {
  buttonByText,
  mountSettingsDialog,
  openDrawerOfActiveTheme,
  openPluginTab,
  pane,
  rowByLabel,
  toggleWithKeyboard
} from '../test-support/settings-harness.mjs';

/*
 * Everything in this file runs against an in-memory fake: createCdpBridge() gets an injected `probe`
 * (so discovery never falls through to 127.0.0.1:9222/9223) and an injected `WebSocketImpl` (so no
 * socket is opened). Never call bridge.start()/syncTargets() here without both.
 */

const BUNDLE_PREFIX = 'globalThis.__AG_HOLIDAY_FROST_BOOT_CONFIG__ = ';
const META_MARK = ';\nglobalThis.__AG_HOLIDAY_FROST_META__ = ';
const HEALTH_RE = /^typeof globalThis\.__AG_HOLIDAY_FROST_RUNTIME__\b/;
const PAGE_EXCEPTION = Object.freeze({
  result: { type: 'object', subtype: 'error', className: 'TypeError' },
  exceptionDetails: {
    exceptionId: 1,
    text: 'Uncaught',
    exception: { description: "TypeError: Cannot read properties of null (reading 'appendChild')" }
  }
});

const SYNC_PREFIX = 'if (globalThis.__AG_HOLIDAY_FROST_RUNTIME__) { globalThis.__AG_HOLIDAY_FROST_RUNTIME__.updateConfig(';

const isBundle = (msg) =>
  msg.method === 'Runtime.evaluate' && String(msg.params?.expression || '').startsWith(BUNDLE_PREFIX);
const isConfigSync = (msg) =>
  msg.method === 'Runtime.evaluate' && String(msg.params?.expression || '').startsWith(SYNC_PREFIX);

function parseBundle(expression) {
  const metaAt = expression.indexOf(META_MARK);
  const metaEnd = expression.indexOf(';\n', metaAt + META_MARK.length);
  return {
    config: JSON.parse(expression.slice(BUNDLE_PREFIX.length, metaAt)),
    meta: JSON.parse(expression.slice(metaAt + META_MARK.length, metaEnd))
  };
}

/** A scripted page target: records every CDP command and models whether the runtime is alive. */
class FakePage {
  constructor(id, { url = 'http://127.0.0.1:41234/', replyDelayMs = 0, isApp = true } = {}) {
    this.id = id;
    this.url = url;
    this.wsUrl = `ws://fake.invalid/devtools/page/${id}`;
    this.replyDelayMs = replyDelayMs;
    this.isApp = isApp; // what the in-page host check finds: the app's preload bridges, or not
    this.sent = [];
    this.sockets = new Set();
    this.runtime = null; // { config, meta } once a bundle booted in the current document
    this.bundleFailuresLeft = 0; // next N bundle evaluations throw inside the page
    this.refuseConnections = false;
    this.connections = 0;
    this.cdpError = null; // (msg) => error message for a command the browser refuses
  }

  get target() {
    return { id: this.id, type: 'page', url: this.url, webSocketDebuggerUrl: this.wsUrl };
  }

  get bundles() {
    return this.sent.filter(isBundle).map((msg) => parseBundle(msg.params.expression));
  }

  methods() {
    return this.sent.map((msg) => msg.method);
  }

  emit(event) {
    const raw = JSON.stringify(event);
    for (const socket of [...this.sockets]) socket._deliver(raw);
  }

  /** What Chromium reports when the window reloads or the hub is re-navigated (same target id). */
  reload(url = this.url) {
    this.url = url;
    this.runtime = null;
    this.emit({ method: 'Runtime.executionContextsCleared', params: {} });
    this.emit({ method: 'Page.frameNavigated', params: { frame: { id: 'main', loaderId: 'L', url }, type: 'Navigation' } });
    this.emit({ method: 'Page.domContentEventFired', params: { timestamp: 1 } });
    this.emit({ method: 'Page.loadEventFired', params: { timestamp: 2 } });
  }

  bindingCalled(name, payload, executionContextId = 1) {
    this.emit({ method: 'Runtime.bindingCalled', params: { name, payload: JSON.stringify(payload), executionContextId } });
  }

  _execute(msg) {
    if (msg.method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main', url: this.url } } };
    if (msg.method !== 'Runtime.evaluate') return {};
    const expression = String(msg.params?.expression || '');
    if (expression.startsWith(BUNDLE_PREFIX)) {
      if (this.bundleFailuresLeft > 0) {
        this.bundleFailuresLeft -= 1;
        return PAGE_EXCEPTION;
      }
      this.runtime = parseBundle(expression);
      return { result: { type: 'undefined' } };
    }
    if (expression === HOST_CHECK_EXPRESSION) {
      return { result: { type: 'object', value: { host: this.isApp, url: this.url } } };
    }
    if (HEALTH_RE.test(expression)) {
      return { result: { type: 'string', value: this.runtime ? 'object' : 'undefined' } };
    }
    if (expression.startsWith(SYNC_PREFIX)) {
      if (this.runtime) this.runtime.config = JSON.parse(expression.slice(SYNC_PREFIX.length, expression.lastIndexOf('); }')));
    } else if (expression.includes('__AG_HOLIDAY_FROST_RUNTIME__.destroy()')) {
      this.runtime = null;
    }
    return { result: { type: 'undefined' } };
  }

  _receive(socket, msg) {
    this.sent.push(msg);
    const refused = this.cdpError?.(msg);
    const reply = JSON.stringify(refused ? { id: msg.id, error: { message: refused } } : { id: msg.id, result: this._execute(msg) });
    if (this.replyDelayMs > 0) setTimeout(() => socket._deliver(reply), this.replyDelayMs);
    else setImmediate(() => socket._deliver(reply));
  }
}

/**
 * A page that really runs what the bridge sends: the real bundle on the fake DOM, with bindings and with
 * localStorage that outlives a reload. The page's globals (virtual timers included) are only in place
 * while page code runs, so the bridge keeps Node's own timers.
 */
class LivePage extends FakePage {
  constructor(id) {
    super(id);
    this.newDocumentScripts = [];
    this.storage = null;
    this.openDocument();
  }

  openDocument() {
    const before = Object.getOwnPropertyDescriptors(globalThis);
    this.env = installFakeDom({ autoMutationRecords: true, documentReady: false });
    this.globals = {};
    for (const [key, desc] of Object.entries(Object.getOwnPropertyDescriptors(globalThis))) {
      if (before[key]?.value !== desc.value || before[key]?.get !== desc.get) this.globals[key] = desc;
    }
    this.env.uninstall();
    this.run(() => {
      globalThis.__agHolidayFrostSaveConfig = (raw) =>
        this.bindingCalled('__agHolidayFrostSaveConfig', JSON.parse(raw));
      globalThis.__agHolidayFrostAction = () => {};
      if (this.storage !== null) localStorage.setItem(STORAGE_KEY, this.storage);
      for (const source of this.newDocumentScripts) vm.runInThisContext(source);
      this.env.finishDocumentLoad();
      this.env.createComposer();
      mountSettingsDialog(this.env);
      this.env.settle(400);
    });
  }

  /** Run `fn` as page code, then put Node's globals back and keep whatever the page defined. */
  run(fn) {
    const before = Object.getOwnPropertyDescriptors(globalThis);
    Object.defineProperties(globalThis, this.globals);
    try {
      return fn();
    } finally {
      this.storage = localStorage.getItem(STORAGE_KEY);
      const now = Object.getOwnPropertyDescriptors(globalThis);
      this.globals = {};
      for (const key of Object.keys(now)) {
        if (before[key]?.value === now[key].value && before[key]?.get === now[key].get) continue;
        this.globals[key] = now[key];
        if (before[key]) Object.defineProperty(globalThis, key, before[key]);
        else delete globalThis[key];
      }
    }
  }

  get liveConfig() {
    return this.run(() => globalThis.__AG_HOLIDAY_FROST_RUNTIME__?.getConfig() ?? null);
  }

  reload() {
    this.openDocument(); // the old document is gone without any teardown
    super.reload();
  }

  _execute(msg) {
    if (msg.method === 'Page.addScriptToEvaluateOnNewDocument') this.newDocumentScripts.push(msg.params.source);
    if (msg.method !== 'Runtime.evaluate' || msg.params.expression === HOST_CHECK_EXPRESSION) return super._execute(msg);
    return this.run(() => {
      const value = vm.runInThisContext(msg.params.expression);
      this.env.settle(400);
      return { result: typeof value === 'string' ? { type: 'string', value } : { type: 'undefined' } };
    });
  }
}

function createFakeWebSocket(pages) {
  const byUrl = new Map(pages.map((page) => [page.wsUrl, page]));
  return class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this._listeners = { open: [], message: [], error: [], close: [] };
      this._page = byUrl.get(url) || null;
      setImmediate(() => {
        if (this.readyState !== 0) return;
        if (this._page) this._page.connections += 1;
        if (!this._page || this._page.refuseConnections) {
          this.readyState = 3;
          this._fire('error', new Error('fake: no such target'));
          this._fire('close', {});
          return;
        }
        this.readyState = 1;
        this._page.sockets.add(this);
        this._fire('open', {});
      });
    }
    addEventListener(type, fn) {
      this._listeners[type]?.push(fn);
    }
    _fire(type, event) {
      for (const fn of this._listeners[type]) fn(event);
    }
    _deliver(data) {
      if (this.readyState === 1) this._fire('message', { data });
    }
    send(raw) {
      this._page._receive(this, JSON.parse(raw));
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this._page?.sockets.delete(this);
      setImmediate(() => this._fire('close', {}));
    }
  };
}

const bindingCommands = (page) => page.methods().filter((method) => /Binding$/.test(method));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, label, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) assert.fail(`timed out waiting for: ${label}`);
    await sleep(2);
  }
}

/** Bridge wired to fake pages; `listed` controls what the fake discovery reports. */
function setupBridge(t, pages, { config = null, ...options } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-bridge-'));
  const configPath = path.join(dir, 'holiday-frost.json');
  if (config) writeConfig(config, configPath);
  const state = { listed: pages, probeCalls: 0, logs: [] };
  const bridge = createCdpBridge({
    configPath,
    probe: async () => {
      state.probeCalls += 1;
      return { port: 49222, source: 'fake', targets: state.listed.map((page) => page.target) };
    },
    WebSocketImpl: createFakeWebSocket(pages),
    getBuildInfo: async () => ({ version: '0.0.0-test', isGitRepo: false, branch: null, commit: null, dirty: false }),
    logger: (line) => state.logs.push(line),
    ...options
  });
  t.after(() => {
    bridge.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { bridge, configPath, state };
}

test('bridge attaches to the probed page targets and boots the bundle with the stored config', async (t) => {
  const pageA = new FakePage('A');
  const pageB = new FakePage('B');
  const { bridge } = setupBridge(t, [pageA, pageB], { config: { enabled: true, snowDensity: 0.7 } });

  assert.equal(await bridge.syncTargets(), 2);
  assert.equal(bridge.getStatus().connectedTargets, 2);
  assert.equal(bridge.getStatus().port, 49222);

  for (const page of [pageA, pageB]) {
    const methods = page.methods();
    assert.ok(methods.includes('Runtime.enable'));
    assert.ok(methods.includes('Page.enable'));
    assert.deepEqual(
      page.sent.filter((msg) => msg.method === 'Runtime.addBinding').map((msg) => msg.params.name),
      ['__agHolidayFrostSaveConfig', '__agHolidayFrostAction']
    );
    assert.equal(page.runtime.config.snowDensity, 0.7);
    assert.equal(page.runtime.meta.version, '0.0.0-test');
  }

  // Already attached: nothing new to inject
  assert.equal(await bridge.syncTargets(), 0);
});

test('a save from one window is persisted and pushed to the other attached windows', async (t) => {
  const pageA = new FakePage('A');
  const pageB = new FakePage('B');
  const { bridge, configPath } = setupBridge(t, [pageA, pageB]);
  await bridge.syncTargets();

  pageB.bindingCalled('__agHolidayFrostSaveConfig', { enabled: false });
  await waitFor(() => pageA.runtime.config.enabled === false, 'window A receives the new config');

  assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).enabled, false);
  assert.equal(pageA.sent.filter(isConfigSync).length, 1);
  assert.equal(pageB.sent.filter(isConfigSync).length, 0, 'the window that saved is not echoed its own change');
});

test('removeLiveOverlay destroys the runtime only on targets returned by the injected probe', async () => {
  const page = new FakePage('A');
  page.runtime = { config: {}, meta: {} };
  const res = await removeLiveOverlay({
    probe: async () => ({ port: 49222, source: 'fake', targets: [page.target] }),
    WebSocketImpl: createFakeWebSocket([page])
  });
  assert.deepEqual(res, { port: 49222, cleaned: 1 });
  assert.equal(page.runtime, null);
  assert.deepEqual(page.methods(), ['Runtime.evaluate']);
});

// --- cdp-1 / engine-lifecycle-1 / engine-lifecycle-3: surviving a window reload ---------------------

test('a reloaded window is re-injected at DOM-ready with the config that is current at that moment', async (t) => {
  const pageA = new FakePage('A');
  const pageB = new FakePage('B');
  const { bridge } = setupBridge(t, [pageA, pageB], { config: { enabled: true, snowDensity: 0.7 } });
  await bridge.syncTargets();

  // The user changes settings in window B after the daemon attached
  pageB.bindingCalled('__agHolidayFrostSaveConfig', { enabled: false, snowDensity: 0.4 });
  await waitFor(() => pageA.runtime.config.enabled === false, 'window A receives the new config');

  // Ctrl+R / language-server restart: same target id, same socket, brand-new document
  pageA.reload();
  await waitFor(() => pageA.runtime !== null, 'window A gets the overlay back after the reload');

  assert.equal(pageA.bundles.length, 2, 'one bundle at attach, one for the new document');
  assert.equal(pageA.runtime.config.enabled, false, 'the new document boots with the saved config, not the attach-time one');
  assert.equal(pageA.runtime.config.snowDensity, 0.4);
  assert.equal(pageB.bundles.length, 1, 'the window that did not reload is left alone');
});

test('save, reload, one click: the file on disk keeps every saved setting', async (t) => {
  const page = new LivePage('A');
  const { bridge, configPath } = setupBridge(t, [page], {
    config: { enabled: true, theme: 'winter-frost', frostIntensity: 1, typingMelt: true }
  });
  await bridge.syncTargets();
  assert.equal(page.liveConfig.theme, 'winter-frost');

  // The user picks a theme, a frost intensity and switches a layer off after the daemon attached.
  const saved = { theme: 'sakura-drift', frostIntensity: 0.4, snowEnabled: false };
  page.run(() => {
    openPluginTab(page.env);
    pane(page.env).querySelector('.ag-hf-disclosure').click(); // the custom themes are folded away
    const label = globalThis.__AG_HOLIDAY_FROST_CORE__.THEMES['sakura-drift'].labelZh;
    pane(page.env).querySelectorAll('.ag-hf-target-card').find((card) => card.textContent.includes(label)).click();
    page.env.settle(400);
    buttonByText(page.env, '樣式 / 速度').click();
    const slider = rowByLabel(page.env, '角落濃郁度').querySelector('input');
    slider.value = '0.4';
    slider.dispatchEvent({ type: 'input', bubbles: true });
    slider.dispatchEvent({ type: 'change', bubbles: true });
    buttonByText(page.env, '互動 / 共存').click();
    toggleWithKeyboard(rowByLabel(page.env, '頂部飄落與堆積層').querySelector('input'));
    page.env.settle(400);
  });
  await waitFor(() => readConfig(configPath).snowEnabled === false, 'the changes reach the file');
  const onDisk = readConfig(configPath);
  for (const [key, value] of Object.entries(saved)) assert.equal(onDisk[key], value, key);

  page.reload();
  await waitFor(() => page.liveConfig !== null, 'the runtime is back after the reload');
  await sleep(20); // a late second injection would show up here
  assert.deepEqual(page.liveConfig, onDisk, 'the new document shows the saved settings');

  // One click in the settings tab.
  page.run(() => {
    openDrawerOfActiveTheme(page.env);
    buttonByText(page.env, '互動 / 共存').click();
    toggleWithKeyboard(rowByLabel(page.env, '打字體溫融霜').querySelector('input'));
    page.env.settle(400);
  });
  await waitFor(() => readConfig(configPath).typingMelt === false, 'the click reaches the file');
  assert.deepEqual(readConfig(configPath), { ...onDisk, typingMelt: false }, 'and changes nothing else');
});

test('nothing is registered to run in future documents, so no stale config can be replayed', async (t) => {
  const page = new FakePage('A');
  const { bridge } = setupBridge(t, [page]);
  await bridge.syncTargets();
  await bridge.hotReloadAll('manual');

  assert.equal(page.methods().includes('Page.addScriptToEvaluateOnNewDocument'), false);
  assert.equal(page.bundles.length, 2, 'the bundle crosses the socket once per attach and once per hot reload');
});

test('a bundle that throws inside the page is not counted as injected and is retried by the next sync', async (t) => {
  const page = new FakePage('A');
  page.bundleFailuresLeft = 1; // e.g. attached while the document had no <html> yet
  const { bridge } = setupBridge(t, [page]);

  assert.equal(await bridge.syncTargets(), 0, 'a boot that threw is not reported as injected');
  assert.equal(page.runtime, null);

  assert.equal(await bridge.syncTargets(), 1, 'the next sync tries again');
  assert.ok(page.runtime);
  assert.equal(page.bundles.length, 2);
});

test('the periodic sync restores a window whose runtime vanished without any DOM-ready event', async (t) => {
  const page = new FakePage('A');
  const { bridge } = setupBridge(t, [page]);
  await bridge.syncTargets();

  page.runtime = null; // event missed, or the document was replaced while the socket was busy
  assert.equal(await bridge.syncTargets(), 1);
  assert.ok(page.runtime);
  assert.equal(page.bundles.length, 2);

  // Healthy window: the whole per-poll cost is one tiny by-value probe
  const before = page.sent.length;
  assert.equal(await bridge.syncTargets(), 0);
  const extra = page.sent.slice(before);
  assert.equal(extra.length, 1);
  assert.equal(extra[0].method, 'Runtime.evaluate');
  assert.match(extra[0].params.expression, HEALTH_RE);
  assert.equal(extra[0].params.returnByValue, true);
  assert.ok(extra[0].params.expression.length < 80);
});

test('a page that keeps throwing is retried with a growing gap, and a new document resets the gap', async (t) => {
  const page = new FakePage('A');
  page.bundleFailuresLeft = Infinity;
  const { bridge } = setupBridge(t, [page]);

  for (let cycle = 0; cycle < 16; cycle++) await bridge.syncTargets();
  // attempts land on cycles 1, 2, 4, 8, 16 (0, 1, 3, 7 polls skipped in between)
  assert.equal(page.bundles.length, 5);
  const commandsBefore = page.sent.length;
  await bridge.syncTargets();
  assert.equal(page.sent.length, commandsBefore, 'while backing off, the window is not even probed');

  page.bundleFailuresLeft = 0;
  page.reload();
  await waitFor(() => page.runtime !== null, 'a fresh document is injected at once, regardless of the back-off');
  assert.equal(page.bundles.length, 6);
});

test('a window that navigates away loses its bindings and session, and is attached again once it is back', async (t) => {
  const hub = new FakePage('hub');
  const tab = new FakePage('tab');
  const { bridge, configPath, state } = setupBridge(t, [hub, tab], { config: { enabled: true } });
  await bridge.syncTargets();

  tab.reload('https://example.com/');
  // Same tick, before any reply: the page that replaced the app calls a binding
  tab.bindingCalled('__agHolidayFrostSaveConfig', { enabled: false });
  tab.bindingCalled('__agHolidayFrostAction', { reqId: 'x', action: 'getMeta' });
  assert.equal(bridge.getStatus().connectedTargets, 1, 'dropped as soon as the navigation is reported');
  await waitFor(() => tab.sockets.size === 0, 'the connection is closed');

  assert.deepEqual(
    tab.sent.filter((msg) => msg.method === 'Runtime.removeBinding').map((msg) => msg.params.name),
    ['__agHolidayFrostSaveConfig', '__agHolidayFrostAction']
  );
  assert.equal(tab.methods().includes('Page.addScriptToEvaluateOnNewDocument'), false, 'there is no script to remove');
  assert.equal(tab.bundles.length, 1, 'no bundle follows the tab to a foreign site');
  assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).enabled, true);
  assert.equal(await bridge.hotReloadAll('manual'), 1, 'only the remaining window');

  state.listed = [hub]; // discovery no longer reports it as eligible
  assert.equal(await bridge.syncTargets(), 0);

  tab.reload('http://127.0.0.1:41234/');
  state.listed = [hub, tab];
  assert.equal(await bridge.syncTargets(), 1);
  assert.ok(tab.runtime);
});

test('a session is dropped when its port no longer lists the page, and kept when the port did not answer', async (t) => {
  const pageA = new FakePage('A');
  const pageB = new FakePage('B');
  let endpoints = null;
  const { bridge } = setupBridge(t, [pageA, pageB], {
    probe: async () => ({ port: endpoints[0]?.port ?? null, targets: endpoints.flatMap((e) => e.targets), endpoints })
  });
  endpoints = [{ port: 1, trust: 'app', targets: [pageA.target] }, { port: 2, trust: 'app', targets: [pageB.target] }];
  assert.equal(await bridge.syncTargets(), 2);

  endpoints = []; // both timed out once: no evidence that anything is gone
  await bridge.syncTargets();
  assert.equal(bridge.getStatus().connectedTargets, 2);

  endpoints = [{ port: 1, trust: 'app', targets: [] }]; // port 1 answers without the page, port 2 is silent
  await bridge.syncTargets();
  assert.equal(bridge.getStatus().connectedTargets, 1);
  await waitFor(() => pageA.sockets.size === 0, 'window A is released');
  assert.equal(pageB.sockets.size, 1);
  assert.deepEqual(bindingCommands(pageA).slice(2), ['Runtime.removeBinding', 'Runtime.removeBinding']);
});

test('a window that goes through a data: splash, and one re-created under a new id, end with one session each', async (t) => {
  const page = new FakePage('A');
  const next = new FakePage('A2');
  const { bridge, state } = setupBridge(t, [page, next]);
  state.listed = [page];
  await bridge.syncTargets();

  page.reload('data:text/html,<p>splash</p>');
  assert.equal(bridge.getStatus().connectedTargets, 0);
  page.reload('http://127.0.0.1:41235/'); // the language server came back on another port
  await bridge.syncTargets();
  assert.equal(bridge.getStatus().connectedTargets, 1);
  await waitFor(() => page.sockets.size === 1, 'the first connection is gone, the second serves the page');
  assert.ok(page.runtime);

  for (const socket of [...page.sockets]) socket.close(); // target destroyed by the app
  await waitFor(() => bridge.getStatus().connectedTargets === 0, 'the closed target is forgotten');
  state.listed = [next];
  assert.equal(await bridge.syncTargets(), 1);
  assert.ok(next.runtime);
});

test('a hot reload marks its reason once; a later page load does not replay the notice', async (t) => {
  const page = new FakePage('A');
  const { bridge } = setupBridge(t, [page]);
  await bridge.syncTargets();
  assert.equal(page.runtime.meta.lastReloadReason, undefined);

  assert.equal(await bridge.hotReloadAll('manual'), 1);
  assert.equal(page.runtime.meta.lastReloadReason, 'manual');
  assert.equal(page.runtime.meta.hotReloadCount, 1);

  page.reload();
  await waitFor(() => page.runtime !== null, 'reloaded window is injected');
  assert.equal(page.runtime.meta.lastReloadReason, undefined);
  assert.equal(page.runtime.meta.hotReloadCount, 1);
});

// --- cdp-8: a reload requested during a reload must not be dropped ------------------------------------

test('a hot reload requested while another is in flight runs once more afterwards instead of being dropped', async (t) => {
  const pageA = new FakePage('A', { replyDelayMs: 25 });
  const pageB = new FakePage('B', { replyDelayMs: 25 });
  const { bridge, configPath } = setupBridge(t, [pageA, pageB], { config: { snowDensity: 0.5 } });
  await bridge.syncTargets();

  const first = bridge.hotReloadAll('source-change');
  await waitFor(() => pageA.sent.filter(isBundle).length === 2, 'first pass is injecting window A');

  // What the pass reads at its start (source files, config) changes while it is still injecting
  writeConfig({ snowDensity: 0.9 }, configPath);
  const second = bridge.hotReloadAll('source-change');
  const third = bridge.hotReloadAll('manual');

  assert.equal(await first, 2);
  assert.equal(await second, 2, 'a queued request resolves with the pass that served it, not with 0');
  assert.equal(await third, 2);

  for (const page of [pageA, pageB]) {
    assert.equal(page.bundles.length, 3, 'attach + first pass + exactly one follow-up pass');
    assert.equal(page.runtime.config.snowDensity, 0.9, 'the follow-up pass re-read what changed meanwhile');
    assert.equal(page.runtime.meta.hotReloadCount, 2);
    assert.equal(page.runtime.meta.lastReloadReason, 'manual', 'the latest queued reason wins');
  }
  assert.equal(bridge.getStatus().hotReloadCount, 2);
});

// --- cdp-2 / app-compat-4: only the app's own UI gets the bindings and the bundle ---------------------

test('the host check recognises the app by its preload bridges, before anything is rendered', () => {
  const run = (globals) => vm.runInNewContext(HOST_CHECK_EXPRESSION, globals);
  const loopback = { protocol: 'http:', href: 'http://127.0.0.1:41234/' };
  const bridges = { nativeStorage: {}, nativeNotifications: {}, agent: {}, extensions: {}, electronNative: {} };

  assert.deepEqual({ ...run({ location: loopback, ...bridges }) }, { host: true, url: loopback.href }, 'no DOM needed');
  assert.equal(run({ location: loopback, nativeStorage: {}, extensions: {} }).host, true, 'tolerates renamed bridges');
  assert.equal(run({ location: { protocol: 'vscode-file:', href: 'vscode-file://vscode-app/x.html' } }).host, true);

  assert.equal(run({ location: loopback }).host, false, 'a dev server on localhost');
  assert.equal(run({ location: loopback, agent: {} }).host, false, 'one common name is not enough');
  assert.equal(run({ location: loopback, agent: null, extensions: 'x', nativeStorage: undefined }).host, false);
  // <div id="agent"> is reachable as window.agent through the prototype chain only
  assert.equal(vm.runInNewContext(`Object.setPrototypeOf(globalThis, { agent: {}, extensions: {} }); ${HOST_CHECK_EXPRESSION}`, { location: loopback }).host, false);
});

test('a loopback page that is not the app gets no binding and no bundle, and is retried with a growing gap', async (t) => {
  const hub = new FakePage('hub');
  const dev = new FakePage('dev', { url: 'http://localhost:5173/', isApp: false });
  const { bridge } = setupBridge(t, [hub, dev]);

  assert.equal(await bridge.syncTargets(), 1);
  assert.equal(bridge.getStatus().connectedTargets, 1);
  for (let cycle = 0; cycle < 7; cycle++) await bridge.syncTargets();

  assert.deepEqual(bindingCommands(dev), []);
  assert.equal(dev.bundles.length, 0);
  const checks = () => dev.sent.filter((msg) => msg.params?.expression === HOST_CHECK_EXPRESSION).length;
  assert.equal(checks(), 4, 'checked on polls 1, 2, 4 and 8');
  assert.ok(hub.runtime, 'the real window is unaffected');
});

test('a window that fails the host check once is attached as soon as it passes', async (t) => {
  const page = new FakePage('A', { isApp: false });
  const { bridge } = setupBridge(t, [page]);
  assert.equal(await bridge.syncTargets(), 0);
  page.isApp = true;
  assert.equal(await bridge.syncTargets(), 1);
  assert.ok(page.runtime);
});

test('the host check runs again after a navigation: a dev page on the same target loses the bindings', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { enabled: true } });
  await bridge.syncTargets();

  page.isApp = false;
  page.reload('http://localhost:5173/');
  page.bindingCalled('__agHolidayFrostSaveConfig', { enabled: false });
  await waitFor(() => bridge.getStatus().connectedTargets === 0, 'the session is dropped');
  await waitFor(() => page.sockets.size === 0, 'the socket is closed');

  assert.equal(page.bundles.length, 1, 'only the bundle of the first document');
  assert.equal(page.methods().filter((method) => method === 'Runtime.removeBinding').length, 2);
  assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).enabled, true, 'its binding call was refused');
});

// --- the opt-in default-port guess may not start updates ----------------------------------------------

const ACTION_RESULT_RE = /onHostActionResult\((\{.*\})\); \}$/;
const actionResults = (page) =>
  page.sent.map((msg) => ACTION_RESULT_RE.exec(String(msg.params?.expression || ''))).filter(Boolean).map((m) => JSON.parse(m[1]));

test('applyUpdate is refused when the port came from the default-port fallback, and served otherwise', async (t) => {
  for (const [trust, allowed] of [['app', true], ['explicit', true], ['default', false]]) {
    const page = new FakePage('A');
    let pulls = 0;
    const { bridge } = setupBridge(t, [page], {
      probe: async () => ({ port: 9222, source: 'fake', trust, targets: [page.target] }),
      updater: {
        checkForUpdates: async () => ({ ok: true }),
        applyUpdate: async () => {
          pulls += 1;
          return { ok: true, applied: false, status: 'up_to_date' };
        }
      }
    });
    await bridge.syncTargets();
    page.bindingCalled('__agHolidayFrostAction', { reqId: 'r1', action: 'applyUpdate' });
    await waitFor(() => actionResults(page).length === 1, `reply for ${trust}`);
    assert.equal(pulls, allowed ? 1 : 0, trust);
    assert.equal(actionResults(page)[0].result.ok, allowed, trust);
  }
});

// --- failed injections are recorded and back off -------------------------------------------------------

test('connection failures are recorded and retried with a growing gap', async (t) => {
  const page = new FakePage('A');
  page.refuseConnections = true;
  const { bridge } = setupBridge(t, [page]);
  assert.equal(bridge.getStatus().lastError, null);

  for (let cycle = 0; cycle < 8; cycle++) await bridge.syncTargets();
  assert.equal(page.connections, 4, 'polls 1, 2, 4 and 8');
  assert.equal(bridge.getStatus().connectedTargets, 0);
  const { lastError } = bridge.getStatus();
  assert.match(lastError.message, /no such target/);
  assert.equal(new Date(lastError.at).toISOString(), lastError.at);

  page.refuseConnections = false;
  for (let cycle = 0; cycle < 8; cycle++) await bridge.syncTargets();
  assert.ok(page.runtime, 'attached once the gap is over');
  assert.deepEqual(bridge.getStatus().lastError, lastError, 'the last error stays readable after the recovery');
});

test('a command the browser refuses is recorded, backs off and is repaired on the kept session', async (t) => {
  const page = new FakePage('A');
  page.cdpError = (msg) => (isBundle(msg) ? 'Internal error' : null);
  const { bridge, state } = setupBridge(t, [page]);

  for (let cycle = 0; cycle < 8; cycle++) await bridge.syncTargets();
  assert.equal(page.sent.filter(isBundle).length, 4, 'polls 1, 2, 4 and 8');
  assert.equal(page.connections, 1, 'the open connection is reused');
  assert.equal(bridge.getStatus().lastError.message, 'Internal error');
  assert.equal(state.logs.filter((line) => line.includes('Internal error')).length, 1, 'logged once per streak');

  page.cdpError = null;
  page.reload();
  await waitFor(() => page.runtime !== null, 'the next document is injected at once');
});

test('a throwing bundle, a failing hot reload and a failing discovery all show up as lastError', async (t) => {
  const page = new FakePage('A');
  let probeFails = false;
  const { bridge } = setupBridge(t, [page], {
    probe: async () => {
      if (probeFails) throw new Error('probe exploded');
      return { port: 1, trust: 'app', targets: [page.target] };
    }
  });
  await bridge.syncTargets();
  page.bundleFailuresLeft = 1;
  assert.equal(await bridge.hotReloadAll('manual'), 0);
  assert.match(bridge.getStatus().lastError.message, /Bundle threw in the page: TypeError/);

  probeFails = true;
  assert.equal(await bridge.syncTargets(), 0);
  assert.equal(bridge.getStatus().lastError.message, 'probe exploded');
});

test('a page that is not the app, and a window that navigates away mid-injection, are not errors', async (t) => {
  const dev = new FakePage('dev', { isApp: false });
  const tab = new FakePage('tab', { replyDelayMs: 10 });
  const { bridge } = setupBridge(t, [dev, tab]);
  const sync = bridge.syncTargets();
  await waitFor(() => tab.sent.length > 0, 'injection into the tab started');
  tab.reload('https://example.com/');
  await sync;
  assert.equal(bridge.getStatus().lastError, null);
  assert.equal(tab.bundles.length, 0);
});

// --- build meta: daemon start, injection and hot reload are three different times -----------------------

test('hotReloadedAt is null until a hot reload happened; daemonStartedAt and injectedAt are separate', async (t) => {
  const page = new FakePage('A');
  const daemonStartedAt = '2026-01-02T03:04:05.678Z';
  const { bridge } = setupBridge(t, [page], { daemonStartedAt });
  const isIso = (value) => typeof value === 'string' && new Date(value).toISOString() === value;
  const askMeta = async (reqId) => {
    page.bindingCalled('__agHolidayFrostAction', { reqId, action: 'getMeta' });
    await waitFor(() => actionResults(page).some((item) => item.reqId === reqId), `getMeta ${reqId}`);
    return actionResults(page).find((item) => item.reqId === reqId).result.meta;
  };

  await bridge.syncTargets();
  const first = page.runtime.meta;
  assert.equal(first.daemonStartedAt, daemonStartedAt);
  assert.equal(first.hotReloadedAt, null);
  assert.ok(isIso(first.injectedAt));
  const asked = await askMeta('m1');
  assert.deepEqual([asked.hotReloadedAt, asked.injectedAt], [null, first.injectedAt], 'asking is neither a reload nor an injection');

  await sleep(5);
  await bridge.hotReloadAll('manual');
  const reloaded = page.runtime.meta;
  assert.ok(isIso(reloaded.hotReloadedAt));
  assert.ok(reloaded.injectedAt > first.injectedAt);

  await sleep(5);
  page.reload();
  await waitFor(() => page.runtime !== null, 're-injected');
  assert.equal(page.runtime.meta.hotReloadedAt, reloaded.hotReloadedAt, 'a page load is not a hot reload');
  assert.ok(page.runtime.meta.injectedAt > reloaded.injectedAt);
  assert.equal(page.runtime.meta.daemonStartedAt, daemonStartedAt);
  assert.equal(bridge.getStatus().hotReloadedAt, reloaded.hotReloadedAt);
  await waitFor(() => bridge.getStatus().lastInjectedAt === page.runtime.meta.injectedAt, 'status follows');
});

// --- status transitions --------------------------------------------------------------------------------

test('the status is published on transitions only, from start to stop', async (t) => {
  const page = new FakePage('A');
  const seen = [];
  let endpoints = [];
  const { bridge } = setupBridge(t, [page], {
    onStatus: (snapshot) => seen.push(snapshot),
    idleRetryMinMs: 60000, // the test drives every poll itself
    idleRetryMaxMs: 60000,
    probe: async () => {
      const first = endpoints.find((endpoint) => endpoint.targets.length > 0) || {};
      return { ...first, port: first.port ?? null, targets: endpoints.flatMap((e) => e.targets), endpoints };
    }
  });
  const brief = (s) => [s.state, s.port, s.attachedTargets, s.hotReloadCount, s.lastError?.message ?? null];
  const endpoint = (port) => ({ port, source: 'fake', trust: 'app', appVersion: '2.43.0', targets: [page.target] });

  await bridge.syncTargets();
  assert.deepEqual(seen, [], 'a bridge that was not started reports nothing');

  bridge.start();
  await sleep(20);
  assert.deepEqual(seen.map(brief), [['searching', null, 0, 0, null]]);

  endpoints = [endpoint(50001)];
  await bridge.syncTargets();
  assert.deepEqual(brief(seen.at(-1)), ['attached', 50001, 1, 0, null]);
  assert.deepEqual([seen.at(-1).portSource, seen.at(-1).appVersion], ['fake', '2.43.0']);
  assert.equal(seen.at(-1).lastInjectedAt, page.runtime.meta.injectedAt);

  const afterAttach = seen.length;
  for (let i = 0; i < 3; i++) await bridge.syncTargets();
  assert.equal(seen.length, afterAttach, 'no heartbeat');

  await bridge.hotReloadAll('manual');
  assert.equal(seen.length, afterAttach + 1);
  assert.deepEqual(brief(seen.at(-1)), ['attached', 50001, 1, 1, null]);
  assert.ok(seen.at(-1).hotReloadedAt);

  page.bundleFailuresLeft = 1;
  await bridge.hotReloadAll('manual');
  assert.match(seen.at(-1).lastError.message, /Bundle threw/);

  endpoints = [endpoint(50002)]; // the app restarted on another port
  for (const socket of [...page.sockets]) socket.close();
  await waitFor(() => seen.at(-1).state === 'searching', 'detach');
  await bridge.syncTargets();
  assert.deepEqual([seen.at(-1).state, seen.at(-1).port], ['attached', 50002]);

  bridge.reportError(new Error('from the process'));
  assert.equal(seen.at(-1).lastError.message, 'from the process');

  bridge.stop();
  assert.deepEqual([seen.at(-1).state, seen.at(-1).port, seen.at(-1).attachedTargets], ['stopped', null, 0]);
  const afterStop = seen.length;
  bridge.reportError(new Error('late'));
  await sleep(10);
  assert.equal(seen.length, afterStop, 'silent after stop');
});

// --- cdp-5: a broken config file is not "back to defaults" ----------------------------------------------

test('an unreadable config file keeps the last good settings through hot reload, page load and save', async (t) => {
  const page = new FakePage('A');
  const good = { snowDensity: 0.9, customColorEnabled: true, theme: 'aurora-ice' };
  const { bridge, configPath } = setupBridge(t, [page], { config: good });
  await bridge.syncTargets();

  const text = fs.readFileSync(configPath, 'utf8');
  fs.writeFileSync(configPath, text.slice(0, text.length / 2), 'utf8'); // hand edit without the closing brace
  await bridge.hotReloadAll('manual');
  assert.equal(page.runtime.config.snowDensity, 0.9);
  assert.match(bridge.getStatus().lastError.message, /not valid JSON/);

  page.bindingCalled('__agHolidayFrostSaveConfig', { enabled: false });
  const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.deepEqual([saved.enabled, saved.snowDensity, saved.customColorEnabled, saved.theme], [false, 0.9, true, 'aurora-ice']);

  fs.unlinkSync(configPath); // deleting the file still resets
  await bridge.hotReloadAll('manual');
  assert.notEqual(page.runtime.config.theme, 'aurora-ice');
});

test('the config watcher does not push defaults while the file is unreadable', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { snowDensity: 0.9 } });
  bridge.start();
  await waitFor(() => page.runtime !== null, 'attached');

  fs.writeFileSync(configPath, '{"snowDensity": 0.4,', 'utf8');
  await waitFor(() => /not valid JSON/.test(bridge.getStatus().lastError?.message), 'the watcher noticed the file', 6000);
  assert.equal(page.sent.filter(isConfigSync).length, 0);
  fs.writeFileSync(configPath, '{"snowDensity": 0.4}', 'utf8');
  await waitFor(() => page.runtime.config.snowDensity === 0.4, 'the repaired file is applied', 6000);
});

// --- studio-server-6: an update that needs a new host process --------------------------------------------

test('an update that needs a new host process restarts it, or says that a manual restart is due', async (t) => {
  for (const [needsDaemonRestart, withHook] of [[true, true], [true, false], [false, false]]) {
    const label = JSON.stringify({ needsDaemonRestart, withHook });
    const page = new FakePage('A');
    let restarts = 0;
    const { bridge } = setupBridge(t, [page], {
      onRestartRequested: withHook ? () => (restarts += 1) : null,
      updater: {
        checkForUpdates: async () => ({ ok: true }),
        applyUpdate: async () => ({ ok: true, applied: true, status: 'updated', needsDaemonRestart, message: 'done' })
      }
    });
    await bridge.syncTargets();
    page.bindingCalled('__agHolidayFrostAction', { reqId: 'u', action: 'applyUpdate' });
    await waitFor(() => actionResults(page).length === 1, label);
    const { result } = actionResults(page)[0];
    assert.equal(Boolean(result.manualRestartRequired), needsDaemonRestart && !withHook, label);
    assert.equal(result.message === 'done', !(needsDaemonRestart && !withHook), label);
    if (withHook) await waitFor(() => restarts === 1, 'restart requested');
    assert.equal(restarts, withHook ? 1 : 0, label);
  }
});

// --- bindings are served to the main frame only ----------------------------------------------------------

test('a binding call from a frame embedded in the app is ignored, the main frame is served', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { snowDensity: 0.7 } });
  await bridge.syncTargets();
  const contextCreated = (id, frameId) =>
    page.emit({ method: 'Runtime.executionContextCreated', params: { context: { id, origin: 'x', auxData: { isDefault: true, frameId } } } });
  contextCreated(1, 'main');
  contextCreated(2, 'sidecar-frame');
  const density = () => JSON.parse(fs.readFileSync(configPath, 'utf8')).snowDensity;

  page.bindingCalled('__agHolidayFrostSaveConfig', { snowDensity: 0.2 }, 2);
  assert.equal(density(), 0.7);
  page.bindingCalled('__agHolidayFrostSaveConfig', { snowDensity: 0.4 }, 1);
  assert.equal(density(), 0.4);

  page.reload(); // context ids start over in the new document
  await waitFor(() => page.runtime !== null, 're-injected');
  page.bindingCalled('__agHolidayFrostSaveConfig', { snowDensity: 0.5 }, 2);
  assert.equal(density(), 0.5, 'a context nothing is known about is not refused');
});

test('a window that missed a hot reload gets it with the next poll, although its old runtime is alive', async (t) => {
  const page = new FakePage('A');
  const { bridge } = setupBridge(t, [page]);
  await bridge.syncTargets();
  page.cdpError = (msg) => (isBundle(msg) ? 'Internal error' : null);
  assert.equal(await bridge.hotReloadAll('source-change'), 0);
  assert.equal(page.runtime.meta.hotReloadCount, 0, 'still the previous runtime');

  page.cdpError = null;
  assert.equal(await bridge.syncTargets(), 1);
  assert.equal(page.runtime.meta.hotReloadCount, 1);
  assert.equal(await bridge.syncTargets(), 0, 'and only once');
});

// --- settings that must survive a bad moment -------------------------------------------------------------

/** While `state.on`, reading the config fails the way it does when another program holds it exclusively. */
function lockConfig(t, configPath) {
  const state = { on: true };
  const real = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (file, ...rest) => {
    if (state.on && file === configPath) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    return real(file, ...rest);
  });
  return state;
}

test('a refused binding is asked for again with the next injection', async (t) => {
  for (const refusedName of ['__agHolidayFrostSaveConfig', '__agHolidayFrostAction']) {
    const page = new FakePage('A');
    const granted = new Set();
    let refusals = 1;
    page.cdpError = (msg) => {
      if (msg.method !== 'Runtime.addBinding') return null;
      if (msg.params.name === refusedName && refusals-- > 0) return 'Inspected target navigated or closed';
      granted.add(msg.params.name);
      return null;
    };
    const { bridge } = setupBridge(t, [page]);
    await bridge.syncTargets();
    await bridge.syncTargets();
    assert.deepEqual([...granted].sort(), ['__agHolidayFrostAction', '__agHolidayFrostSaveConfig'], refusedName);
    assert.notEqual(page.runtime, null);

    page.url = 'https://example.com/'; // letting go still takes both back
    page.reload();
    await waitFor(() => page.methods().filter((m) => m === 'Runtime.removeBinding').length === 2, 'bindings removed');
  }
});

test('a daemon that stood by starts with the settings that are on disk by then', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { theme: 'winter-frost', snowDensity: 0.5 } });
  writeConfig({ theme: 'aurora-ice', snowDensity: 1.4 }, configPath); // by the daemon that was running meanwhile
  bridge.start();
  await waitFor(() => page.runtime !== null, 'attached');
  assert.deepEqual([page.runtime.config.theme, page.runtime.config.snowDensity], ['aurora-ice', 1.4]);
});

test('a config file that is locked at the start is waited for, not taken for defaults', async (t) => {
  const page = new FakePage('A');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-bridge-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const configPath = path.join(dir, 'holiday-frost.json');
  writeConfig({ theme: 'aurora-ice', snowDensity: 1.4 }, configPath);
  const lock = lockConfig(t, configPath);
  const { bridge } = setupBridge(t, [page], { configPath, configRetryMs: 20 });
  bridge.start();
  await waitFor(() => /EBUSY/.test(bridge.getStatus().lastError?.message), 'the reason is reported');
  await sleep(60);
  assert.equal(page.bundles.length, 0, 'no window may show, and later save, settings nobody has read');
  lock.on = false;
  await waitFor(() => page.runtime !== null, 'attached once the file can be read', 4000);
  assert.deepEqual([page.runtime.config.theme, page.runtime.config.snowDensity], ['aurora-ice', 1.4]);
});

test('a config change that is locked when the watcher looks is applied after the lock is gone', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { snowDensity: 0.9 }, configRetryMs: 20 });
  bridge.start();
  await waitFor(() => page.runtime !== null, 'attached');
  const lock = lockConfig(t, configPath);
  fs.writeFileSync(configPath, '{"snowDensity": 0.4}', 'utf8');
  await waitFor(() => /EBUSY/.test(bridge.getStatus().lastError?.message), 'the watcher met the lock', 6000);
  assert.equal(page.runtime.config.snowDensity, 0.9);
  lock.on = false; // nothing touches the file again
  await waitFor(() => page.runtime.config.snowDensity === 0.4, 'the change is applied', 2000);
});

test('a save that cannot be written is reported and written later, without undoing other changes', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath, state } = setupBridge(t, [page], {
    config: { snowDensity: 0.9, theme: 'winter-frost' },
    saveRetryMs: 30
  });
  await bridge.syncTargets();
  const lock = lockConfig(t, configPath);
  page.bindingCalled('__agHolidayFrostSaveConfig', { ...page.runtime.config, snowDensity: 0.4 });
  assert.match(bridge.getStatus().lastError?.message ?? '', /could not be saved.*EBUSY/);
  assert.ok(state.logs.some((line) => /could not be saved/.test(line)));

  lock.on = false;
  writeConfig({ theme: 'aurora-ice' }, configPath); // the Studio, before the retry
  await waitFor(() => readConfig(configPath).snowDensity === 0.4, 'the retry wrote the change');
  assert.equal(readConfig(configPath).theme, 'aurora-ice', 'only what was changed in the app is written again');
});

test('the back-off holds in a window that changed its address without loading a page', async (t) => {
  const page = new FakePage('A');
  const { bridge } = setupBridge(t, [page]);
  await bridge.syncTargets();
  page.url = 'http://127.0.0.1:41234/c/42'; // history.pushState: only the target list shows it
  page.runtime = null;
  page.bundleFailuresLeft = 99;
  const before = page.bundles.length;
  for (let i = 0; i < 8; i++) await bridge.syncTargets();
  assert.equal(page.bundles.length - before, 4, 'polls 1, 2, 4 and 8 instead of every one');
});

// --- the answer to an update reaches the window that asked --------------------------------------------------

test('a failed update answers the runtime that asked: files that changed on the way do not replace it', async (t) => {
  const page = new FakePage('A');
  let mtimeMs = 1;
  const realStat = fs.statSync;
  t.mock.method(fs, 'statSync', (file, ...rest) =>
    /engine-core\.js$/.test(String(file)) ? { mtimeMs, size: 1 } : realStat(file, ...rest)
  );
  t.mock.method(fs, 'watch', () => {
    throw new Error('no watcher: the fallback poll does the work');
  });
  const { bridge } = setupBridge(t, [page], {
    fallbackPollConfigMs: 5,
    updater: {
      checkForUpdates: async () => ({ ok: true }),
      applyUpdate: async () => {
        mtimeMs = 2; // git writes the new file ...
        await sleep(60);
        mtimeMs = 3; // ... and the undo puts the old one back, with a new time
        await sleep(60);
        return { ok: false, applied: false, status: 'error', message: 'undone' };
      }
    }
  });
  bridge.start();
  await waitFor(() => page.runtime !== null, 'attached');
  const bundles = page.bundles.length;
  page.bindingCalled('__agHolidayFrostAction', { reqId: 'u', action: 'applyUpdate' });
  await waitFor(() => actionResults(page).length === 1, 'reply');
  await sleep(60);
  assert.equal(page.bundles.length, bundles, 'a new runtime would not know the request and drop the message');

  mtimeMs = 4;
  await waitFor(() => page.bundles.length > bundles, 'later changes reload as before');
});

test('the reload after an update carries the hint that a manual restart is due, once', async (t) => {
  const page = new FakePage('A');
  const { bridge } = setupBridge(t, [page], {
    updater: {
      checkForUpdates: async () => ({ ok: true }),
      applyUpdate: async () => ({ ok: true, applied: true, status: 'updated', needsDaemonRestart: true, message: 'done' })
    }
  });
  await bridge.syncTargets();
  page.bindingCalled('__agHolidayFrostAction', { reqId: 'u', action: 'applyUpdate' });
  await waitFor(() => actionResults(page).length === 1, 'reply');
  assert.equal(page.runtime.meta.lastReloadReason, 'git-update');
  assert.match(page.runtime.meta.lastReloadNotice, /手動重新啟動/);
  page.reload();
  await waitFor(() => page.runtime !== null, 'reloaded');
  assert.equal(page.runtime.meta.lastReloadNotice, undefined);
});

test('a repeated save does not replace a newer value of the same setting', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { snowDensity: 0.9, fallSpeed: 1 }, saveRetryMs: 30 });
  await bridge.syncTargets();
  const lock = lockConfig(t, configPath);
  page.bindingCalled('__agHolidayFrostSaveConfig', { ...page.runtime.config, snowDensity: 0.4, fallSpeed: 1.5 });
  lock.on = false;
  writeConfig({ snowDensity: 1.2 }, configPath); // chosen in the Studio after the failed save
  await waitFor(() => readConfig(configPath).fallSpeed === 1.5, 'the untouched setting is written');
  assert.equal(readConfig(configPath).snowDensity, 1.2);
});

test('a lock that ends while a save is running does not bring back cached settings', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { snowDensity: 0.9, theme: 'winter-frost' } });
  await bridge.syncTargets();
  writeConfig({ theme: 'aurora-ice' }, configPath); // not noticed yet
  const real = fs.readFileSync;
  let refusals = 1;
  t.mock.method(fs, 'readFileSync', (file, ...rest) => {
    if (file === configPath && refusals-- > 0) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
    return real(file, ...rest);
  });
  page.bindingCalled('__agHolidayFrostSaveConfig', { snowDensity: 0.4 });
  assert.deepEqual([readConfig(configPath).snowDensity, readConfig(configPath).theme], [0.4, 'aurora-ice']);
});

test('a file that is damaged when the bridge starts does not replace settings that were read before', async (t) => {
  const page = new FakePage('A');
  const { bridge, configPath } = setupBridge(t, [page], { config: { snowDensity: 0.4 } });
  fs.writeFileSync(configPath, '{"snowDensity": 0.4,', 'utf8');
  bridge.start();
  await waitFor(() => page.runtime !== null, 'attached');
  assert.equal(page.runtime.config.snowDensity, 0.4);
  assert.match(bridge.getStatus().lastError.message, /keeping the last good settings/);
});
