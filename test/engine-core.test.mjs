import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;

function createMockCanvasContext() {
  const counts = {
    clearRect: 0,
    fillRect: 0,
    stroke: 0,
    fill: 0,
    arc: 0,
    ellipse: 0,
    bezier: 0,
    radialGrad: 0,
    linearGrad: 0
  };
  const gradStub = { addColorStop() {} };
  return {
    counts,
    canvas: { width: 640, height: 140 },
    globalAlpha: 1,
    lineWidth: 1,
    fillStyle: '',
    strokeStyle: '',
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    setTransform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    bezierCurveTo() { counts.bezier++; },
    clearRect() { counts.clearRect++; },
    fillRect() { counts.fillRect++; },
    stroke() { counts.stroke++; },
    fill() { counts.fill++; },
    arc() { counts.arc++; },
    ellipse() { counts.ellipse++; },
    createRadialGradient() {
      counts.radialGrad++;
      return gradStub;
    },
    createLinearGradient() {
      counts.linearGrad++;
      return gradStub;
    }
  };
}

test('createRng produces deterministic numbers in [0, 1)', () => {
  const r1 = CORE.createRng(12345);
  const r2 = CORE.createRng(12345);
  for (let i = 0; i < 50; i++) {
    const a = r1();
    const b = r2();
    assert.equal(a, b);
    assert.ok(a >= 0 && a < 1);
  }
});

test('computeWarmthRetention smoothly melts frost as user types', () => {
  assert.equal(CORE.computeWarmthRetention(0, 24, true), 1);
  const mid = CORE.computeWarmthRetention(12, 24, true);
  assert.ok(mid > 0.5 && mid < 0.6);
  const full = CORE.computeWarmthRetention(40, 24, true);
  assert.ok(Math.abs(full - 0.06) < 1e-6);
  assert.equal(CORE.computeWarmthRetention(40, 24, false), 1);
});

test('FrostCrystalRenderer draws specks, ferns, haze, and rim for both corners', () => {
  const renderer = new CORE.FrostCrystalRenderer();
  const ctx = createMockCanvasContext();
  const { palette } = CORE.resolveThemeBundle('winter-frost', 'dark');

  renderer.render({
    ctx,
    width: 600,
    height: 110,
    growth: 1.0,
    topRightRadius: 18,
    bottomLeftRadius: 18,
    palette,
    intensity: 1.0
  });

  assert.equal(ctx.counts.clearRect, 1);
  assert.ok(ctx.counts.radialGrad >= 4, 'Expected haze + rim gradients for both corners');
  assert.ok(ctx.counts.fillRect > 500, 'Expected crystalline specks to be drawn');
  assert.ok(ctx.counts.stroke > 20, 'Expected recursive frost ferns and corner rims');
  assert.ok(ctx.counts.arc >= 2, 'Expected corner rim arcs');

  const emptyCtx = createMockCanvasContext();
  renderer.render({ ctx: emptyCtx, width: 600, height: 110, growth: 0, palette });
  assert.equal(emptyCtx.counts.fillRect, 0);
});

test('SnowRidgeSimulation supports snowpack growth, puffs, avalanche, and all particle shapes', () => {
  const sim = new CORE.SnowRidgeSimulation(77);
  sim.resize(632, 124, { x: 16, y: 96, width: 600, cornerRadiusPx: 20 });

  sim.setSnowpack(0.1, { snap: true });
  const lowMid = sim.getRidgeSample()[300];
  sim.setSnowpack(0.95, { snap: true });
  const highMid = sim.getRidgeSample()[300];
  assert.ok(highMid > lowMid * 2, `Expected deeper snowpack (${highMid}) > low snowpack (${lowMid})`);

  // Steep drop triggers avalanche puffs automatically
  sim.setSnowpack(0.15, { snap: false });
  assert.equal(sim.hasActivePuffs(), true);

  for (const themeId of Object.keys(CORE.THEMES)) {
    const { theme, palette } = CORE.resolveThemeBundle(themeId, 'dark');
    const ctx = createMockCanvasContext();
    sim.triggerPuff(6, 0.8, false);
    sim.stepAndDraw(ctx, 1.2, 0.032, palette, theme.particleShape);
    assert.ok(ctx.counts.fill > 0, `Expected particles and ridge filled for ${themeId}`);
  }

  // Advance simulation until puffs expire
  const { theme, palette } = CORE.resolveThemeBundle('winter-frost', 'light');
  const ctx = createMockCanvasContext();
  for (let step = 0; step < 60; step++) {
    sim.stepAndDraw(ctx, step * 0.05, 0.05, palette, theme.particleShape);
  }
  assert.equal(sim.hasActivePuffs(), false);
});

