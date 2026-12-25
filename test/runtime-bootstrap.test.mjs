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

  // Tear down while the DOM rescan and both theme refresh passes are waiting on their timers.
  const timeoutsBefore = env.pending().timeouts;
  env.createComposer();
  env.document.body.className = 'dark';
  env.flushMutations();
  assert.equal(env.pending().timeouts, timeoutsBefore + 3, 'all three timers are pending');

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

/** Composer footer as rendered by the host (2.43.0): the "Add Context" button comes before the usage ring. */
function addComposerFooter(env, composer, usageLabel = null) {
  const doc = env.document;
  const footer = doc.createElement('div');
  footer.className = 'agy-composer-footer';
  const addContext = doc.createElement('button');
  addContext.setAttribute('data-testid', 'add-context-button');
  addContext.setAttribute('aria-label', 'Add Context');
  footer.appendChild(addContext);
  let ring = null;
  if (usageLabel !== null) {
    ring = doc.createElement('button');
    ring.setAttribute('data-testid', 'context-usage-indicator');
    ring.setAttribute('aria-label', usageLabel);
    footer.appendChild(ring);
  }
  composer.card.appendChild(footer);
  return { footer, addContext, ring };
}

/** Height in px of the snow ridge the plugin last painted on this composer. */
function paintedRidgePeak(env, composer) {
  const canvas = composer.outer.querySelector('[data-ag-hf-role="snow"] canvas');
  const ctx = canvas.getContext('2d');
  let top = Infinity;
  const lineTo = ctx.lineTo;
  ctx.lineTo = (x, y) => {
    top = Math.min(top, y);
    return lineTo.call(ctx, x, y);
  };
  env.runFrames(600);
  ctx.lineTo = lineTo;
  return 96 - top;
}

const CONTEXT_POLL_MS = 4000;

test("context usage is read from the host's usage ring, in any locale, not from the first context-labelled control", (t) => {
  const env = setupDom(t);
  const english = env.createComposer();
  addComposerFooter(env, english, 'Context window 62% full');
  const chinese = env.createComposer();
  addComposerFooter(env, chinese, '脈絡窗口已使用 90%');
  const fresh = env.createComposer();
  addComposerFooter(env, fresh, null); // brand-new conversation: the host renders no ring yet

  const runtime = injectRuntime();
  assert.equal(runtime.getStats().attachedCount, 3);

  const base = paintedRidgePeak(env, fresh);
  const at62 = paintedRidgePeak(env, english);
  const at90 = paintedRidgePeak(env, chinese);
  assert.ok(at62 > base + 1, `62% usage is taller than the 35% base level (${at62.toFixed(2)} vs ${base.toFixed(2)})`);
  assert.ok(at90 > at62 + 1, `90% is taller still (${at90.toFixed(2)})`);
});

test('followContextUsage tracks the ring as it changes and falls back to the base level when it disappears', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  const { ring } = addComposerFooter(env, composer, 'Context window 20% full');
  const runtime = injectRuntime();
  assert.equal(runtime.getStats().detectedCtxPct, 20);

  ring.setAttribute('aria-label', 'Context window 80% full');
  env.advance(CONTEXT_POLL_MS);
  assert.equal(runtime.getStats().detectedCtxPct, 80);
  const at80 = paintedRidgePeak(env, composer);

  ring.remove(); // the user starts a new conversation
  env.advance(CONTEXT_POLL_MS);
  assert.equal(runtime.getStats().detectedCtxPct, null, 'the settings tab no longer reports a stale percentage');
  const base = paintedRidgePeak(env, composer);
  assert.ok(base < at80 - 1, `the ridge returns to the base level (${base.toFixed(2)} vs ${at80.toFixed(2)})`);
});

test('text in the composer or around it is never mistaken for the context usage', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  addComposerFooter(env, composer, null);

  // A chat message two levels up that happens to mention a percentage, and a draft that does the same.
  const message = env.document.createElement('p');
  message.textContent = 'Ctx 12% was the old reading';
  env.document.body.appendChild(message);
  composer.input.textContent = 'context: 97% of my budget is gone';

  const runtime = injectRuntime();
  env.advance(CONTEXT_POLL_MS);
  assert.equal(runtime.getStats().detectedCtxPct, null);
});

