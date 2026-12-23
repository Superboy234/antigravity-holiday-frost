import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, createMockCanvasContext } from '../test-support/fake-dom.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;
const IDLE = { raf: 0, timeouts: 0, intervals: 0 };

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
  return {
    env,
    composer,
    ctrl,
    frostCanvas,
    snowCanvas,
    frost: frostCanvas.getContext('2d').counts,
    snow: snowCanvas.getContext('2d').counts
  };
}

/**
 * Number of full frost-layer renders so far. Every controller-driven render clears twice: once in device
 * pixels (clearCanvas, exact for fractional DPR) and once more inside FrostCrystalRenderer.render().
 */
const frostRenders = (counts) => counts.clearRect / 2;

test('a config change while snow is falling repaints the flakes instead of wiping them until the next tick', (t) => {
  const { env, ctrl, snow } = setup(t);
  env.runFrames(180);
  assert.ok(snow.arc > 0, 'flakes are falling');

  // Ambient snow only steps every ~70 ms. A static redraw in between used to draw the ridge alone, so
  // dragging a slider (one updateConfig per input event) left the canvas without flakes most of the time.
  let arcs = snow.arc;
  ctrl.updateConfig({ fallSpeed: 1.2 });
  assert.ok(snow.arc > arcs, 'the static redraw after a config change still paints the flakes');

  // When animation is parked the static picture stays what it always was: the ridge only.
  env.setFocused(false);
  arcs = snow.arc;
  ctrl.updateConfig({ fallSpeed: 1.4 });
  assert.equal(snow.arc, arcs, 'no flakes are painted into the parked (unfocused) picture');
});

test('SnowRidgeSimulation: a zero-dt draw with keepParticles repaints flakes and puffs without advancing them', () => {
  const sim = new CORE.SnowRidgeSimulation(7);
  const ctx = createMockCanvasContext({ width: 632, height: 124 });
  const palette = CORE.resolveEffectiveVisuals(CORE.DEFAULT_CONFIG, 'dark', 0, true).palette;
  sim.resize(632, 124, { x: 16, y: 96, width: 600, cornerRadiusPx: 18 });
  for (let i = 0; i < 240; i++) sim.stepAndDraw(ctx, i / 60, 1 / 60, palette, 'flake');
  sim.triggerPuff(12, 0.74, false);
  sim.stepAndDraw(ctx, 4.0, 1 / 60, palette, 'flake');

  const snapshot = () =>
    JSON.stringify({
      flakes: sim._flakes.map((f) => [f.x, f.y, f.rot]),
      puffs: sim._puffs.map((p) => [p.x, p.y, p.life]),
      ridge: Array.from(sim._currentRidge)
    });
  const before = snapshot();

  let arcs = ctx.counts.arc;
  sim.stepAndDraw(ctx, 4.5, 0, palette, 'flake');
  assert.equal(ctx.counts.arc, arcs, 'a plain static draw paints the ridge only (unchanged behaviour)');

  arcs = ctx.counts.arc;
  sim.stepAndDraw(ctx, 4.5, 0, palette, 'flake', { keepParticles: true });
  const withPuffs = ctx.counts.arc - arcs;
  assert.equal(snapshot(), before, 'nothing moved, landed, aged or settled');

  sim.clearPuffs();
  arcs = ctx.counts.arc;
  sim.stepAndDraw(ctx, 4.5, 0, palette, 'flake', { keepParticles: true });
  const flakesOnly = ctx.counts.arc - arcs;
  assert.ok(flakesOnly > 0, 'the flakes are painted');
  assert.equal(withPuffs - flakesOnly, 12, 'and so is each of the 12 puffs');
});

test('an unfocused window never runs the frost loop: a text change is applied with one static draw', (t) => {
  const { env, ctrl, frost } = setup(t);
  env.runFrames(420);
  env.setFocused(false);
  assert.deepEqual(env.pending(), IDLE);

  const rafBefore = env.counters.rafRequested;
  const rendersBefore = frostRenders(frost);
  ctrl.setTextLength(40);
  assert.equal(env.counters.rafRequested, rafBefore, 'no animation frame is requested while unfocused');
  assert.equal(frostRenders(frost), rendersBefore + 1, 'the melted state is painted once');
  env.runFrames(120);
  assert.equal(frostRenders(frost), rendersBefore + 1);
  assert.deepEqual(env.pending(), IDLE);

  // Nothing is left to animate when the user comes back: the frost is already at its target.
  env.setFocused(true);
  env.runFrames(5);
  assert.equal(frostRenders(frost), rendersBefore + 1);
});

