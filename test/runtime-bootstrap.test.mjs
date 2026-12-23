import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../test-support/fake-dom.mjs';
import { injectRuntime, resetRuntime, pluginLayers, setNativeOverlay } from '../test-support/runtime-loader.mjs';

const IDLE = { raf: 0, timeouts: 0, intervals: 0 };
const DOM_SYNC_DEBOUNCE_MS = 400; // runtime debounces DOM rescans by 350 ms

function setupDom(t, options = {}) {
  const env = installFakeDom({ autoMutationRecords: true, ...options });
  t.after(() => {
    resetRuntime();
    env.uninstall();
  });
  return env;
}

test('runtime decorates composers as they come and go, and destroy leaves nothing behind', (t) => {
  const env = setupDom(t);
  const first = env.createComposer();

  const runtime = injectRuntime();
  assert.ok(runtime, 'runtime global is installed');
  assert.equal(runtime.getStats().attachedCount, 1);
  assert.deepEqual(pluginLayers(first), { attached: true, snowVisible: true, frostVisible: true });
  assert.ok(env.document.getElementById('ag-hf-runtime-style'), 'runtime stylesheet is mounted');

  const second = env.createComposer();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(runtime.getStats().attachedCount, 2, 'a composer mounted later is picked up');
  assert.equal(pluginLayers(second).attached, true);

  second.outer.remove();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(runtime.getStats().attachedCount, 1, 'an unmounted composer is released');

  runtime.destroy();
  assert.equal(env.liveListeners(), 0);
  assert.equal(env.activeObservers().length, 0);
  assert.deepEqual(env.pending(), IDLE);
  assert.equal(env.document.querySelectorAll('[data-ag-hf-role]').length, 0);
  assert.equal(env.document.getElementById('ag-hf-runtime-style'), null);
  assert.equal(globalThis.__AG_HOLIDAY_FROST_RUNTIME__, undefined);
});

test('re-injecting the bundle (hot reload) replaces the runtime without stacking layers, styles or listeners', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();

  injectRuntime();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  const listenersAfterFirstBoot = env.liveListeners();
  const observersAfterFirstBoot = env.activeObservers().length;

  for (let i = 0; i < 5; i++) {
    injectRuntime({ meta: { version: 'test', commit: null, hotReloadCount: i + 1 } });
    env.settle(DOM_SYNC_DEBOUNCE_MS);
  }

  assert.equal(composer.outer.querySelectorAll('[data-ag-hf-role="snow"]').length, 1);
  assert.equal(composer.card.querySelectorAll('[data-ag-hf-role="frost"]').length, 1);
  assert.equal(env.document.querySelectorAll('canvas').length, 2);
  assert.equal(env.document.querySelectorAll('style').length, 1);
  assert.equal(env.liveListeners(), listenersAfterFirstBoot);
  assert.equal(env.activeObservers().length, observersAfterFirstBoot);
  assert.equal(env.pending().intervals, 1, 'exactly one context poll interval survives');
  assert.equal(globalThis.__AG_HOLIDAY_FROST_RUNTIME__.getStats().hotReloadCount, 5);
});

test("nativeBehavior 'yield' steps aside for a visible native overlay at attach time; 'replace' takes over", (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  setNativeOverlay(env, composer, true);

  const runtime = injectRuntime();
  assert.equal(runtime.getConfig().nativeBehavior, 'yield', 'default config yields to the official effect');
  assert.deepEqual(pluginLayers(composer), { attached: true, snowVisible: false, frostVisible: false });
  assert.doesNotMatch(env.document.getElementById('ag-hf-runtime-style').textContent, /holiday-snow-overlay"\]\{display:none/);

  runtime.updateConfig({ nativeBehavior: 'replace' });
  assert.deepEqual(pluginLayers(composer), { attached: true, snowVisible: true, frostVisible: true });
  assert.match(
    env.document.getElementById('ag-hf-runtime-style').textContent,
    /\[data-testid="holiday-snow-overlay"\]\{display:none !important;\}/,
    'the native overlay is hidden while the plugin replaces it'
  );
});

test('boot config from the host wins over localStorage, and a config push is applied without echoing a save', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  globalThis.localStorage.setItem('ag_holiday_frost_config_v1', JSON.stringify({ snowEnabled: false }));

  const saves = [];
  const runtime = injectRuntime({ bootConfig: { snowEnabled: true, frostEnabled: false }, onSave: (json) => saves.push(json) });
  assert.deepEqual(pluginLayers(composer), { attached: true, snowVisible: true, frostVisible: false });

  runtime.updateConfig({ frostEnabled: true });
  assert.deepEqual(pluginLayers(composer), { attached: true, snowVisible: true, frostVisible: true });
  assert.equal(saves.length, 0, 'host-originated updates are not written back to the host');
  assert.equal(JSON.parse(globalThis.localStorage.getItem('ag_holiday_frost_config_v1')).frostEnabled, true);
});