test('the snow ridge sits on the 5px frame ring of the stock theme, like the official one, and flush under a preset theme', (t) => {
  const env = setupDom(t);
  env.document.body.setAttribute('data-agy-theme', 'dark');
  const snowTop = (composer) => composer.outer.querySelector('[data-ag-hf-role="snow"] canvas').style.top;

  // Stock 2.43.0: the frame is two box-shadow rings on .surface-composer, the outer keeps 1px of padding.
  const framed = env.createComposer();
  framed.outer._computed = {
    paddingTop: '1px',
    boxShadow: 'rgb(24, 24, 27) 0px 0px 0px 4px, rgba(255, 255, 255, 0.08) 0px 0px 0px 5px'
  };
  // An inset ring or a plain drop shadow is not a frame.
  const frameless = env.createComposer();
  frameless.outer._computed = {
    paddingTop: '1px',
    boxShadow: 'rgba(0, 0, 0, 0.25) 0px 8px 24px 0px, rgb(63, 63, 70) 0px 0px 0px 4px inset'
  };
  // Older builds drew the frame with real padding.
  const padded = env.createComposer();
  padded.outer._computed = { paddingTop: '5px', boxShadow: 'none' };

  const runtime = injectRuntime();
  assert.equal(snowTop(framed), '-101px', 'native gap of 5px: canvas top is -(96 + 5)');
  assert.equal(snowTop(frameless), '-96px');
  assert.equal(snowTop(padded), '-101px');

  // A theme preset that removes the frame keeps the ridge flush, as before.
  runtime.destroy();
  env.document.documentElement.setAttribute('data-ag-preset', 'codex');
  injectRuntime();
  assert.equal(snowTop(framed), '-96px');
});

test('composer targeting: the collapsed floating pill is left alone and the card is never one of the overlay layers', (t) => {
  const env = setupDom(t);
  const doc = env.document;

  // 1. The collapsed pill shares .surface-composer but only holds a trigger button; the official effect
  //    never decorates it.
  const pill = env.createComposer({ width: 220, height: 42, contentEditable: false });
  pill.outer.className = 'agy-floating-composer-pill surface-composer';
  pill.outer.setAttribute('data-testid', 'aux-pane-floating-composer');
  pill.outer.setAttribute('data-mode', 'collapsed');

  // 2. A composer whose card has no .surface-composer-card class and is preceded by the native overlay.
  const bare = env.createComposer({ classes: false });
  bare.outer.className = 'surface-composer';
  const nativeSnow = doc.createElement('div');
  nativeSnow.setAttribute('data-testid', 'holiday-snow-overlay');
  nativeSnow.style.display = 'none';
  bare.outer.insertBefore(nativeSnow, bare.outer.firstChild);

  const runtime = injectRuntime({ bootConfig: { nativeBehavior: 'coexist' } });
  assert.equal(runtime.getStats().attachedCount, 1, 'only the real composer is decorated');
  assert.equal(pill.outer.querySelectorAll('[data-ag-hf-role]').length, 0, 'the pill gets no layers');
  assert.ok(bare.card.querySelector('[data-ag-hf-role="frost"]'), 'frost is mounted in the real card');

  // The plugin's snow wrapper is now the first child of the outer element. Further syncs must keep
  // resolving the same card instead of mistaking a layer for it and re-attaching in a loop.
  const canvasesBefore = env.counters.canvasesCreated;
  for (let i = 0; i < 3; i++) {
    doc.body.appendChild(doc.createElement('div'));
    env.settle(DOM_SYNC_DEBOUNCE_MS);
  }
  assert.equal(env.counters.canvasesCreated, canvasesBefore, 'no destroy/re-attach churn on later DOM syncs');
  assert.ok(bare.card.querySelector('[data-ag-hf-role="frost"]'));
  assert.equal(runtime.getStats().attachedCount, 1);
});

/** Right-click the snow ridge and press the first quick-menu item (toggles the master switch). */
function toggleFromQuickMenu(env, composer) {
  const ridgeHit = composer.outer.querySelector('[data-ag-hf-role="ridge-hit"]');
  ridgeHit.dispatchEvent({ type: 'contextmenu', clientX: 200, clientY: 300 });
  env.document.getElementById('ag-hf-quick-menu').querySelector('button').click();
}

