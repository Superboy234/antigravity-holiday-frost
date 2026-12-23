import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../test-support/fake-dom.mjs';
import {
  USERSCRIPT_HEADER,
  STORAGE_KEY,
  SYNC_SETTLE_MS,
  runUserscript,
  floatingButtons,
  layerState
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
