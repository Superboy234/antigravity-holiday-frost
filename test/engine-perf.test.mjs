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

/** Number of full frost-layer renders so far (every render clears the canvas exactly once). */
const frostRenders = (counts) => counts.clearRect;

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
  assert.ok(ctx.counts.arc >= arcs + 12, 'flakes and the 12 puffs are painted');
  assert.equal(snapshot(), before, 'nothing moved, landed, aged or settled');
});
