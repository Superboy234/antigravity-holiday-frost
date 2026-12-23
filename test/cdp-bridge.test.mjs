import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCdpBridge, removeLiveOverlay } from '../antigravity/cdp-bridge.mjs';
import { writeConfig } from '../src/config-store.mjs';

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
  constructor(id, { url = 'http://127.0.0.1:41234/', replyDelayMs = 0 } = {}) {
    this.id = id;
    this.url = url;
    this.wsUrl = `ws://fake.invalid/devtools/page/${id}`;
    this.replyDelayMs = replyDelayMs;
    this.sent = [];
    this.sockets = new Set();
    this.runtime = null; // { config, meta } once a bundle booted in the current document
    this.bundleFailuresLeft = 0; // next N bundle evaluations throw inside the page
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

  bindingCalled(name, payload) {
    this.emit({ method: 'Runtime.bindingCalled', params: { name, payload: JSON.stringify(payload), executionContextId: 1 } });
  }

  _execute(msg) {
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
    const reply = JSON.stringify({ id: msg.id, result: this._execute(msg) });
    if (this.replyDelayMs > 0) setTimeout(() => socket._deliver(reply), this.replyDelayMs);
    else setImmediate(() => socket._deliver(reply));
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
        if (!this._page) {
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