test('a composer attached while the window is unfocused shows grown frost without running the grow-in', (t) => {
  const { env, frost, snow } = setup(t, { dom: { focused: false } });
  assert.equal(env.counters.rafRequested, 0, 'attach does not start a loop in a background window');
  assert.deepEqual(env.pending(), IDLE);
  assert.ok(frost.fillRect > 500, 'the corners are painted fully grown, not left empty');
  assert.ok(snow.fill > 0, 'the ridge is painted');

  env.runFrames(600);
  assert.equal(env.counters.rafRequested, 0);
  assert.equal(frostRenders(frost), 1, 'exactly one frost render in total');
});

test('bursts and typing puffs are not queued while animation is parked', (t) => {
  const { env, ctrl } = setup(t);
  env.runFrames(60);
  env.setFocused(false);

  for (let i = 0; i < 10; i++) ctrl.triggerBurst(22, false);
  ctrl.setTextLength(5);
  ctrl.setTextLength(0);

  // Active puffs force the snow loop to full frame rate; without puffs it returns to the ambient timer.
  env.setFocused(true);
  env.runFrames(3);
  assert.equal(env.pending().timeouts, 1, 'the loop is on its ambient timer, so no puffs were waiting to be animated');
});

test('setSnowpack repaints the ridge at once when nothing can animate (reduced motion)', (t) => {
  const { ctrl, snow, snowCanvas } = setup(t, { dom: { reducedMotion: true } });
  const ctx = snowCanvas.getContext('2d');
  let ridgeTop = Infinity;
  const lineTo = ctx.lineTo;
  ctx.lineTo = (x, y) => {
    ridgeTop = Math.min(ridgeTop, y);
    return lineTo.call(ctx, x, y);
  };
  const peak = () => 96 - ridgeTop; // the composer's top edge sits at y = 96 inside the snow canvas

  // This is what the runtime's 4 s context poll sends.
  let fills = snow.fill;
  ridgeTop = Infinity;
  ctrl.setSnowpack(0.9, { snap: false });
  assert.ok(snow.fill > fills, 'the ridge is repainted immediately');
  const tall = peak();
  assert.ok(tall > 8, `a 90% snowpack is drawn tall (got ${tall.toFixed(2)}px)`);

  // A drop of 0.15 or more used to collapse the ridge and queue avalanche puffs that could never play.
  fills = snow.fill;
  ridgeTop = Infinity;
  ctrl.setSnowpack(0.2, { snap: false });
  assert.ok(snow.fill > fills);
  const low = peak();
  assert.ok(low > 2.5 && low < tall, `the ridge settles at the 20% height instead of collapsing (got ${low.toFixed(2)}px)`);
});

/** Record the growth value of every frost render the controller performs. */
function traceFrostGrowth(t) {
  const proto = CORE.FrostCrystalRenderer.prototype;
  const original = proto.render;
  const growths = [];
  proto.render = function tracedRender(opts) {
    growths.push(opts.growth);
    return original.call(this, opts);
  };
  t.after(() => {
    proto.render = original;
  });
  return growths;
}

function maxStep(growths) {
  let max = 0;
  for (let i = 1; i < growths.length; i++) max = Math.max(max, Math.abs(growths[i] - growths[i - 1]));
  return max;
}

