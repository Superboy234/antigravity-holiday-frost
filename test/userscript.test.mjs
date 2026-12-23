import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../test-support/fake-dom.mjs';
import {
  USERSCRIPT_HEADER,
  STORAGE_KEY,
  SYNC_SETTLE_MS,
  runUserscript,
  floatingButtons,
  layerState,
  countRescans,
  spyOnAttach,
  remountEditor,
  setNativeOverlay,
  createSiteComposer,
  createCollapsedPill
} from '../test-support/userscript-harness.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;
const THEME_IDS = Object.keys(CORE.THEMES);
const VISIBLE = { snowLayers: 1, frostLayers: 1, snowVisible: true, frostVisible: true };
const HIDDEN = { snowLayers: 1, frostLayers: 1, snowVisible: false, frostVisible: false };
const NONE = { snowLayers: 0, frostLayers: 0, snowVisible: false, frostVisible: false };

function setup(t, { stored = null } = {}) {
  const env = installFakeDom({ autoMutationRecords: true });
  t.after(() => env.uninstall());
  if (stored) globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  return env;
}

const storedConfig = () => JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY));

test('userscript header opts out of iframes and keeps its match list and engine @require', () => {
  const lines = USERSCRIPT_HEADER.split(/\r?\n/).map((line) => line.trimEnd());
  const values = (key) =>
    lines.filter((line) => line.startsWith(`// @${key}`)).map((line) => line.slice(`// @${key}`.length).trim());

  assert.ok(lines.includes('// @noframes'), 'a `// @noframes` line keeps the script out of iframes');
  assert.deepEqual(values('match'), [
    'https://chatgpt.com/*',
    'https://claude.ai/*',
    'https://gemini.google.com/*',
    'http://127.0.0.1:*/*',
    'http://localhost:*/*'
  ]);
  assert.deepEqual(values('require'), [
    'https://raw.githubusercontent.com/Superboy234/antigravity-holiday-frost/main/src/engine-core.js'
  ]);
  assert.deepEqual(values('grant'), ['none']);

  // Every `// @key value` line keeps its value in the block's shared column (no stray whitespace edits).
  for (const line of lines) {
    const keyAndPadding = /^(\/\/ @\S+\s+)\S/.exec(line);
    if (keyAndPadding) assert.equal(keyAndPadding[1].length, 17, `metadata value is misaligned in: ${line}`);
  }
});

test('userscript adds no floating button to a page without a chat composer', (t) => {
  const env = setup(t);
  const app = env.document.createElement('main');
  env.document.body.appendChild(app);

  runUserscript(env);
  assert.equal(floatingButtons(env).length, 0, 'no button on an unrelated page');

  // The page keeps rendering unrelated elements: still nothing to decorate, still no button.
  for (let i = 0; i < 3; i++) {
    app.appendChild(env.document.createElement('section'));
    env.settle(SYNC_SETTLE_MS);
  }
  assert.equal(floatingButtons(env).length, 0);
  assert.equal(env.document.querySelectorAll('[data-ag-hf-role]').length, 0);
});

test('the floating button mounts with the first decorated composer and leaves with the last one', (t) => {
  const env = setup(t);
  runUserscript(env);
  assert.equal(floatingButtons(env).length, 0);

  const first = env.createComposer();
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(first), VISIBLE);
  assert.equal(floatingButtons(env).length, 1, 'button appears once a composer is decorated');

  const second = env.createComposer();
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(second), VISIBLE);
  assert.equal(floatingButtons(env).length, 1, 'one button however many composers there are');

  first.outer.remove();
  env.settle(SYNC_SETTLE_MS);
  assert.equal(floatingButtons(env).length, 1, 'button stays while a composer is left');

  second.outer.remove();
  env.settle(SYNC_SETTLE_MS);
  assert.equal(floatingButtons(env).length, 0, 'button leaves with the last composer');

  const third = env.createComposer();
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(third), VISIBLE);
  assert.equal(floatingButtons(env).length, 1, 'and comes back with the next one');
});

test('the floating button is put back if the page drops it while a composer is still decorated', (t) => {
  const env = setup(t);
  env.createComposer();
  runUserscript(env);
  const [fab] = floatingButtons(env);
  assert.ok(fab);

  fab.remove(); // e.g. the app re-renders <body> children
  env.settle(SYNC_SETTLE_MS);
  assert.equal(floatingButtons(env).length, 1);
});

