import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../test-support/fake-dom.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;
const IDLE = { raf: 0, timeouts: 0, intervals: 0 };
const BOTH_LOOPS = 2; // one pending animation frame for the frost loop, one for the snow loop

function setup(t, { dom = {}, config = {}, attach = {} } = {}) {
  const env = installFakeDom(dom);
  t.after(() => env.uninstall());
  const composer = env.createComposer();
  const ctrl = CORE.attachHolidayFrost({
    outerEl: composer.outer,
    cardEl: composer.card,
    inputEl: composer.input,
    config,
    ...attach
  });
  const frostCanvas = composer.card.querySelector('[data-ag-hf-role="frost"] canvas');
  const snowCanvas = composer.outer.querySelector('[data-ag-hf-role="snow"] canvas');
  return { env, composer, ctrl, frostCanvas, snowCanvas };
}

test('attach renders both layers and destroy releases every listener, observer, timer, frame and node', (t) => {
  const { env, composer, ctrl, frostCanvas, snowCanvas } = setup(t);

  assert.ok(frostCanvas && snowCanvas, 'frost and snow canvases are mounted');
  assert.equal(frostCanvas.width, 600);
  assert.equal(frostCanvas.height, 110);
  assert.equal(snowCanvas.width, 632, 'snow canvas overhangs the composer by 16px on both sides');
  assert.equal(composer.outer.style.position, 'relative', 'static composers are made positioned');
  assert.equal(composer.card.style.position, 'relative');
  assert.equal(composer.card.style.zIndex, '1');
  assert.ok(env.liveListeners() > 0);
  assert.equal(env.activeObservers().length, 3, 'input MutationObserver + ResizeObserver + IntersectionObserver');

  env.runFrames(30);
  assert.ok(frostCanvas.getContext('2d').counts.fillRect > 500, 'frost specks were drawn');
  assert.ok(snowCanvas.getContext('2d').counts.arc > 0, 'falling flakes were drawn');

  // Leave a hover hit test waiting for its frame, so that destroy has to cancel that one too.
  const rafBeforeHover = env.pending().raf;
  env.window.dispatchEvent({ type: 'pointermove', clientX: 300, clientY: 380, buttons: 0 });
  assert.equal(env.pending().raf, rafBeforeHover + 1, 'the hover hit test is pending');

  ctrl.destroy();
  assert.equal(env.liveListeners(), 0, 'every addEventListener has a matching removeEventListener');
  assert.equal(env.activeObservers().length, 0);
  assert.deepEqual(env.pending(), IDLE);
  assert.equal(env.document.querySelectorAll('canvas').length, 0);
  assert.equal(env.document.querySelectorAll('[data-ag-hf-role]').length, 0);
  assert.equal(composer.outer.style.position, '', 'inline position is restored');
  assert.equal(composer.card.style.position, '', 'the card position is restored');
  assert.equal(composer.card.style.zIndex, '', 'inline z-index is restored');

  const requested = env.counters.rafRequested;
  ctrl.destroy();
  ctrl.updateConfig({ snowDensity: 1.5 });
  env.runFrames(10);
  assert.equal(env.counters.rafRequested, requested, 'a destroyed controller never schedules work again');
});

test('window blur parks both loops and focus resumes them', (t) => {
  // A moving gradient keeps the frost loop alive after the grow-in, so both loops have work to resume.
  const { env } = setup(t, { config: { customColorEnabled: true, colorMode: 'gradient', gradientShiftSpeed: 1 } });
  env.runFrames(30);
  assert.ok(env.pending().raf + env.pending().timeouts > 0, 'loops run while the window is focused');

  env.setFocused(false);
  assert.deepEqual(env.pending(), IDLE, 'nothing stays scheduled after blur');
  const rafBefore = env.counters.rafRequested;
  const timeoutsBefore = env.counters.timeoutsRequested;
  env.runFrames(180);
  assert.equal(env.counters.rafRequested, rafBefore, 'no animation frames while unfocused');
  assert.equal(env.counters.timeoutsRequested, timeoutsBefore, 'no timers while unfocused');

  env.setFocused(true);
  assert.equal(env.pending().raf, BOTH_LOOPS, 'both loops restart on focus');
});

test('a hidden document parks both loops and becoming visible restarts them', (t) => {
  const { env } = setup(t);
  env.runFrames(30);

  env.setHidden(true);
  assert.deepEqual(env.pending(), IDLE);
  const rafBefore = env.counters.rafRequested;
  env.advance(5000);
  assert.equal(env.counters.rafRequested, rafBefore);
  assert.deepEqual(env.pending(), IDLE);

  env.setHidden(false);
  assert.equal(env.pending().raf, BOTH_LOOPS);
});