for (const hz of [60, 144, 240]) {
  test(`frost grow-in and melt repaint only when the picture can differ (${hz} Hz display)`, (t) => {
    const growths = traceFrostGrowth(t);
    const { env, ctrl } = setup(t);
    const frameMs = 1000 / hz;
    // One 60 Hz frame at the fastest point of each curve: the redraw gate must never be coarser than that.
    const GROW_STEP_60HZ = 1.0 * (1 / 60) * 1.1;
    const MELT_STEP_60HZ = 1.0 * (1 / 60) * 3.4;

    env.runFrames(Math.ceil(7000 / frameMs), frameMs);
    const growRenders = growths.length;
    assert.equal(growths.at(-1), 1, 'the last frame of the grow-in is painted at exactly the target');
    // Measured with the gate: 163 @60 Hz, 191 @144 Hz, 207 @240 Hz. Ungated: 316, 759, 1264.
    assert.ok(growRenders <= 215, `grow-in took ${growRenders} full renders`);
    assert.ok(growRenders >= 120, `grow-in still animates smoothly (${growRenders} renders over ~5 s)`);
    assert.ok(maxStep(growths) <= GROW_STEP_60HZ + 1e-9, 'no painted step is larger than one 60 Hz frame of growth');
    assert.equal(env.pending().raf, 0, 'the frost loop has stopped');

    growths.length = 0;
    ctrl.setTextLength(1000);
    env.runFrames(Math.ceil(3000 / frameMs), frameMs);
    const meltRenders = growths.length;
    const target = CORE.computeWarmthRetention(1000, CORE.DEFAULT_CONFIG.meltCharCount, CORE.DEFAULT_CONFIG.typingMelt);
    assert.equal(growths.at(-1), target, 'the melt ends exactly on its target');
    // Measured with the gate: 70 @60 Hz, 83 @144 Hz, 91 @240 Hz. Ungated: 100, 241, 401.
    assert.ok(meltRenders <= 95, `melt took ${meltRenders} full renders`);
    assert.ok(maxStep([1, ...growths]) <= MELT_STEP_60HZ + 1e-9, 'no painted melt step is larger than one 60 Hz frame');
    assert.equal(env.pending().raf, 0);
  });
}

test('typing reads the composer text once per frame, in the frame, not three times inside the key handlers', (t) => {
  const growths = traceFrostGrowth(t);
  const { env, composer } = setup(t);
  env.runFrames(420);
  assert.equal(env.pending().raf, 0, 'frost is at rest before typing starts');

  // First keystroke: the read is deferred to the next frame, and the melt still starts on that very frame.
  let reads = env.counters.innerTextReads;
  let renders = growths.length;
  env.typeInto(composer.input, 'x');
  assert.equal(env.counters.innerTextReads, reads, 'no forced text/layout read inside the input, mutation or keyup handlers');
  env.runFrames(1);
  assert.equal(env.counters.innerTextReads, reads + 1, 'one read in the frame');
  assert.equal(growths.length, renders + 1, 'the melt paints its first step on the same frame, as before');
  assert.ok(growths.at(-1) < 1);

  reads = env.counters.innerTextReads;
  for (let i = 2; i <= 21; i++) {
    env.typeInto(composer.input, 'x'.repeat(i));
    env.runFrames(1);
  }
  assert.equal(env.counters.innerTextReads - reads, 20, '20 keystrokes cost 20 reads (was 60)');

  // Several keystrokes inside one frame (key repeat, paste, IME commit) still cost a single read.
  reads = env.counters.innerTextReads;
  for (let i = 0; i < 5; i++) env.typeInto(composer.input, 'x'.repeat(30 + i));
  env.runFrames(1);
  assert.equal(env.counters.innerTextReads - reads, 1);

  // Clearing the composer (message sent) still fires the submit burst: puffs put the snow loop at full rate.
  env.typeInto(composer.input, '');
  env.runFrames(2);
  assert.deepEqual({ raf: env.pending().raf > 0, timeouts: env.pending().timeouts }, { raf: true, timeouts: 0 });
});

test('a disabled or yielding effect never reads the composer text, and catches up once when re-enabled', (t) => {
  const growths = traceFrostGrowth(t);
  const { env, composer, ctrl } = setup(t, { config: { enabled: false } });

  const reads = env.counters.innerTextReads;
  const frames = env.counters.rafRequested;
  for (let i = 1; i <= 20; i++) {
    env.typeInto(composer.input, 'x'.repeat(i * 10));
    assert.deepEqual(env.pending(), IDLE, 'nothing is queued by the keystroke');
    env.runFrames(1);
  }
  assert.equal(env.counters.innerTextReads, reads, 'no reads while disabled (was 60 for 20 keystrokes)');
  assert.equal(env.counters.rafRequested, frames, 'and no frames requested');

  ctrl.updateConfig({ enabled: true });
  assert.equal(env.counters.innerTextReads, reads + 1, 'exactly one catch-up read when the effect comes back');
  env.runFrames(600);
  const target = CORE.computeWarmthRetention(200, CORE.DEFAULT_CONFIG.meltCharCount, CORE.DEFAULT_CONFIG.typingMelt);
  assert.ok(target < 1, 'sanity: 200 characters melt the frost');
  assert.equal(growths.at(-1), target, 'the frost settles on the growth for the text typed while disabled');
});