test("yield mode takes over when the native overlay unmounts (Jan 2 rollover) and steps aside when it re-mounts", (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  setNativeOverlay(env, composer, true);

  const runtime = injectRuntime();
  assert.deepEqual(pluginLayers(composer), { attached: true, snowVisible: false, frostVisible: false });
  assert.deepEqual(env.pending(), { raf: 0, timeouts: 0, intervals: 1 }, 'a yielding controller is idle');

  // The host re-renders the same composer without its seasonal overlays: this is what happens on the first
  // render after Jan 2 00:00 local, when the native date gate closes while the window stays open.
  setNativeOverlay(env, composer, false);
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.deepEqual(
    pluginLayers(composer),
    { attached: true, snowVisible: true, frostVisible: true },
    'plugin takes over once the native overlay is gone'
  );
  assert.ok(env.pending().raf > 0, 'and starts animating');
  assert.equal(runtime.getConfig().nativeBehavior, 'yield', 'the saved preference itself is untouched');
  assert.equal(runtime.getConfig().enabled, true);

  // Native overlay mounts later (feature flag resolves late, user re-enables it, voice mode ends).
  setNativeOverlay(env, composer, true);
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.deepEqual(
    pluginLayers(composer),
    { attached: true, snowVisible: false, frostVisible: false },
    'plugin yields again instead of stacking a second layer on top of the native one'
  );
  assert.deepEqual(env.pending(), { raf: 0, timeouts: 0, intervals: 1 }, 'and goes back to idle');
});

test('bundle injected at document start (no <html>/<body> yet) boots once the DOM is ready', (t) => {
  const env = setupDom(t, { documentReady: false });
  assert.equal(env.document.body, null);
  assert.equal(env.document.documentElement, null);

  // Page.addScriptToEvaluateOnNewDocument runs the bundle before the parser has produced any element.
  const runtime = injectRuntime();
  assert.ok(runtime, 'the runtime global is installed even though there is no DOM yet');
  assert.equal(runtime.getStats().attachedCount, 0);

  env.finishDocumentLoad();
  assert.ok(env.document.getElementById('ag-hf-runtime-style'), 'stylesheet is mounted once <head> exists');
  assert.equal(env.activeObservers('mutation').length, 2, 'DOM + theme observers are installed after DOMContentLoaded');

  const composer = env.createComposer();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(runtime.getStats().attachedCount, 1, 'composers rendered after load are decorated');
  assert.deepEqual(pluginLayers(composer), { attached: true, snowVisible: true, frostVisible: true });

  runtime.destroy();
  assert.equal(env.liveListeners(), 0);
  assert.equal(env.activeObservers().length, 0);
});

test('a runtime destroyed before DOMContentLoaded never boots afterwards', (t) => {
  const env = setupDom(t, { documentReady: false });
  const runtime = injectRuntime();
  assert.ok(runtime);
  runtime.destroy();
  assert.equal(env.liveListeners(), 0, 'the pending DOMContentLoaded listener is removed');

  env.finishDocumentLoad();
  env.createComposer();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(env.document.querySelectorAll('[data-ag-hf-role]').length, 0);
  assert.equal(env.activeObservers().length, 0);
  assert.deepEqual(env.pending(), IDLE);
});
