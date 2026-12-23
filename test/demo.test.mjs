/** Runs the inline script of demo/index.html against the real engine and the fake DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { installFakeDom } from '../test-support/fake-dom.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;
const html = fs.readFileSync(new URL('../demo/index.html', import.meta.url), 'utf8');

function openDemo(t) {
  const env = installFakeDom();
  let controller = null;
  t.after(() => {
    controller?.destroy();
    env.uninstall();
  });
  const byId = {};
  for (const [, tag, attrs] of html.matchAll(/<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/g)) {
    const id = /\sid="([^"]+)"/.exec(attrs)?.[1];
    if (!id) continue;
    const el = env.document.createElement(tag);
    el.id = id;
    byId[id] = el;
    env.document.body.appendChild(el);
  }
  byId.composerOuter.appendChild(byId.composerCard);
  byId.composerCard.appendChild(byId.composerInput);
  for (const el of [byId.composerOuter, byId.composerCard]) {
    el.clientWidth = 600;
    el.clientHeight = 110;
  }
  env.window.__AG_HOLIDAY_FROST_CORE__ = {
    ...CORE,
    attachHolidayFrost: (opts) => (controller = CORE.attachHolidayFrost(opts))
  };
  vm.runInThisContext(/<script>([\s\S]*?)<\/script>/.exec(html)[1], { filename: 'demo/index.html' });
  return { env, byId, controller };
}

test('demo: every theme button applies the corner style of its theme, as the plugin does', (t) => {
  const { byId, controller } = openDemo(t);
  const themes = Object.values(CORE.THEMES);
  assert.equal(byId.themeButtons.children.length, themes.length);
  for (let i = 0; i < themes.length; i++) {
    byId.themeButtons.children[i].click();
    assert.equal(controller.getConfig().theme, themes[i].id);
    assert.equal(controller.getConfig().cornerStyle, themes[i].cornerStyle || 'frost-ferns', themes[i].id);
  }
});

test('demo: Enter sends the text, but not while an input method is composing', (t) => {
  const { byId } = openDemo(t);
  const enter = (extra) => byId.composerInput.dispatchEvent({ type: 'keydown', key: 'Enter', shiftKey: false, ...extra });
  byId.composerInput.value = 'ㄋㄧˇ你好';
  enter({ isComposing: true });
  assert.equal(byId.composerInput.value, 'ㄋㄧˇ你好', 'confirming a candidate keeps the text');
  enter({ keyCode: 229 });
  assert.equal(byId.composerInput.value, 'ㄋㄧˇ你好', 'same for browsers that only report key code 229');
  enter();
  assert.equal(byId.composerInput.value, '');
});

test('demo: the tooltip of the snow ridge says what a right click does', (t) => {
  const { env, byId, controller } = openDemo(t);
  const ridge = env.document.querySelector('[data-ag-hf-role="ridge-hit"]');
  assert.doesNotMatch(ridge.title, /選單/, 'there is no menu in the demo');
  ridge.dispatchEvent({ type: 'contextmenu' });
  assert.equal(controller.getConfig().enabled, false);
  assert.equal(byId.chkEnabled.checked, false);
});