test('text typed while the document is hidden is picked up when it becomes visible; destroy drops a pending read', (t) => {
  const growths = traceFrostGrowth(t);
  const { env, composer, ctrl } = setup(t);
  env.runFrames(420);

  env.setHidden(true);
  env.typeInto(composer.input, 'x'.repeat(200));
  env.setHidden(false);
  env.runFrames(300);
  const target = CORE.computeWarmthRetention(200, CORE.DEFAULT_CONFIG.meltCharCount, CORE.DEFAULT_CONFIG.typingMelt);
  assert.equal(growths.at(-1), target);

  env.typeInto(composer.input, 'x');
  ctrl.destroy();
  assert.deepEqual(env.pending(), IDLE, 'the pending read frame is cancelled');
});

test('ResizeObserver callbacks that do not change the card box neither reallocate nor repaint the frost canvas', (t) => {
  const { env, composer, frost, frostCanvas } = setup(t);
  const [resizeObserver] = env.activeObservers('resize');

  // Browsers deliver one callback right after observe(); the layout was already done during attach.
  const allocsAfterAttach = env.counters.canvasResizes;
  resizeObserver.trigger([]);
  assert.equal(env.counters.canvasResizes, allocsAfterAttach, 'the initial callback does not reallocate the canvas');

  env.runFrames(420);
  const renders = frostRenders(frost);
  for (let i = 0; i < 5; i++) resizeObserver.trigger([]);
  assert.equal(env.counters.canvasResizes, allocsAfterAttach);
  assert.equal(frostRenders(frost), renders, 'and does not repaint it');

  // A real size change (the composer grows by a line) still re-lays out and repaints once.
  composer.card.clientHeight = 150;
  resizeObserver.trigger([]);
  assert.equal(frostCanvas.height, 150);
  assert.equal(env.counters.canvasResizes, allocsAfterAttach + 1);
  assert.equal(frostRenders(frost), renders + 1);
});

test('config changes that do not affect the frost picture do not repaint the frost layer', (t) => {
  const { env, ctrl, frost, snow } = setup(t);
  env.runFrames(420);

  let renders = frostRenders(frost);
  const snowFills = snow.fill;
  for (let i = 0; i < 10; i++) ctrl.updateConfig({ fallSpeed: 1 + i * 0.05, snowDensity: 1 + i * 0.02, windSway: 0.5 + i * 0.1 });
  assert.equal(frostRenders(frost), renders, 'dragging snow sliders leaves the frost canvas alone (was one full render per event)');
  assert.ok(snow.fill > snowFills, 'while the snow layer is still refreshed');

  ctrl.updateConfig({ frostIntensity: 0.6 });
  assert.equal(frostRenders(frost), renders + 1, 'a frost parameter repaints once');
  ctrl.updateConfig({ frostIntensity: 0.6 });
  assert.equal(frostRenders(frost), renders + 1, 'pushing the same config again does not');

  ctrl.updateConfig({ theme: 'aurora-ice', nativeBehavior: 'replace' });
  assert.equal(frostRenders(frost), renders + 2, 'a theme change repaints');

  // Hiding and showing the layer keeps the canvas content, so no repaint is needed either.
  renders = frostRenders(frost);
  ctrl.updateConfig({ frostEnabled: false });
  ctrl.updateConfig({ frostEnabled: true });
  assert.equal(frostRenders(frost), renders);
});

test('an unfocused window is repainted on setSnowpack but keeps the transition (and its avalanche) for the user', (t) => {
  const { env, ctrl, snow } = setup(t);
  env.runFrames(60);
  ctrl.setSnowpack(0.9, { snap: true });
  env.setFocused(false);

  // Same rule as the official effect: only reduced motion, a hidden document or an off-screen composer
  // snap. A drop of 0.15 or more in a merely unfocused window still queues its avalanche.
  const fills = snow.fill;
  ctrl.setSnowpack(0.2, { snap: false });
  assert.ok(snow.fill > fills, 'the parked picture is repainted right away');
  assert.deepEqual(env.pending(), IDLE, 'without starting a loop');

  env.setFocused(true);
  env.runFrames(3);
  assert.deepEqual(
    { raf: env.pending().raf > 0, timeouts: env.pending().timeouts },
    { raf: true, timeouts: 0 },
    'the avalanche plays at full frame rate once the user is back'
  );
});