test('a disabled effect keeps its controller and the button, so Shift+click re-enables it', (t) => {
  const env = setup(t, { stored: { enabled: false } });
  const composer = env.createComposer();

  runUserscript(env);
  assert.deepEqual(layerState(composer), HIDDEN, 'stored enabled:false is honoured');
  const [fab] = floatingButtons(env);
  assert.ok(fab, 'the button is the only way back, so it is shown while a composer is attached');

  fab.dispatchEvent({ type: 'click', shiftKey: true });
  assert.deepEqual(layerState(composer), VISIBLE);
  assert.equal(storedConfig().enabled, true);

  composer.outer.querySelector('[data-ag-hf-role="dismiss"]').click();
  assert.deepEqual(layerState(composer), HIDDEN);
  assert.equal(storedConfig().enabled, false);
  assert.deepEqual(floatingButtons(env), [fab], 'dismissing keeps the same button');

  fab.dispatchEvent({ type: 'click', shiftKey: false });
  assert.deepEqual(layerState(composer), VISIBLE, 'a plain click cycles the theme and re-enables');
  assert.equal(storedConfig().theme, THEME_IDS[1]);
  assert.equal(storedConfig().enabled, true);

  composer.outer.remove();
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(composer), NONE);
  assert.equal(floatingButtons(env).length, 0);
});

test('streamed text never triggers a rescan; element mutations are coalesced into one debounced rescan', (t) => {
  const env = setup(t);
  const transcript = env.document.createElement('div');
  const message = env.document.createElement('p');
  transcript.appendChild(message);
  env.document.body.appendChild(transcript);

  runUserscript(env);
  const rescans = countRescans(env);

  // An answer streams in token by token: 100 separate mutation batches that only add text nodes.
  for (let i = 0; i < 100; i++) {
    message.appendChild(env.document.createTextNode(`token ${i} `));
    env.flushMutations();
  }
  env.settle(1000);
  assert.equal(rescans.passes, 0, 'text-only mutation batches must not rescan the document');

  // One batch that adds an element: nothing synchronously, exactly one rescan once the debounce elapses.
  transcript.appendChild(env.document.createElement('p'));
  env.flushMutations();
  assert.equal(rescans.passes, 0, 'the rescan is deferred, not run inside the observer callback');
  env.settle(SYNC_SETTLE_MS);
  assert.equal(rescans.passes, 1, 'one element mutation batch leads to exactly one rescan');

  // 100 element batches (adds and removes) inside one debounce window still cost a single rescan.
  for (let i = 0; i < 100; i++) {
    const node = env.document.createElement('p');
    transcript.appendChild(node);
    env.flushMutations();
    if (i % 2) {
      node.remove();
      env.flushMutations();
    }
    env.advance(2);
  }
  assert.equal(rescans.passes, 1, 'no rescan while the burst is still inside the debounce window');
  env.settle(SYNC_SETTLE_MS);
  assert.equal(rescans.passes, 2, 'the whole burst is coalesced into one rescan');

  env.settle(5000);
  assert.equal(rescans.passes, 2, 'a quiet page is never rescanned');
  assert.deepEqual(env.pending(), { raf: 0, timeouts: 0, intervals: 0 }, 'and no timer is left pending');
});

test('a removal-only mutation still triggers the debounced rescan that releases the composer', (t) => {
  const env = setup(t);
  const composer = env.createComposer();
  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(composer), VISIBLE);
  const rescans = countRescans(env);

  composer.outer.remove();
  env.flushMutations();
  assert.equal(rescans.passes, 0);
  env.settle(SYNC_SETTLE_MS);
  assert.equal(rescans.passes, 1);
  assert.deepEqual(layerState(composer), NONE, 'the controller of the removed composer is destroyed');
});

