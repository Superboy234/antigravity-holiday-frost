/** The other DOM tests lean on this harness, so the behaviours they rely on are pinned here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../test-support/fake-dom.mjs';

function setup(t, options) {
  const env = installFakeDom(options);
  t.after(() => env.uninstall());
  return env;
}

test('fake-dom: listeners are keyed by capture flag, so a mismatched removal shows up as a leak', (t) => {
  const env = setup(t);
  const handler = () => {};
  env.window.addEventListener('pointerdown', handler, true);
  env.window.addEventListener('pointerdown', handler, { capture: true, passive: true }); // duplicate
  assert.equal(env.liveListeners(), 1);
  env.window.removeEventListener('pointerdown', handler);
  assert.equal(env.liveListeners(), 1, 'removed without the capture flag: still registered');
  env.window.removeEventListener('pointerdown', handler, { capture: true });
  assert.equal(env.liveListeners(), 0);
});

test('fake-dom: capture runs before the target and bubbling after it; once and stopPropagation are honoured', (t) => {
  const env = setup(t);
  const { outer, card } = env.createComposer();
  const seen = [];
  env.window.addEventListener('click', () => seen.push('window capture'), true);
  outer.addEventListener('click', () => seen.push('outer bubble'));
  card.addEventListener('click', () => seen.push('card'), { once: true });
  card.click();
  assert.deepEqual(seen, ['window capture', 'card', 'outer bubble']);
  seen.length = 0;
  outer.addEventListener('click', (e) => e.stopPropagation(), true);
  card.click();
  assert.deepEqual(seen, ['window capture']);
  assert.equal(card.listenerCount(), 0, 'a once listener is gone after its first call');
});

test('fake-dom: bare timer and frame functions run on the virtual clock', () => {
  const real = { setTimeout: globalThis.setTimeout, raf: globalThis.requestAnimationFrame };
  const env = installFakeDom();
  const seen = [];
  try {
    setTimeout(() => seen.push('timeout'), 50);
    requestAnimationFrame(() => seen.push('frame'));
    assert.deepEqual(env.pending(), { raf: 1, timeouts: 1, intervals: 0 });
    env.runFrame();
    env.advance(50);
  } finally {
    env.uninstall();
  }
  assert.deepEqual(seen, ['frame', 'timeout']);
  assert.equal(globalThis.setTimeout, real.setTimeout, 'the real timers are back after uninstall');
  assert.equal(globalThis.requestAnimationFrame, real.raf);
});

test('fake-dom: a frame callback cancelled earlier in the same frame does not run', (t) => {
  const env = setup(t);
  const seen = [];
  let second = 0;
  requestAnimationFrame(() => {
    seen.push('first');
    cancelAnimationFrame(second);
  });
  second = requestAnimationFrame(() => seen.push('second'));
  assert.equal(env.runFrame(), 1);
  assert.deepEqual(seen, ['first']);
});

test('fake-dom: reflected properties and text changes produce mutation records', (t) => {
  const env = setup(t, { autoMutationRecords: true });
  const records = [];
  const observer = new MutationObserver((list) => records.push(...list));
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  document.body.className = 'dark';
  document.body.classList.add('wide');
  const p = document.createElement('p');
  document.body.appendChild(p);
  p.textContent = 'hello';
  p.appendChild(document.createElement('b'));
  env.flushMutations();
  assert.deepEqual(records.map((r) => r.type), ['attributes', 'attributes', 'childList', 'childList', 'childList']);
  assert.equal(p.textContent, 'hello', 'appending an element keeps the existing text');
});

test('fake-dom: ~= and |= attribute selectors', (t) => {
  const env = setup(t);
  const el = env.document.createElement('div');
  el.setAttribute('data-tags', 'snow frost');
  el.setAttribute('lang', 'zh-TW');
  assert.equal(el.matches('[data-tags~="frost"]'), true);
  assert.equal(el.matches('[data-tags~="fro"]'), false);
  assert.equal(el.matches('[lang|="zh"]'), true);
  assert.equal(el.matches('[lang|="z"]'), false);
});