test('switching the OS reduced-motion preference parks and resumes the effect without a reload', (t) => {
  const { env, ctrl, frostCanvas, snow } = setup(t);
  env.runFrames(60);
  assert.ok(env.pending().raf > 0, 'grow-in is running');

  env.setReducedMotion(true);
  assert.deepEqual(env.pending(), IDLE, 'both loops stop as soon as the preference flips');
  assert.equal(frostCanvas.style.opacity, '1.000', 'frost switches to its static, opacity-driven mode');
  const requested = env.counters.rafRequested;
  env.runFrames(120);
  assert.equal(env.counters.rafRequested, requested);

  // Text changes under reduced motion fade the layer instead of animating it.
  ctrl.setTextLength(1000);
  const melted = CORE.computeWarmthRetention(1000, CORE.DEFAULT_CONFIG.meltCharCount, CORE.DEFAULT_CONFIG.typingMelt);
  assert.equal(frostCanvas.style.opacity, melted.toFixed(3));
  assert.deepEqual(env.pending(), IDLE);

  const fills = snow.fill;
  env.setReducedMotion(false);
  assert.ok(env.pending().raf > 0, 'animation resumes when the preference is switched back');
  assert.equal(frostCanvas.style.opacity, '1');
  assert.ok(snow.fill > fills);

  ctrl.destroy();
  assert.equal(env.liveListeners(), 0, 'the media-query listener is released');
});

test('reduced motion: a config change that moves the melt target updates the static frost opacity', (t) => {
  const { ctrl, frostCanvas } = setup(t, { dom: { reducedMotion: true } });
  ctrl.setTextLength(1000);
  const melted = CORE.computeWarmthRetention(1000, CORE.DEFAULT_CONFIG.meltCharCount, CORE.DEFAULT_CONFIG.typingMelt);
  assert.equal(frostCanvas.style.opacity, melted.toFixed(3));

  ctrl.updateConfig({ typingMelt: false });
  assert.equal(frostCanvas.style.opacity, '1.000', 'turning typing-melt off restores the full frost');
});

test('FrostCrystalRenderer builds one linear gradient per corner in gradient mode, not two identical ones', () => {
  const renderer = new CORE.FrostCrystalRenderer();
  const vis = CORE.resolveEffectiveVisuals(
    { ...CORE.DEFAULT_CONFIG, customColorEnabled: true, colorMode: 'gradient' },
    'dark',
    0,
    true
  );
  assert.ok(vis.gradient, 'sanity: gradient mode resolves a gradient');
  for (const [cornerLayout, corners] of [
    ['diagonal', 2],
    ['all-corners', 4]
  ]) {
    const ctx = createMockCanvasContext({ width: 600, height: 110 });
    renderer.render({
      ctx,
      width: 600,
      height: 110,
      growth: 1,
      palette: vis.palette,
      intensity: 1,
      cornerStyle: 'frost-ferns',
      cornerLayout,
      gradient: vis.gradient
    });
    assert.equal(ctx.counts.linearGrad, corners, `${cornerLayout}: accent fill and fern stroke share one gradient per corner`);
  }
});

/** Records what each snow frame leaves on the canvas: number of circles painted since the last clear. */
function traceVisibleCircles(snowCanvas) {
  const ctx = snowCanvas.getContext('2d');
  const { clearRect, arc } = ctx;
  const state = { visible: 0 };
  ctx.clearRect = (...a) => {
    state.visible = 0;
    return clearRect(...a);
  };
  ctx.arc = (...a) => {
    state.visible++;
    return arc(...a);
  };
  return state;
}