test('a re-mounted editor inside a persisting card gets a fresh controller bound to the new node', (t) => {
  const env = setup(t);
  const composer = env.createComposer();
  const spy = spyOnAttach();
  runUserscript(env, { core: spy.core });
  env.settle(SYNC_SETTLE_MS);

  const oldInput = composer.input;
  assert.equal(spy.calls.length, 1);
  assert.equal(spy.calls[0].options.inputEl, oldInput);
  assert.ok(oldInput.listenerCount('input') > 0, 'typing melt is wired to the editor');

  // The user picks another theme, then the page re-creates its editor (conversation switch, hydration);
  // the card element itself stays.
  floatingButtons(env)[0].dispatchEvent({ type: 'click', shiftKey: false });
  const newInput = remountEditor(env, composer);
  env.settle(SYNC_SETTLE_MS);

  assert.equal(spy.calls.length, 2, 'the composer is attached again');
  assert.equal(spy.calls[0].destroyed, 1, 'the controller bound to the detached editor is destroyed');
  assert.equal(spy.calls[1].options.inputEl, newInput, 'the new controller follows the new editor');
  assert.equal(spy.calls[1].options.config.theme, THEME_IDS[1], 'and starts from the current settings');
  assert.equal(oldInput.listenerCount(), 0, 'the detached editor is released');
  assert.ok(newInput.listenerCount('input') > 0 && newInput.listenerCount('keyup') > 0);
  assert.deepEqual(layerState(composer), VISIBLE, 'layers are replaced, not duplicated');
  assert.equal(floatingButtons(env).length, 1);

  // An unchanged composer is left alone by later rescans.
  for (let i = 0; i < 3; i++) {
    env.document.body.appendChild(env.document.createElement('div'));
    env.settle(SYNC_SETTLE_MS);
  }
  assert.equal(spy.calls.length, 2);
  assert.equal(spy.calls[1].destroyed, 0);
});

test('a card that moves into another container takes its snow layer along', (t) => {
  const env = setup(t);
  const composer = env.createComposer();
  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(composer), VISIBLE);

  const shell = env.document.createElement('div');
  shell.className = 'surface-composer';
  env.document.body.appendChild(shell);
  shell.appendChild(composer.card);
  env.settle(SYNC_SETTLE_MS);

  assert.equal(composer.outer.querySelectorAll('[data-ag-hf-role="snow"]').length, 0, 'nothing is left in the old container');
  assert.deepEqual(layerState({ outer: shell, card: composer.card }), VISIBLE);
});

test("nativeBehavior 'yield' leaves a composer to the native effect and takes over once that is gone", (t) => {
  const env = setup(t);
  assert.equal(CORE.DEFAULT_CONFIG.nativeBehavior, 'yield', 'yield is the default');
  const composer = env.createComposer();
  setNativeOverlay(env, composer, true);

  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(composer), NONE, 'must not stack a second frost/snow layer on the native one');
  assert.equal(composer.outer.style.position, '', 'a yielded composer is not restyled either');
  assert.equal(composer.card.style.zIndex, '');
  assert.equal(floatingButtons(env).length, 0, 'no button while there is nothing for it to control');

  // The native effect ends (after its official window, or switched off): its overlays unmount.
  setNativeOverlay(env, composer, false);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(composer), VISIBLE, 'the userscript takes over at the next rescan');
  assert.equal(floatingButtons(env).length, 1);

  // ... and if it comes back, the userscript steps aside again.
  setNativeOverlay(env, composer, true);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(composer), NONE);
  assert.equal(composer.outer.style.position, '');
  assert.equal(floatingButtons(env).length, 0);
});

test('a theme picked with the button brings its own corner style', (t) => {
  const env = setup(t);
  env.createComposer();
  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);
  const [fab] = floatingButtons(env);
  const { THEMES } = globalThis.__AG_HOLIDAY_FROST_CORE__;
  for (let i = 1; i <= THEME_IDS.length; i++) {
    const id = THEME_IDS[i % THEME_IDS.length];
    fab.dispatchEvent({ type: 'click', shiftKey: false });
    assert.deepEqual([storedConfig().theme, storedConfig().cornerStyle], [id, THEMES[id].cornerStyle || 'frost-ferns']);
  }
});