/** Count assignments to the runtime stylesheet's text. */
function watchStylesheetWrites(env) {
  const styleEl = env.document.getElementById('ag-hf-runtime-style');
  let css = styleEl.textContent;
  const state = { writes: 0 };
  Object.defineProperty(styleEl, 'textContent', {
    configurable: true,
    get: () => css,
    set: (value) => {
      state.writes++;
      css = value;
    }
  });
  return state;
}

test('a burst of local changes is saved to the host at a bounded rate and the last value always arrives', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  const saves = [];
  const runtime = injectRuntime({ onSave: (json) => saves.push(JSON.parse(json)) });

  toggleFromQuickMenu(env, composer);
  assert.equal(saves.length, 1, 'a single change is saved immediately');
  assert.equal(saves[0].enabled, false);

  // What a slider or colour-picker drag does: many changes in quick succession.
  for (let i = 0; i < 9; i++) toggleFromQuickMenu(env, composer);
  assert.equal(saves.length, 1, 'the burst is not written through once per event');
  env.advance(250);
  assert.equal(saves.length, 2, 'one trailing save follows');
  assert.equal(saves.at(-1).enabled, runtime.getConfig().enabled, 'and it carries the final state');
  env.advance(2000);
  assert.equal(saves.length, 2, 'nothing else is sent afterwards');

  // A change still waiting for its slot is flushed when the runtime is torn down (hot reload).
  toggleFromQuickMenu(env, composer);
  toggleFromQuickMenu(env, composer);
  const expected = runtime.getConfig().enabled;
  assert.equal(saves.length, 3);
  runtime.destroy();
  assert.equal(saves.length, 4, 'destroy() flushes the pending save');
  assert.equal(saves.at(-1).enabled, expected);
  assert.deepEqual(env.pending(), IDLE);
});

test('the runtime stylesheet is only rewritten when its text actually changes', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  const runtime = injectRuntime();
  const sheet = watchStylesheetWrites(env);

  for (let i = 0; i < 10; i++) toggleFromQuickMenu(env, composer);
  runtime.updateConfig({ fallSpeed: 1.4 });
  runtime.updateConfig({ snowDensity: 1.3 });
  assert.equal(sheet.writes, 0, 'config changes that do not affect the CSS leave the ~21 KB stylesheet alone (was 12 rewrites)');

  runtime.updateConfig({ enabled: true, nativeBehavior: 'replace' });
  assert.equal(sheet.writes, 1, "'replace' adds the rule that hides the official overlay");
  runtime.updateConfig({ nativeBehavior: 'replace', fallSpeed: 0.8 });
  assert.equal(sheet.writes, 1);
});

test('closing the quick menu from one of its items leaves no listener behind', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  const runtime = injectRuntime();

  // The menu's own buttons are garbage once the menu is detached; only the window listener can leak.
  const before = env.window.listenerCount('pointerdown');
  for (let i = 0; i < 4; i++) toggleFromQuickMenu(env, composer);
  assert.equal(env.document.getElementById('ag-hf-quick-menu'), null, 'the menu is closed');
  assert.equal(env.window.listenerCount('pointerdown'), before, 'the outside-click listener is removed with the menu');

  toggleFromQuickMenu(env, composer);
  runtime.destroy();
  assert.equal(env.window.listenerCount(), 0);
});

test('a host push that arrives while a local change is waiting to be saved does not undo that change', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  const saves = [];
  const runtime = injectRuntime({ onSave: (json) => saves.push(JSON.parse(json)) });

  toggleFromQuickMenu(env, composer); // saved at once: enabled = false
  toggleFromQuickMenu(env, composer); // pending: enabled = true
  runtime.updateConfig({ ...saves[0], fallSpeed: 1.5 }); // the host re-broadcasts the older file content
  assert.equal(runtime.getConfig().enabled, true, 'the newer local value wins');
  assert.equal(runtime.getConfig().fallSpeed, 1.5, 'unrelated fields from the host are applied');

  env.advance(250);
  assert.equal(saves.at(-1).enabled, true);
  assert.equal(saves.at(-1).fallSpeed, 1.5);

  runtime.updateConfig({ enabled: false }); // nothing pending any more: the host is authoritative again
  assert.equal(runtime.getConfig().enabled, false);
});