test('flakes never blink out when a keystroke shares its frame with an ambient snow tick', (t) => {
  const { env, composer, snowCanvas } = setup(t);
  env.runFrames(180);
  const seen = traceVisibleCircles(snowCanvas);
  env.runFrames(30);
  let blanks = 0;
  let text = '';
  for (let key = 0; key < 20; key++) {
    env.runFrames(240); // melt, grow and puffs have settled: only the ambient cadence is left
    for (env.advance(1000 / 60); env.pending().raf === 0; env.advance(1000 / 60)); // the tick queues its frame ...
    text = key % 5 === 4 ? '' : `${text}abcdef`;
    env.typeInto(composer.input, text); // ... and the key arrives before that frame runs
    env.runFrame();
    if (seen.visible === 0) blanks++;
  }
  assert.equal(blanks, 0, `${blanks} of 20 keystrokes left a frame without flakes`);
});

/** Largest puff asked for while `run` executes. */
function largestPuff(t, run) {
  const proto = CORE.SnowRidgeSimulation.prototype;
  const original = proto.triggerPuff;
  let largest = 0;
  proto.triggerPuff = function (count, ...rest) {
    largest = Math.max(largest, count);
    return original.call(this, count, ...rest);
  };
  t.after(() => {
    proto.triggerPuff = original;
  });
  run();
  proto.triggerPuff = original;
  return largest;
}

test('a submit is recognised even when typing and clearing land in one frame', (t) => {
  const { env, composer } = setup(t);
  env.runFrames(60);
  assert.equal(largestPuff(t, () => {
    env.typeInto(composer.input, 'ok');
    env.typeInto(composer.input, '');
    env.runFrames(3);
  }), 22, 'typed and sent before the next frame');

  env.typeInto(composer.input, 'hello');
  env.runFrames(30);
  assert.equal(largestPuff(t, () => {
    env.typeInto(composer.input, '');
    env.typeInto(composer.input, 'n');
    env.runFrames(3);
  }), 22, 'sent, and the next message started before the next frame');

  env.runFrames(30);
  assert.equal(largestPuff(t, () => {
    env.typeInto(composer.input, 'ne');
    env.runFrames(3);
  }), 5, 'plain typing is still a small puff');
});

test('frost comes back after a lost canvas context even if the layer was off at the time', (t) => {
  const { env, ctrl, frostCanvas, frost } = setup(t);
  env.runFrames(600);
  ctrl.updateConfig({ frostEnabled: false });
  frostCanvas.dispatchEvent({ type: 'contextrestored' }); // the bitmap is blank now
  const before = frost.fillRect;
  ctrl.updateConfig({ frostEnabled: true });
  assert.ok(frost.fillRect > before + 500, 'the frost is painted again');
});

test('a live gradient keeps its 10 fps colour cadence through the tail of a grow-in', (t) => {
  const times = [];
  const proto = CORE.FrostCrystalRenderer.prototype;
  const original = proto.render;
  t.after(() => {
    proto.render = original;
  });
  const inner = setup(t, { config: { customColorEnabled: true, colorMode: 'gradient', gradientShiftSpeed: 1 } });
  proto.render = function (...args) {
    times.push(inner.env.now);
    return original.apply(this, args);
  };
  inner.env.runFrames(900);
  const gaps = times.slice(1).map((at, i) => at - times[i]);
  assert.ok(Math.max(...gaps) <= 120, `longest gap between colour updates ${Math.max(...gaps).toFixed(0)} ms`);
});

test('losing focus half-way through a melt settles the frost instead of freezing it', (t) => {
  const growths = [];
  const proto = CORE.FrostCrystalRenderer.prototype;
  const original = proto.render;
  t.after(() => {
    proto.render = original;
  });
  proto.render = function (opts) {
    growths.push(opts.growth);
    return original.call(this, opts);
  };
  const { env, composer } = setup(t);
  env.runFrames(600);
  env.typeInto(composer.input, 'x'.repeat(40));
  env.runFrames(240);
  env.typeInto(composer.input, '');
  env.runFrames(20);
  assert.ok(growths.at(-1) < 0.9, 'still growing back');
  env.setFocused(false);
  assert.equal(growths.at(-1), 1, 'the unfocused window shows the settled picture');
  assert.deepEqual(env.pending(), IDLE);
});