test('button actions on other composers never un-yield a composer that shows the native effect', (t) => {
  const env = setup(t);
  const native = env.createComposer();
  setNativeOverlay(env, native, true);
  const plain = env.createComposer();

  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(native), NONE);
  assert.deepEqual(layerState(plain), VISIBLE, 'a composer the native effect does not decorate is still decorated');
  const [fab] = floatingButtons(env);
  assert.ok(fab);

  fab.dispatchEvent({ type: 'click', shiftKey: false }); // next theme
  fab.dispatchEvent({ type: 'click', shiftKey: true }); // off
  fab.dispatchEvent({ type: 'click', shiftKey: true }); // on
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(native), NONE);
  assert.deepEqual(layerState(plain), VISIBLE);
  assert.equal(storedConfig().theme, THEME_IDS[1]);
  assert.equal(storedConfig().enabled, true);
  assert.equal(storedConfig().nativeBehavior, 'yield');
});

test("only a visible native overlay is yielded to, and only when nativeBehavior is 'yield'", async (t) => {
  for (const nativeBehavior of ['replace', 'coexist']) {
    await t.test(`stored nativeBehavior '${nativeBehavior}' decorates next to the native overlay`, (st) => {
      const env = setup(st, { stored: { nativeBehavior } });
      const composer = env.createComposer();
      setNativeOverlay(env, composer, true);
      runUserscript(env);
      env.settle(SYNC_SETTLE_MS);
      assert.deepEqual(layerState(composer), VISIBLE);
    });
  }

  for (const [prop, value] of [['display', 'none'], ['visibility', 'hidden']]) {
    await t.test(`native overlay nodes hidden with ${prop}:${value} are not yielded to`, (st) => {
      const env = setup(st);
      const composer = env.createComposer();
      for (const node of setNativeOverlay(env, composer, true)) node.style[prop] = value;
      runUserscript(env);
      env.settle(SYNC_SETTLE_MS);
      assert.deepEqual(layerState(composer), VISIBLE);
    });
  }
});

test('running the userscript again replaces the previous instance instead of stacking on it', (t) => {
  const env = setup(t);
  const composer = env.createComposer();
  const settle = () => {
    env.settle(SYNC_SETTLE_MS);
    env.settle(SYNC_SETTLE_MS);
  };

  runUserscript(env);
  settle();
  const baseline = {
    listeners: env.liveListeners(),
    observers: env.activeObservers().length,
    canvases: env.document.querySelectorAll('canvas').length
  };

  // Installed twice, re-injected by the manager, or pasted into the console again.
  for (let i = 0; i < 3; i++) {
    runUserscript(env);
    settle();
  }

  assert.equal(floatingButtons(env).length, 1, 'still one floating button');
  assert.deepEqual(layerState(composer), VISIBLE, 'still one frost and one snow layer');
  assert.equal(env.document.querySelectorAll('canvas').length, baseline.canvases);
  assert.equal(env.liveListeners(), baseline.listeners, 'listeners do not pile up');
  assert.equal(env.activeObservers().length, baseline.observers, 'observers do not pile up');

  // Only the newest instance reacts to the button.
  floatingButtons(env)[0].dispatchEvent({ type: 'click', shiftKey: false });
  assert.equal(storedConfig().theme, THEME_IDS[1], 'one click advances the theme by exactly one');
});

test('destroying the userscript instance releases every node, listener, observer and timer', (t) => {
  const env = setup(t);
  const composer = env.createComposer();
  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);

  const instance = env.window.__AG_HOLIDAY_FROST_USERSCRIPT__;
  assert.equal(typeof instance?.destroy, 'function', 'the running instance is reachable for a later copy');

  env.document.body.appendChild(env.document.createElement('div')); // arms the rescan timer
  env.flushMutations();
  instance.destroy();

  assert.equal(floatingButtons(env).length, 0);
  assert.deepEqual(layerState(composer), NONE);
  assert.equal(composer.outer.style.position, '', 'inline styles are restored');
  assert.equal(env.liveListeners(), 0);
  assert.equal(env.activeObservers().length, 0);
  assert.deepEqual(env.pending(), { raf: 0, timeouts: 0, intervals: 0 });
  assert.equal(env.window.__AG_HOLIDAY_FROST_USERSCRIPT__, undefined);

  // A destroyed instance stays inert, and destroying twice is harmless.
  const later = env.createComposer();
  env.settle(SYNC_SETTLE_MS);
  instance.destroy();
  assert.deepEqual(layerState(later), NONE);
  assert.equal(floatingButtons(env).length, 0);
});