test('a change that is waiting to be saved is sent before the page goes away', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  const saves = [];
  const runtime = injectRuntime({ onSave: (json) => saves.push(JSON.parse(json)) });

  toggleFromQuickMenu(env, composer); // saved at once: enabled = false
  toggleFromQuickMenu(env, composer); // pending: enabled = true
  assert.equal(saves.at(-1).enabled, false);
  env.window.dispatchEvent({ type: 'pagehide' });
  assert.equal(saves.at(-1).enabled, true);

  const sent = saves.length;
  env.window.dispatchEvent({ type: 'pagehide' });
  env.advance(1000);
  assert.equal(saves.length, sent, 'nothing is sent twice');
  runtime.destroy();
  assert.equal(env.window.listenerCount(), 0);
});

test('the ridge follows the frame when the theme changes under an attached composer, once its transition has ended', (t) => {
  const env = setupDom(t);
  const root = env.document.documentElement;
  env.document.body.setAttribute('data-agy-theme', 'dark');
  const composer = env.createComposer();
  const ring = (px) => ({ paddingTop: '1px', boxShadow: `rgb(24, 24, 27) 0px 0px 0px ${px}px` });
  const snowTop = () => composer.outer.querySelector('[data-ag-hf-role="snow"] canvas').style.top;
  composer.outer._computed = ring(4);
  injectRuntime();
  env.settle(1000);
  assert.equal(snowTop(), '-101px');

  root.setAttribute('data-ag-preset', 'codex');
  env.settle(1000);
  assert.equal(snowTop(), '-96px', 'flush under the preset');

  // Back to the stock theme: the host fades the ring in over 200 ms.
  root.removeAttribute('data-ag-preset');
  composer.outer._computed = ring(1);
  env.settle(150);
  composer.outer._computed = ring(4);
  env.settle(1000);
  assert.equal(snowTop(), '-101px', 'measured again after the transition');
});

test('a hot reload keeps a change that was still waiting to be saved', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  let file = null;
  const onSave = (json) => {
    file = JSON.parse(json);
  };
  injectRuntime({ onSave });
  toggleFromQuickMenu(env, composer); // saved: off
  toggleFromQuickMenu(env, composer); // waiting: on
  const bakedIntoBundle = { ...file }; // the bridge read the file before the old runtime flushed

  const reloaded = injectRuntime({ bootConfig: bakedIntoBundle, onSave });
  assert.equal(file.enabled, true, 'the old runtime flushed the change to the host');
  assert.equal(reloaded.getConfig().enabled, true, 'and the new one starts from it');
});

test('a composer without a usage ring does not hide the percentage read from another one', (t) => {
  const env = setupDom(t);
  addComposerFooter(env, env.createComposer(), 'Context window 62% full');
  addComposerFooter(env, env.createComposer(), null);
  const runtime = injectRuntime();
  assert.equal(runtime.getStats().detectedCtxPct, 62);
  env.advance(CONTEXT_POLL_MS);
  assert.equal(runtime.getStats().detectedCtxPct, 62);
});

test('Santa Hat yields independently from native frost/snow and takes over when the official hat is dismissed', (t) => {
  const env = setupDom(t);
  const composer = env.createComposer();
  setNativeOverlay(env, composer, true);
  const nativeHat = env.document.createElement('button');
  nativeHat.setAttribute('data-testid', 'holiday-hat-button');
  composer.outer.parentNode.insertBefore(nativeHat, composer.outer);

  const hatWrap = () => composer.outer.querySelector('[data-ag-hf-role="hat"]');
  const runtime = injectRuntime();
  assert.ok(hatWrap(), 'plugin hat node is mounted');
  assert.equal(hatWrap().style.display, 'none', 'yields while the official hat button is visible');
  assert.deepEqual(pluginLayers(composer), { attached: true, snowVisible: false, frostVisible: false });

  // User clicks "Got it" on the official hat: the official hat disappears while official frost stays visible.
  nativeHat.remove();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(hatWrap().style.display, '', 'plugin Santa Hat takes over immediately after official hat is dismissed');
  assert.deepEqual(
    pluginLayers(composer),
    { attached: true, snowVisible: false, frostVisible: false },
    'frost and snow still yield to the remaining official overlays'
  );
  assert.deepEqual(env.pending(), { raf: 0, timeouts: 0, intervals: 1 }, 'static hat requires zero animation frames');

  // Re-enabling replace hides both native frost/snow and native hat cleanly.
  runtime.updateConfig({ nativeBehavior: 'replace' });
  assert.match(
    env.document.getElementById('ag-hf-runtime-style').textContent,
    /\[data-testid="holiday-hat-button"\]/
  );
});