test('custom RGB, animated rainbow gradient, all corner styles/layouts, and all 7 particle shapes render cleanly', () => {
  const visSolid = CORE.resolveEffectiveVisuals(
    { customColorEnabled: true, colorMode: 'solid', primaryColor: '#FF0088', secondaryColor: '#00FFAA', accentColor: '#FFEE00' },
    'dark',
    0
  );
  assert.equal(visSolid.gradient, null);
  assert.equal(visSolid.palette.hazeRgb, '255,0,136');

  const visRainbowA = CORE.resolveEffectiveVisuals(
    { customColorEnabled: true, colorMode: 'gradient', gradientType: 'rainbow', gradientShiftSpeed: 1.0 },
    'dark',
    0
  );
  const visRainbowB = CORE.resolveEffectiveVisuals(
    { customColorEnabled: true, colorMode: 'gradient', gradientType: 'rainbow', gradientShiftSpeed: 1.0 },
    'dark',
    2.5
  );
  assert.ok(visRainbowA.gradient && visRainbowA.gradient.stops.length === 3);
  assert.notEqual(visRainbowA.gradient.stopCss[0], visRainbowB.gradient.stopCss[0]);

  const renderer = new CORE.FrostCrystalRenderer();
  for (const cornerStyle of ['frost-ferns', 'soft-glow', 'sparkle-burst', 'minimal-rim']) {
    for (const cornerLayout of ['diagonal', 'top-corners', 'all-corners']) {
      const ctx = createMockCanvasContext();
      renderer.render({
        ctx,
        width: 600,
        height: 110,
        growth: 1,
        palette: visRainbowA.palette,
        cornerStyle,
        cornerLayout,
        gradient: visRainbowA.gradient
      });
      assert.ok(ctx.counts.radialGrad >= 4, `Expected gradients for ${cornerStyle}/${cornerLayout}`);
    }
  }

  const sim = new CORE.SnowRidgeSimulation(99);
  sim.resize(632, 124, { x: 16, y: 96, width: 600, cornerRadiusPx: 20 });
  sim.setPhysics({ fallSpeed: 1.8, windSway: 1.5, particleScale: 1.3 });

  for (const shape of ['flake', 'crystal', 'petal', 'sparkle', 'heart', 'confetti', 'ember']) {
    for (const ridgeStyle of ['snow-ridge', 'soft-mist', 'none']) {
      const ctx = createMockCanvasContext();
      sim.triggerPuff(4, 0.8, false);
      sim.stepAndDraw(ctx, 1.5, 0.032, visRainbowA.palette, shape, {
        ridgeStyle,
        gradient: visRainbowA.gradient
      });
      assert.equal(ctx.counts.clearRect, 1);
      if (shape === 'heart') assert.ok(ctx.counts.bezier > 0, 'Expected heart bezier curves');
      if (shape === 'crystal') assert.ok(ctx.counts.stroke > 0, 'Expected 6-point crystal strokes');
    }
  }
});