test('scrolling the composer out of view parks both loops', (t) => {
  const { env } = setup(t);
  env.runFrames(30);
  const [intersection] = env.activeObservers('intersection');

  intersection.trigger([{ isIntersecting: false }]);
  assert.deepEqual(env.pending(), IDLE);

  intersection.trigger([{ isIntersecting: true }]);
  assert.equal(env.pending().raf, BOTH_LOOPS);
});

test('prefers-reduced-motion renders statically without requesting a single frame or timer', (t) => {
  const { env, frostCanvas, snowCanvas } = setup(t, { dom: { reducedMotion: true } });

  assert.ok(frostCanvas.getContext('2d').counts.fillRect > 500, 'frost is drawn fully grown');
  assert.ok(snowCanvas.getContext('2d').counts.fill > 0, 'the snow ridge is drawn');
  assert.equal(env.counters.rafRequested, 0);
  assert.equal(env.counters.timeoutsRequested, 0);
  assert.deepEqual(env.pending(), IDLE);
});

test('a disabled effect hides its layers and stays completely idle', (t) => {
  const { env, composer, ctrl } = setup(t, { config: { enabled: false } });
  const frostWrap = composer.card.querySelector('[data-ag-hf-role="frost"]');
  const snowWrap = composer.outer.querySelector('[data-ag-hf-role="snow"]');

  assert.equal(frostWrap.style.display, 'none');
  assert.equal(snowWrap.style.display, 'none');
  assert.equal(env.counters.rafRequested, 0);
  assert.deepEqual(env.pending(), IDLE);

  ctrl.updateConfig({ enabled: true });
  assert.equal(frostWrap.style.display, '');
  assert.equal(snowWrap.style.display, '');
  assert.equal(env.pending().raf, BOTH_LOOPS, 'enabling starts both loops');

  ctrl.updateConfig({ enabled: false });
  assert.deepEqual(env.pending(), IDLE, 'disabling stops them again');
});

test('Santa Hat card toggles cleanly via hatCardEnabled, celebrates & auto-collapses, and leaves zero listeners on destroy', (t) => {
  let hidHat = false;
  const { env, composer, ctrl } = setup(t, {
    config: { hatEnabled: true, hatCardEnabled: true, hatPartyBurst: false },
    attach: { onHideHat: () => { hidHat = true; } }
  });
  const hatBtn = composer.outer.querySelector('[data-ag-hf-role="hat-button"]');
  const cardWrap = composer.outer.querySelector('[data-ag-hf-role="hat-card-wrapper"]');
  const celebrateBtn = composer.outer.querySelector('[data-ag-hf-role="hat-card-celebrate"]');
  const hideBtn = composer.outer.querySelector('[data-ag-hf-role="hat-card-hide"]');
  const titleEl = composer.outer.querySelector('[data-ag-hf-role="hat-card-title"]');

  assert.equal(cardWrap.getAttribute('data-open'), 'false');

  // Click hat opens card and binds Escape handler
  hatBtn.click();
  assert.equal(cardWrap.getAttribute('data-open'), 'true');
  assert.equal(hatBtn.getAttribute('aria-expanded'), 'true');

  // Escape closes the card cleanly
  env.window.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(cardWrap.getAttribute('data-open'), 'false');

  // Re-open and click celebrate -> switches text then auto-closes after 1600ms
  hatBtn.click();
  celebrateBtn.click();
  assert.match(titleEl.textContent, /節日快樂/);
  env.advance(2200);
  assert.equal(cardWrap.getAttribute('data-open'), 'false');
  assert.match(titleEl.textContent, /驚喜彩蛋/);

  // Turning hatCardEnabled off prevents card from opening on click
  ctrl.updateConfig({ hatCardEnabled: false });
  assert.equal(cardWrap.style.display, 'none');
  hatBtn.click();
  assert.equal(cardWrap.getAttribute('data-open'), 'false');

  // Re-enabling and clicking hide hat fires onHideHat
  ctrl.updateConfig({ hatCardEnabled: true });
  hatBtn.click();
  hideBtn.click();
  assert.equal(hidHat, true);
  assert.equal(cardWrap.getAttribute('data-open'), 'false');

  ctrl.destroy();
  assert.equal(env.liveListeners(), 0, 'all hat, card and Escape listeners removed');
  assert.deepEqual(env.pending(), IDLE, 'all card timers cleared');
});