test('a forced refresh while the composer has no box is made up for when the box returns', (t) => {
  let surface = 'dark';
  const { env, composer, frostCanvas, frost } = setup(t, { attach: { getSurfaceMode: () => surface } });
  env.runFrames(600);
  const [resize] = env.activeObservers('resize');
  const wrap = composer.card.querySelector('[data-ag-hf-role="frost"]');
  const setBox = (w, h) => {
    for (const el of [composer.card, wrap]) {
      el.clientWidth = w;
      el.clientHeight = h;
    }
    resize.trigger([]);
  };
  setBox(600, 110);
  env.runFrames(10);

  // An ancestor is display:none while the page is hidden, the theme changes and the page comes back.
  setBox(0, 0);
  env.setHidden(true);
  surface = 'light';
  env.setHidden(false);
  env.runFrames(10);
  const before = frost.fillRect;
  setBox(600, 110);
  env.runFrames(10);
  assert.ok(frost.fillRect > before + 500, 'repainted in the new surface colours at the unchanged size');

  // Same for the opacity that stands in for the melt under reduced motion.
  env.typeInto(composer.input, 'x'.repeat(60));
  env.runFrames(400);
  setBox(0, 0);
  env.setReducedMotion(true);
  setBox(600, 110);
  assert.ok(Number(frostCanvas.style.opacity) < 0.1, `opacity ${frostCanvas.style.opacity}`);
});

test('frost keeps melting when the box is back before anyone could notice it was gone', (t) => {
  const { env, composer, frost } = setup(t);
  env.runFrames(600);
  const wrap = composer.card.querySelector('[data-ag-hf-role="frost"]');
  const setBox = (w, h) => {
    for (const el of [composer.card, wrap]) {
      el.clientWidth = w;
      el.clientHeight = h;
    }
  };
  setBox(600, 110);
  env.activeObservers('resize')[0].trigger([]);
  setBox(0, 0);
  env.setHidden(true);
  env.setHidden(false); // forced refresh without a box ...
  setBox(600, 110); // ... which returns at the same size, so no resize callback follows
  const before = frost.fillRect;
  env.typeInto(composer.input, 'x'.repeat(60));
  env.runFrames(120);
  assert.ok(frost.fillRect > before + 500, 'the melt is painted');
});

test('a snowpack drop while the snow layer is off queues no avalanche for the moment it is switched on', (t) => {
  for (const off of [{ enabled: false }, { snowEnabled: false }]) {
    const { env, ctrl } = setup(t, { config: { snowpackLevel: 0.9 } });
    env.runFrames(30);
    ctrl.updateConfig(off);
    const largest = largestPuff(t, () => {
      // The runtime's context poll keeps reporting to a controller that yields to the official effect.
      ctrl.setSnowpack(0.6, { snap: false });
      ctrl.setSnowpack(0.3, { snap: false });
    });
    assert.equal(largest, 0, JSON.stringify(off));
    env.uninstall();
  }
});

test('switching the frost layer back on repaints exactly when something visible changed meanwhile', async (t) => {
  const gradient = { customColorEnabled: true, colorMode: 'gradient', gradientShiftSpeed: 0 };
  const cases = {
    'nothing changed': [{}, {}, false],
    'only the snow changed': [{}, { snowDensity: 1.8, fallSpeed: 2 }, false],
    theme: [{}, { theme: 'sakura-drift' }, true],
    frostIntensity: [{}, { frostIntensity: 0.4 }, true],
    cornerStyle: [{}, { cornerStyle: 'sparkle-burst' }, true],
    cornerLayout: [{}, { cornerLayout: 'all-corners' }, true],
    'solid colour': [{ customColorEnabled: true }, { primaryColor: '#ff0000' }, true],
    'gradient on': [{ customColorEnabled: true }, gradient, true],
    'gradient angle': [gradient, { gradientAngle: 10 }, true],
    'gradient type': [gradient, { gradientType: 'radial' }, true],
    'text length (growth)': [{}, {}, true, (ctrl) => ctrl.setTextLength(40)]
  };
  for (const [name, [start, change, repaints, act]] of Object.entries(cases)) {
    await t.test(name, (st) => {
      const { env, ctrl, frost } = setup(st, { config: start });
      env.runFrames(600);
      env.setFocused(false); // no loop: every render below is caused by the switch itself
      ctrl.updateConfig({ frostEnabled: false });
      ctrl.updateConfig(change);
      act?.(ctrl);
      const before = frostRenders(frost);
      ctrl.updateConfig({ frostEnabled: true });
      assert.equal(frostRenders(frost) - before > 0, repaints);
    });
  }
});