test('ChatGPT-, Claude- and Gemini-shaped composers are decorated once and follow an editor re-mount', async (t) => {
  for (const site of ['chatgpt', 'claude', 'gemini']) {
    await t.test(site, (st) => {
      const env = setup(st);
      const composer = createSiteComposer(env, site);

      runUserscript(env);
      env.settle(SYNC_SETTLE_MS);
      assert.deepEqual(layerState(composer), VISIBLE);
      assert.equal(floatingButtons(env).length, 1);
      assert.ok(composer.input.listenerCount('input') > 0, 'typing melt is wired to the editor');

      const newInput = remountEditor(env, composer);
      env.settle(SYNC_SETTLE_MS);
      assert.equal(composer.input.listenerCount(), 0, 'the detached editor is released');
      assert.ok(newInput.listenerCount('input') > 0, 'typing melt follows the new editor');
      assert.deepEqual(layerState(composer), VISIBLE);

      composer.root.remove();
      env.settle(SYNC_SETTLE_MS);
      assert.equal(env.document.querySelectorAll('[data-ag-hf-role]').length, 0);
      assert.equal(floatingButtons(env).length, 0);
    });
  }
});

test("Antigravity's collapsed floating composer pill is not decorated", (t) => {
  const env = setup(t);
  const main = env.createComposer();
  const pill = createCollapsedPill(env);

  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(main), VISIBLE);
  assert.deepEqual(layerState(pill), NONE, 'the pill is a button that opens the composer, not a chat input');

  // Only the collapsed form is skipped: a floating composer that shows its editor is a chat input.
  const floating = env.createComposer();
  floating.outer.setAttribute('data-testid', 'aux-pane-floating-composer');
  floating.outer.setAttribute('data-mode', 'expanded');
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(floating), VISIBLE);
  floating.outer.remove();

  // Inside the official window the main composer shows the native effect: nothing is left to decorate.
  setNativeOverlay(env, main, true);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(main), NONE);
  assert.deepEqual(layerState(pill), NONE);
  assert.equal(floatingButtons(env).length, 0, 'and with nothing decorated there is no button either');
});

test('a container that matches a composer selector but holds no editor is not decorated', (t) => {
  const env = setup(t);
  // Claude's candidate is a bare `fieldset`, which any form on any matched page may use.
  const unrelated = env.document.createElement('fieldset');
  env.document.body.appendChild(unrelated);
  const strayEditor = env.document.createElement('div');
  strayEditor.className = 'ProseMirror';
  strayEditor.setAttribute('contenteditable', 'true');
  env.document.body.appendChild(strayEditor);

  runUserscript(env);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState({ outer: unrelated, card: unrelated }), NONE, 'an editor elsewhere on the page does not count');
  assert.equal(floatingButtons(env).length, 0);

  const composer = createSiteComposer(env, 'claude');
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState(composer), VISIBLE);
  assert.deepEqual(layerState({ outer: unrelated, card: unrelated }), NONE, 'nor does the editor of a real composer');

  // A container whose editor is mounted later is picked up by the rescan that mount triggers.
  unrelated.appendChild(strayEditor);
  env.settle(SYNC_SETTLE_MS);
  assert.deepEqual(layerState({ outer: unrelated, card: unrelated }), VISIBLE);
});

test("Claude's chat-input-ssr node inside the fieldset does not get a second controller", async (t) => {
  for (const holdsEditor of [true, false]) {
    await t.test(holdsEditor ? 'node wraps the editor' : 'node sits next to the editor', (st) => {
      const env = setup(st);
      const composer = createSiteComposer(env, 'claude');
      const ssr = env.document.createElement('div');
      ssr.setAttribute('data-testid', 'chat-input-ssr');
      composer.card.appendChild(ssr);
      if (holdsEditor) ssr.appendChild(composer.input);

      const spy = spyOnAttach();
      runUserscript(env, { core: spy.core });
      env.settle(SYNC_SETTLE_MS);
      assert.equal(spy.calls.length, 1, 'one composer, one controller');
      assert.equal(spy.calls[0].options.cardEl, composer.card);
      assert.equal(spy.calls[0].options.inputEl, composer.input);
      assert.deepEqual(layerState(composer), VISIBLE, 'one frost and one snow layer');
    });
  }
});