test('batched flakes fade smoothly: the painted opacity stays within 1/32 of each flake\'s own', () => {
  const sim = new CORE.SnowRidgeSimulation(7);
  const deckY = 96;
  sim.resize(632, 124, { x: 16, y: deckY, width: 600, cornerRadiusPx: 20 });
  sim.setSnowpack(1.0, { snap: true });
  const { palette } = CORE.resolveThemeBundle('winter-frost', 'dark');
  const ctx = createMockCanvasContext();
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const levels = new Set();
  let arcs = [];
  let drawn = 0;
  let worst = 0;
  ctx.beginPath = () => {
    arcs = [];
  };
  ctx.arc = (x, y) => arcs.push(y);
  ctx.fill = () => {
    if (arcs.length) levels.add(ctx.globalAlpha);
    for (const y of arcs) {
      const flake = sim._flakes.find((f) => f.y === y);
      if (!flake) continue;
      const fadeTop = clamp01(y / 22);
      const fadeBottom = y > deckY + 4 ? clamp01(1 - (y - (deckY + 4)) / 18) : 1;
      worst = Math.max(worst, Math.abs(ctx.globalAlpha - clamp01(flake.alpha * palette.flakeAlphaScale * fadeTop * fadeBottom)));
      drawn++;
    }
  };
  for (let i = 0; i < 400; i++) sim.stepAndDraw(ctx, i / 12, 0.05, palette, 'flake', { ridgeStyle: 'none', gradient: null });
  assert.ok(drawn > 5000, `flakes were measured (${drawn})`);
  assert.ok(worst <= 1 / 32 + 1e-9, `largest opacity error ${worst.toFixed(3)}`);
  assert.ok(levels.size > 8, `${levels.size} opacity levels in use`);
});

test('v1.6.0 perf: flake batching keeps fill draw calls bounded and FrostCrystalRenderer LRU bounded to 8', () => {
  const sim = new CORE.SnowRidgeSimulation(123);
  sim.resize(632, 124, { x: 16, y: 96, width: 600, cornerRadiusPx: 20 });
  sim.setSnowpack(1.0, { snap: true }); // spawns full 44 flakes
  const { palette } = CORE.resolveThemeBundle('winter-frost', 'dark');
  const ctx = createMockCanvasContext();
  sim.stepAndDraw(ctx, 2.0, 0.05, palette, 'flake', { ridgeStyle: 'snow-ridge', gradient: null });

  assert.ok(ctx.counts.arc >= 30, `Expected >= 30 active flakes drawn, got ${ctx.counts.arc}`);
  assert.ok(
    ctx.counts.fill <= 17 && ctx.counts.fill < ctx.counts.arc / 2,
    `Expected at most 16 batched flake fills + 1 ridge fill, got ${ctx.counts.fill} for ${ctx.counts.arc} flakes`
  );

  // Verify LRU cache bound <= 8 and lazy geometry skipping unused stars for frost-ferns
  const renderer = new CORE.FrostCrystalRenderer();
  for (let i = 0; i < 12; i++) {
    renderer.render({
      ctx: createMockCanvasContext(),
      width: 300 + i * 18,
      height: 110,
      growth: 1,
      palette,
      cornerStyle: 'frost-ferns'
    });
  }
  assert.ok(renderer._speckCache.size <= 8, `Expected speck LRU <= 8, got ${renderer._speckCache.size}`);
  assert.ok(renderer._fernCache.size <= 8, `Expected fern LRU <= 8, got ${renderer._fernCache.size}`);
  assert.equal(renderer._starCache.size, 0, 'Expected star cache untouched for frost-ferns style');
});

test('v1.8.0 Santa Hat: official archive, 8-emoji burst specs, and classic/theme dyeing', () => {
  assert.equal(CORE.THEMES['santa-hat']?.source, 'official');
  assert.equal(CORE.PARTY_BURST_SPECS.length, 8);

  const classic = CORE.resolveHatColors({ hatColorMode: 'classic' }, null);
  assert.equal(classic.mid, '#A81520');

  const vis = CORE.resolveEffectiveVisuals(
    { customColorEnabled: true, colorMode: 'gradient', primaryColor: '#38BDF8', secondaryColor: '#818CF8', accentColor: '#F472B6' },
    'dark',
    0
  );
  const themed = CORE.resolveHatColors({ hatColorMode: 'theme' }, vis);
  assert.match(themed.highlight, /^#[0-9A-F]{6}$/);
  assert.match(themed.mid, /^#[0-9A-F]{6}$/);
  assert.match(themed.deep, /^#[0-9A-F]{6}$/);
  assert.notEqual(themed.mid, classic.mid);
});
