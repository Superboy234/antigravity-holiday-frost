/**
 * Antigravity Holiday Frost — Clean-Room Dual-Layer Canvas Engine (src/engine-core.js)
 * Zero dependencies. Runs in any modern browser, Electron renderer, Sidecar Web-UI, or Userscript.
 *
 * Layer 1 (Frost): Corner crystalline haze, bucketed ice specks, recursive branching frost ferns,
 *                  and rounded-corner rim glow with typing warmth-melt animation.
 * Layer 2 (Snow):  Drifting flakes/petals/sparkles, circular-corner-aligned snow ridge with
 *                  Gaussian landing mounds, typing snow puffs, submit snow bursts, and context avalanche.
 */
(function initHolidayFrostCore(globalScope) {
  'use strict';

  const CORE_VERSION = '1.2.0';

  const THEMES = Object.freeze({
    'winter-frost': {
      id: 'winter-frost',
      label: 'Original Frost (1:1)',
      labelZh: '原版節慶結霜',
      particleShape: 'flake',
      dark: {
        hazeRgb: '196,224,255',
        hazeAlphaInner: 0.13,
        hazeAlphaMid: 0.05,
        speckRgb: '230,242,255',
        speckAlphaScale: 1.0,
        fernRgb: '226,240,255',
        fernAlphaScale: 1.0,
        rimRgb: '235,246,255',
        rimAlpha: 0.42,
        flakeRgb: '255,255,255',
        flakeAlphaScale: 1.0,
        puffRgb: '255,255,255',
        puffAlphaScale: 0.85,
        ridgeTopRgba: 'rgba(255, 255, 255, 0.98)',
        ridgeBottomRgba: 'rgba(206, 224, 246, 0.95)',
        ridgeStrokeRgba: ''
      },
      light: {
        hazeRgb: '110,162,218',
        hazeAlphaInner: 0.14,
        hazeAlphaMid: 0.055,
        speckRgb: '74,128,188',
        speckAlphaScale: 0.85,
        fernRgb: '62,118,182',
        fernAlphaScale: 1.05,
        rimRgb: '92,152,216',
        rimAlpha: 0.42,
        flakeRgb: '110,162,218',
        flakeAlphaScale: 0.85,
        puffRgb: '92,152,216',
        puffAlphaScale: 0.78,
        ridgeTopRgba: 'rgba(235, 245, 255, 0.98)',
        ridgeBottomRgba: 'rgba(168, 204, 240, 0.92)',
        ridgeStrokeRgba: 'rgba(92, 152, 216, 0.38)'
      }
    },
    'aurora-ice': {
      id: 'aurora-ice',
      label: 'Aurora Borealis',
      labelZh: '極光霜雪',
      particleShape: 'sparkle',
      dark: {
        hazeRgb: '98,236,204',
        hazeAlphaInner: 0.16,
        hazeAlphaMid: 0.065,
        speckRgb: '186,255,240',
        speckAlphaScale: 1.0,
        fernRgb: '132,226,255',
        fernAlphaScale: 1.0,
        rimRgb: '146,248,224',
        rimAlpha: 0.5,
        flakeRgb: '214,255,244',
        flakeAlphaScale: 0.95,
        puffRgb: '158,246,232',
        puffAlphaScale: 0.88,
        ridgeTopRgba: 'rgba(224, 255, 248, 0.96)',
        ridgeBottomRgba: 'rgba(124, 204, 228, 0.92)',
        ridgeStrokeRgba: 'rgba(130, 244, 218, 0.42)'
      },
      light: {
        hazeRgb: '36,166,156',
        hazeAlphaInner: 0.14,
        hazeAlphaMid: 0.055,
        speckRgb: '28,136,144',
        speckAlphaScale: 0.85,
        fernRgb: '34,126,154',
        fernAlphaScale: 1.0,
        rimRgb: '40,164,158',
        rimAlpha: 0.42,
        flakeRgb: '42,152,158',
        flakeAlphaScale: 0.85,
        puffRgb: '46,162,156',
        puffAlphaScale: 0.8,
        ridgeTopRgba: 'rgba(226, 250, 248, 0.98)',
        ridgeBottomRgba: 'rgba(140, 208, 214, 0.90)',
        ridgeStrokeRgba: 'rgba(42, 152, 158, 0.38)'
      }
    },
    'sakura-drift': {
      id: 'sakura-drift',
      label: 'Sakura Drift',
      labelZh: '春櫻落英',
      particleShape: 'petal',
      dark: {
        hazeRgb: '255,178,208',
        hazeAlphaInner: 0.15,
        hazeAlphaMid: 0.06,
        speckRgb: '255,222,236',
        speckAlphaScale: 0.95,
        fernRgb: '255,194,218',
        fernAlphaScale: 0.95,
        rimRgb: '255,204,226',
        rimAlpha: 0.46,
        flakeRgb: '255,202,224',
        flakeAlphaScale: 0.95,
        puffRgb: '255,216,232',
        puffAlphaScale: 0.88,
        ridgeTopRgba: 'rgba(255, 232, 242, 0.96)',
        ridgeBottomRgba: 'rgba(244, 182, 208, 0.92)',
        ridgeStrokeRgba: 'rgba(255, 192, 218, 0.42)'
      },
      light: {
        hazeRgb: '226,112,156',
        hazeAlphaInner: 0.14,
        hazeAlphaMid: 0.055,
        speckRgb: '212,92,140',
        speckAlphaScale: 0.86,
        fernRgb: '204,84,132',
        fernAlphaScale: 0.96,
        rimRgb: '222,108,152',
        rimAlpha: 0.44,
        flakeRgb: '226,114,158',
        flakeAlphaScale: 0.88,
        puffRgb: '220,104,148',
        puffAlphaScale: 0.82,
        ridgeTopRgba: 'rgba(255, 236, 244, 0.98)',
        ridgeBottomRgba: 'rgba(242, 186, 208, 0.92)',
        ridgeStrokeRgba: 'rgba(216, 102, 146, 0.40)'
      }
    },
    'solstice-gold': {
      id: 'solstice-gold',
      label: 'Solstice Gold',
      labelZh: '暖冬星芒',
      particleShape: 'sparkle',
      dark: {
        hazeRgb: '255,214,142',
        hazeAlphaInner: 0.15,
        hazeAlphaMid: 0.06,
        speckRgb: '255,238,196',
        speckAlphaScale: 0.96,
        fernRgb: '255,224,166',
        fernAlphaScale: 0.98,
        rimRgb: '255,232,178',
        rimAlpha: 0.46,
        flakeRgb: '255,240,204',
        flakeAlphaScale: 0.95,
        puffRgb: '255,228,170',
        puffAlphaScale: 0.88,
        ridgeTopRgba: 'rgba(255, 248, 230, 0.97)',
        ridgeBottomRgba: 'rgba(238, 208, 152, 0.92)',
        ridgeStrokeRgba: 'rgba(255, 222, 160, 0.40)'
      },
      light: {
        hazeRgb: '198,142,56',
        hazeAlphaInner: 0.14,
        hazeAlphaMid: 0.055,
        speckRgb: '176,120,38',
        speckAlphaScale: 0.84,
        fernRgb: '168,112,34',
        fernAlphaScale: 0.95,
        rimRgb: '192,136,52',
        rimAlpha: 0.42,
        flakeRgb: '188,134,48',
        flakeAlphaScale: 0.84,
        puffRgb: '186,130,44',
        puffAlphaScale: 0.8,
        ridgeTopRgba: 'rgba(255, 248, 232, 0.98)',
        ridgeBottomRgba: 'rgba(232, 202, 148, 0.90)',
        ridgeStrokeRgba: 'rgba(186, 130, 44, 0.38)'
      }
    }
  });

  const DEFAULT_CONFIG = Object.freeze({
    version: 1,
    enabled: true,
    theme: 'winter-frost',
    surfaceMode: 'auto',
    frostEnabled: true,
    snowEnabled: true,
    frostIntensity: 1.0,
    snowDensity: 1.0,
    snowpackLevel: 0.35,
    followContextUsage: true,
    typingMelt: true,
    meltCharCount: 24,
    typingPuffs: true,
    submitBurst: true,
    showDismissButton: true,
    respectReducedMotion: true,
    targetScope: 'all',
    nativeBehavior: 'yield',
    injectSettingsPanel: true
  });

  function clamp01(value) {
    return value < 0 ? 0 : value > 1 ? 1 : value;
  }

  function clampRange(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return num < min ? min : num > max ? max : num;
  }

  function normalizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const theme = Object.prototype.hasOwnProperty.call(THEMES, src.theme)
      ? src.theme
      : DEFAULT_CONFIG.theme;
    const surfaceMode =
      src.surfaceMode === 'dark' || src.surfaceMode === 'light' || src.surfaceMode === 'auto'
        ? src.surfaceMode
        : DEFAULT_CONFIG.surfaceMode;
    const targetScope = src.targetScope === 'primary' ? 'primary' : 'all';
    const nativeBehavior =
      src.nativeBehavior === 'replace' || src.nativeBehavior === 'coexist' || src.nativeBehavior === 'yield'
        ? src.nativeBehavior
        : DEFAULT_CONFIG.nativeBehavior;
    return {
      version: 1,
      enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_CONFIG.enabled,
      theme,
      surfaceMode,
      frostEnabled: typeof src.frostEnabled === 'boolean' ? src.frostEnabled : DEFAULT_CONFIG.frostEnabled,
      snowEnabled: typeof src.snowEnabled === 'boolean' ? src.snowEnabled : DEFAULT_CONFIG.snowEnabled,
      frostIntensity: clampRange(src.frostIntensity, 0.1, 1.8, DEFAULT_CONFIG.frostIntensity),
      snowDensity: clampRange(src.snowDensity, 0.2, 2.0, DEFAULT_CONFIG.snowDensity),
      snowpackLevel: clampRange(src.snowpackLevel, 0, 1, DEFAULT_CONFIG.snowpackLevel),
      followContextUsage:
        typeof src.followContextUsage === 'boolean'
          ? src.followContextUsage
          : DEFAULT_CONFIG.followContextUsage,
      typingMelt: typeof src.typingMelt === 'boolean' ? src.typingMelt : DEFAULT_CONFIG.typingMelt,
      meltCharCount: Math.round(clampRange(src.meltCharCount, 6, 80, DEFAULT_CONFIG.meltCharCount)),
      typingPuffs: typeof src.typingPuffs === 'boolean' ? src.typingPuffs : DEFAULT_CONFIG.typingPuffs,
      submitBurst: typeof src.submitBurst === 'boolean' ? src.submitBurst : DEFAULT_CONFIG.submitBurst,
      showDismissButton:
        typeof src.showDismissButton === 'boolean'
          ? src.showDismissButton
          : DEFAULT_CONFIG.showDismissButton,
      respectReducedMotion:
        typeof src.respectReducedMotion === 'boolean'
          ? src.respectReducedMotion
          : DEFAULT_CONFIG.respectReducedMotion,
      targetScope,
      nativeBehavior,
      injectSettingsPanel:
        typeof src.injectSettingsPanel === 'boolean'
          ? src.injectSettingsPanel
          : DEFAULT_CONFIG.injectSettingsPanel
    };
  }

  /**
   * SplitMix32 deterministic PRNG — independent clean-room implementation.
   */
  function createRng(seed) {
    let state = (seed >>> 0) || 1;
    return function nextRandom() {
      state = (state + 0x9e3779b9) >>> 0;
      let z = state;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
    };
  }

  function computeWarmthRetention(textLength, meltCharCount = 24, typingMelt = true) {
    if (!typingMelt) return 1;
    const denom = Math.max(1, Number(meltCharCount) || 24);
    const len = Math.max(0, Number(textLength) || 0);
    return 1 - Math.min(1, len / denom) * 0.94;
  }

  function resolveThemeBundle(themeId, surface) {
    const theme = THEMES[themeId] || THEMES['winter-frost'];
    const palette = surface === 'light' ? theme.light : theme.dark;
    return { theme, palette };
  }

  function getDevicePixelRatio() {
    if (typeof window === 'undefined') return 1;
    const dpr = Number(window.devicePixelRatio);
    if (!Number.isFinite(dpr) || dpr <= 0) return 1;
    return Math.min(2, dpr);
  }

  function watchDevicePixelRatio(onChange) {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return () => {};
    }
    let disposed = false;
    let mq = null;
    const handleChange = () => {
      if (disposed) return;
      rebind();
      onChange();
    };
    const cleanup = () => {
      if (mq) {
        mq.removeEventListener?.('change', handleChange);
        mq = null;
      }
    };
    const rebind = () => {
      cleanup();
      if (disposed) return;
      const ratio = window.devicePixelRatio;
      if (typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0) {
        mq = window.matchMedia(`(resolution: ${ratio}dppx)`);
        mq?.addEventListener?.('change', handleChange);
      }
    };
    rebind();
    return () => {
      disposed = true;
      cleanup();
    };
  }

  function resizeCanvas(canvas, cssWidth, cssHeight, dpr = getDevicePixelRatio()) {
    const w = Math.max(0, cssWidth);
    const h = Math.max(0, cssHeight);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    if (canvas.style) {
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function clearCanvas(ctx, dpr) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function parseRadiusPx(computedStyle, prop, fallback = 16) {
    if (!computedStyle) return fallback;
    const val = Number.parseFloat(computedStyle[prop]);
    return Number.isFinite(val) && val >= 0 ? val : fallback;
  }

  function detectSurfaceFromElement(el) {
    if (typeof window === 'undefined' || !el) return 'dark';
    const docEl = document.documentElement;
    const body = document.body;

    // Try real computed background luminance first (works reliably alongside custom theme plugins).
    let node = el;
    for (let depth = 0; depth < 6 && node; depth++) {
      try {
        const bg = window.getComputedStyle(node).backgroundColor || '';
        const match = bg.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        if (match) {
          const alpha = match[4] !== undefined ? Number(match[4]) : 1;
          if (alpha > 0.25) {
            const r = Number(match[1]);
            const g = Number(match[2]);
            const b = Number(match[3]);
            const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
            return luminance > 0.56 ? 'light' : 'dark';
          }
        }
      } catch {
        break;
      }
      node = node.parentElement;
    }

    const themeAttr =
      (body && body.getAttribute('data-theme')) ||
      (docEl && docEl.getAttribute('data-theme')) ||
      '';
    if (/light/i.test(themeAttr)) return 'light';
    if (/dark/i.test(themeAttr)) return 'dark';
    if (docEl && docEl.classList.contains('light') && !docEl.classList.contains('dark')) {
      return 'light';
    }
    return 'dark';
  }

  function createLruCache(limit = 16) {
    const map = new Map();
    return {
      get(key) {
        if (!map.has(key)) return undefined;
        const val = map.get(key);
        map.delete(key);
        map.set(key, val);
        return val;
      },
      set(key, val) {
        if (map.has(key)) {
          map.delete(key);
        } else if (map.size >= limit) {
          const oldest = map.keys().next().value;
          if (oldest !== undefined) map.delete(oldest);
        }
        map.set(key, val);
      }
    };
  }

  // ============================================================================
  // Layer 1: Corner Ice-Crystal Frost Renderer
  // ============================================================================
  const FROST_BASE_RADIUS = 175;
  const FROST_COMBINED_SPAN = FROST_BASE_RADIUS * 1.36;

  class FrostCrystalRenderer {
    constructor() {
      this._speckCache = createLruCache(16);
      this._fernCache = createLruCache(16);
    }

    _getCornerGeometry(seed, scale, cornerRadius) {
      const speckKey = `${seed}:${scale.toFixed(3)}`;
      let specks = this._speckCache.get(speckKey);
      if (!specks) {
        const radius = FROST_BASE_RADIUS * scale;
        const rng = createRng(seed);
        const count = Math.max(40, Math.round(1300 * scale));
        specks = new Array(count);
        for (let i = 0; i < count; i++) {
          const dist = Math.pow(rng(), 1.7) * radius;
          const angle = rng() * (Math.PI * 0.5);
          const tone = rng();
          const large = rng() < 0.08;
          specks[i] = {
            x: Math.cos(angle) * dist,
            y: Math.sin(angle) * dist,
            dist,
            baseAlpha: 0.05 + tone * 0.3,
            size: large ? 1.4 : 0.8
          };
        }
        this._speckCache.set(speckKey, specks);
      }

      const fernKey = `${speckKey}:${cornerRadius.toFixed(1)}`;
      let ferns = this._fernCache.get(fernKey);
      if (!ferns) {
        const rng = createRng(seed + 137);
        const anchors = [];
        const horizontalReach = 152 * scale;
        const verticalReach = 86 * scale + 12;

        for (let x = Math.max(0, cornerRadius - 2); x < horizontalReach; x += 9 + rng() * 7) {
          anchors.push({
            x,
            y: 0,
            angle: Math.PI * 0.5 + (rng() - 0.5) * 0.86,
            dist: x
          });
        }
        for (let y = Math.max(0, cornerRadius - 2); y < verticalReach; y += 9 + rng() * 7) {
          anchors.push({
            x: 0,
            y,
            angle: (rng() - 0.5) * 0.86,
            dist: y * 1.65
          });
        }
        for (let k = 0; k < 2; k++) {
          const arcAngle = Math.PI + ((k + 0.5) / 2) * (Math.PI * 0.5);
          anchors.push({
            x: cornerRadius + Math.cos(arcAngle) * cornerRadius,
            y: cornerRadius + Math.sin(arcAngle) * cornerRadius,
            angle: arcAngle + Math.PI + (rng() - 0.5) * 0.38,
            dist: 28 * scale
          });
        }

        ferns = anchors.map((item, idx) => {
          const nearness = 1 - clamp01(item.dist / Math.max(1, horizontalReach));
          const length =
            (5.5 + 24 * Math.pow(nearness, 1.28)) * Math.sqrt(Math.max(0.05, scale)) * (0.62 + rng() * 0.68);
          return {
            seed: seed * 17 + idx * 97 + 11,
            x: item.x,
            y: item.y,
            angle: item.angle,
            length,
            nearness,
            baseAlpha: 0.1 + 0.3 * nearness
          };
        });
        this._fernCache.set(fernKey, ferns);
      }

      return { specks, ferns };
    }

    _drawFernBranch(ctx, seed, startX, startY, angle, length, depth, alpha, progress) {
      if (progress <= 0 || length < 2.5) return;
      const rng = createRng(seed);
      const segments = Math.max(3, Math.round(length / 4.6));
      const stepLen = length / segments;
      let cx = startX;
      let cy = startY;
      let heading = angle;

      for (let i = 1; i <= segments; i++) {
        heading += (rng() - 0.5) * 0.15;
        const fracEnd = i / segments;
        const fracStart = (i - 1) / segments;
        const jitterA = rng();
        const jitterB = rng();
        const nx = cx + Math.cos(heading) * stepLen;
        const ny = cy + Math.sin(heading) * stepLen;

        if (fracStart < progress) {
          const segProgress = clamp01((progress - fracStart) * segments);
          ctx.globalAlpha = clamp01(alpha * (1 - fracEnd * 0.68));
          ctx.lineWidth = Math.max(0.45, (1.05 - depth * 0.28) * (1 - fracEnd * 0.44));
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + (nx - cx) * segProgress, cy + (ny - cy) * segProgress);
          ctx.stroke();

          if ((depth < 1 || (depth < 2 && length > 13)) && i < segments && segProgress >= 1) {
            const branchLen = length * 0.36 * (1 - fracEnd * 0.78) * (0.72 + jitterA * 0.56);
            const branchProgress = clamp01(((progress - fracEnd) / (1 - fracEnd + 0.001)) * 1.15);
            const childSeed = ((seed * 33 + i * 19) >>> 0) % 2147483000;
            this._drawFernBranch(ctx, childSeed + 1, nx, ny, heading + 0.94, branchLen, depth + 1, alpha * 0.8, branchProgress);
            this._drawFernBranch(
              ctx,
              childSeed + 2,
              nx,
              ny,
              heading - 0.94,
              branchLen * (0.62 + jitterB * 0.56),
              depth + 1,
              alpha * 0.8,
              branchProgress
            );
          }
        }
        cx = nx;
        cy = ny;
      }
    }

    _drawCorner(ctx, originX, originY, flipX, flipY, scale, seed, growth, cornerRadius, palette, intensity) {
      const reach = FROST_BASE_RADIUS * scale * (0.25 + 0.75 * growth);
      if (reach <= 1) return;

      const clampedRadius = Math.max(1, Math.min(cornerRadius, reach));
      const { specks, ferns } = this._getCornerGeometry(seed, scale, clampedRadius);

      ctx.save();
      ctx.translate(originX, originY);
      ctx.scale(flipX, flipY);

      // 1. Soft radial frost haze
      const hazeGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
      hazeGrad.addColorStop(0, `rgba(${palette.hazeRgb}, ${clamp01(palette.hazeAlphaInner * growth * intensity)})`);
      hazeGrad.addColorStop(0.45, `rgba(${palette.hazeRgb}, ${clamp01(palette.hazeAlphaMid * growth * intensity)})`);
      hazeGrad.addColorStop(1, `rgba(${palette.hazeRgb}, 0)`);
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, 0, reach, reach);

      // 2. Bucketed crystalline ice specks
      const maxSpeckAlpha = 0.36 * palette.speckAlphaScale * growth * intensity;
      if (maxSpeckAlpha > 0.002) {
        const buckets = Array.from({ length: 8 }, () => []);
        for (let i = 0; i < specks.length; i++) {
          const sp = specks[i];
          if (sp.dist > reach) continue;
          const alpha = (1 - sp.dist / reach) * sp.baseAlpha * palette.speckAlphaScale * growth * intensity;
          const idx = Math.min(7, Math.max(0, Math.floor((alpha / maxSpeckAlpha) * 8)));
          buckets[idx].push(sp);
        }
        ctx.fillStyle = `rgb(${palette.speckRgb})`;
        for (let b = 0; b < 8; b++) {
          const list = buckets[b];
          if (list.length === 0) continue;
          ctx.globalAlpha = clamp01(((b + 0.5) / 8) * maxSpeckAlpha);
          for (let j = 0; j < list.length; j++) {
            const sp = list[j];
            ctx.fillRect(sp.x, sp.y, sp.size, sp.size);
          }
        }
      }

      // 3. Recursive branching frost ferns
      ctx.strokeStyle = `rgb(${palette.fernRgb})`;
      const fernAlphaMul = palette.fernAlphaScale * Math.min(1.4, intensity);
      for (let i = 0; i < ferns.length; i++) {
        const f = ferns[i];
        const fernProgress = clamp01(growth * 1.72 - (1 - f.nearness) * 0.72);
        this._drawFernBranch(
          ctx,
          f.seed,
          f.x,
          f.y,
          f.angle,
          f.length,
          0,
          f.baseAlpha * fernAlphaMul,
          fernProgress
        );
      }

      // 4. Crisp glowing ice rim following card corner radius
      ctx.globalAlpha = 1;
      const rimGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, reach * 0.9);
      rimGrad.addColorStop(0, `rgba(${palette.rimRgb}, ${clamp01(palette.rimAlpha * growth * intensity)})`);
      rimGrad.addColorStop(1, `rgba(${palette.rimRgb}, 0)`);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(reach, 0.5);
      ctx.lineTo(clampedRadius, 0.5);
      ctx.arc(clampedRadius, clampedRadius, Math.max(0.5, clampedRadius - 0.5), -Math.PI * 0.5, Math.PI, true);
      ctx.lineTo(0.5, reach);
      ctx.stroke();

      ctx.restore();
    }

    render({ ctx, width, height, growth, topRightRadius = 18, bottomLeftRadius = 18, palette, intensity = 1.0 }) {
      ctx.clearRect(0, 0, width, height);
      if (growth < 0.01 || width <= 0 || height <= 0 || intensity <= 0.01) return;
      const baseScale = Math.min(1, (width * 0.92) / FROST_COMBINED_SPAN);
      if (baseScale <= 0) return;

      // Primary frost bloom at top-right corner
      this._drawCorner(ctx, width, 0, -1, 1, baseScale, 101, growth, topRightRadius, palette, intensity);
      // Secondary subtle frost bloom at bottom-left corner (36% scale matching original balance)
      this._drawCorner(ctx, 0, height, 1, -1, baseScale * 0.36, 307, growth, bottomLeftRadius, palette, intensity);
    }
  }

  // ============================================================================
  // Layer 2: Falling Snow & Interactive Snow Ridge Simulation
  // ============================================================================
  const MAX_FLAKE_POOL = 88;
  const RIDGE_MOUND_EXTRA_PX = 2.4;

  class SnowRidgeSimulation {
    constructor(seed = 42) {
      this._rng = createRng(seed);
      this._flakes = [];
      this._puffs = [];
      this._canvasW = 0;
      this._canvasH = 0;
      this._deck = { x: 0, y: 0, width: 0, cornerRadiusPx: 20 };
      this._snowpack = 0.35;
      this._density = 1.0;
      this._cornerRadius = 20;
      this._edgeInset = 12;
      this._currentRidge = new Float32Array(0);
      this._targetRidge = new Float32Array(0);
      this._cornerCurve = new Float32Array(0);
      this._ridgeDirty = true;
      this._cachedPath = null;
      this._cachedGrad = null;
      this._cachedGradCtx = null;
      this._cachedGradPalette = null;
      this._cachedGradY = -1;
    }

    _spawnFlake(flake, fromTop) {
      const rng = this._rng;
      flake.x = rng() * Math.max(1, this._canvasW);
      flake.y = fromTop ? -4 : rng() * Math.max(1, this._deck.y);
      flake.vy = 13 + rng() * 16;
      flake.radius = 0.65 + rng() * 1.05;
      flake.alpha = 0.36 + rng() * 0.5;
      flake.swayFreq = 0.6 + rng() * 1.25;
      flake.phase = rng() * Math.PI * 2;
      flake.spin = (rng() - 0.5) * 2.4;
      flake.rot = rng() * Math.PI * 2;
      return flake;
    }

    _recomputeBaseRidge(length) {
      const baseHeight = 3.2 + 8.8 * Math.pow(clamp01(this._snowpack), 1.8);
      const inset = this._edgeInset;
      for (let i = 0; i < length; i++) {
        const edgeDist = Math.min(i, length - 1 - i);
        const taper = clamp01((edgeDist - inset) / 22);
        const undulation =
          0.72 +
          0.16 * Math.sin(i * 0.044 + 1.1) +
          0.08 * Math.sin(i * 0.128 + 3.8) +
          0.04 * Math.sin(i * 0.305 + 0.5);
        this._targetRidge[i] = Math.max(0.25, baseHeight * undulation) * taper;
      }
    }

    resize(canvasW, canvasH, deck) {
      this._canvasW = canvasW;
      this._canvasH = canvasH;
      this._deck = {
        x: deck.x,
        y: deck.y,
        width: deck.width,
        cornerRadiusPx: deck.cornerRadiusPx ?? 20
      };
      const nextRadius = Math.max(0, Number(this._deck.cornerRadiusPx) || 0);
      const radiusChanged = nextRadius !== this._cornerRadius;
      this._cornerRadius = nextRadius;
      this._edgeInset = Math.min(16, Math.max(8, Math.round(this._cornerRadius * 0.62)));

      const widthInt = Math.max(2, Math.round(this._deck.width));
      if (widthInt !== this._currentRidge.length || radiusChanged) {
        this._currentRidge = new Float32Array(widthInt);
        this._targetRidge = new Float32Array(widthInt);
        this._cornerCurve = new Float32Array(widthInt);
        this._recomputeBaseRidge(widthInt);

        for (let i = 0; i < widthInt; i++) {
          this._currentRidge[i] = this._targetRidge[i];
          const distFromEdge = Math.min(i, widthInt - 1 - i);
          if (distFromEdge >= this._cornerRadius || this._cornerRadius <= 0) {
            this._cornerCurve[i] = 0;
          } else {
            const dx = this._cornerRadius - distFromEdge;
            this._cornerCurve[i] =
              this._cornerRadius - Math.sqrt(Math.max(0, this._cornerRadius * this._cornerRadius - dx * dx));
          }
        }
        this._ridgeDirty = true;
      }

      if (this._flakes.length === 0 && canvasW > 0 && canvasH > 0) {
        for (let i = 0; i < MAX_FLAKE_POOL; i++) {
          this._flakes.push(this._spawnFlake({}, false));
        }
      }
    }

    setDensity(density) {
      this._density = clampRange(density, 0.2, 2.0, 1.0);
    }

    setSnowpack(fraction, options = {}) {
      const next = clamp01(fraction);
      const prev = this._snowpack;
      const shouldAvalanche = Boolean(options.compacted) || prev - next >= 0.15;
      this._snowpack = next;
      const len = this._currentRidge.length;
      if (len === 0) return;

      this._recomputeBaseRidge(len);
      if (options.snap) {
        for (let i = 0; i < len; i++) {
          this._currentRidge[i] = this._targetRidge[i];
        }
        this._ridgeDirty = true;
      } else if (shouldAvalanche) {
        this.triggerPuff(28, 0.15, true);
      }
    }

    triggerPuff(count, retention = 0.74, collapseBase = false) {
      const len = this._currentRidge.length;
      if (len <= 24) return;
      for (let i = 0; i < len; i++) {
        if (collapseBase) {
          this._currentRidge[i] *= retention;
        } else {
          const base = this._targetRidge[i];
          if (this._currentRidge[i] > base) {
            this._currentRidge[i] = base + (this._currentRidge[i] - base) * retention;
          }
        }
      }
      this._ridgeDirty = true;

      const rng = this._rng;
      for (let i = 0; i < count; i++) {
        const idx = 12 + Math.floor(rng() * (len - 24));
        this._puffs.push({
          x: this._deck.x + idx,
          y: this._deck.y + this._cornerCurve[idx] - this._currentRidge[idx] - 1,
          vx: (rng() - 0.5) * 48,
          vy: -(9 + rng() * 30),
          life: 0,
          maxLife: 0.68 + rng() * 0.62,
          radius: 0.7 + rng() * 0.95,
          rot: rng() * Math.PI * 2,
          spin: (rng() - 0.5) * 4
        });
      }
    }

    clearPuffs() {
      this._puffs.length = 0;
    }

    hasActivePuffs() {
      return this._puffs.length > 0;
    }

    getRidgeSample() {
      return this._currentRidge;
    }

    _drawParticle(ctx, shape, x, y, radius, rot) {
      if (shape === 'petal') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 1.9, radius * 1.05, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      if (shape === 'sparkle' && radius >= 1.05) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot * 0.5);
        const arm = radius * 1.85;
        const inner = radius * 0.42;
        ctx.beginPath();
        ctx.moveTo(0, -arm);
        ctx.lineTo(inner, -inner);
        ctx.lineTo(arm, 0);
        ctx.lineTo(inner, inner);
        ctx.lineTo(0, arm);
        ctx.lineTo(-inner, inner);
        ctx.lineTo(-arm, 0);
        ctx.lineTo(-inner, -inner);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        return;
      }
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    _buildRidgePath(ctx, len) {
      const inset = this._edgeInset;
      const deckX = this._deck.x;
      const deckY = this._deck.y;

      if (typeof Path2D === 'function') {
        const path = new Path2D();
        path.moveTo(deckX + inset, deckY + this._cornerCurve[inset] + 0.6);
        for (let i = inset; i < len - inset; i++) {
          path.lineTo(deckX + i, deckY + this._cornerCurve[i] - this._currentRidge[i]);
        }
        for (let i = len - inset - 1; i >= inset; i--) {
          path.lineTo(deckX + i, deckY + this._cornerCurve[i] + 0.6);
        }
        path.closePath();
        return path;
      }

      // Fallback for headless/mock 2D contexts without global Path2D
      ctx.beginPath();
      ctx.moveTo(deckX + inset, deckY + this._cornerCurve[inset] + 0.6);
      for (let i = inset; i < len - inset; i++) {
        ctx.lineTo(deckX + i, deckY + this._cornerCurve[i] - this._currentRidge[i]);
      }
      for (let i = len - inset - 1; i >= inset; i--) {
        ctx.lineTo(deckX + i, deckY + this._cornerCurve[i] + 0.6);
      }
      ctx.closePath();
      return null;
    }

    stepAndDraw(ctx, timeSec, dtSec, palette, particleShape = 'flake') {
      const len = this._currentRidge.length;
      ctx.clearRect(0, 0, this._canvasW, this._canvasH);
      if (this._canvasW <= 0 || this._canvasH <= 0 || len <= this._edgeInset * 2) return;

      const inset = this._edgeInset;
      const deckX = this._deck.x;
      const deckY = this._deck.y;

      if (dtSec > 0) {
        // 1. Gently relax ridge back toward target bounds
        const settleRate = Math.min(1, dtSec * 4.0);
        let modified = false;
        for (let i = inset; i < len - inset; i++) {
          const base = this._targetRidge[i];
          const taper = clamp01((Math.min(i, len - 1 - i) - inset) / 22);
          const cap = base + RIDGE_MOUND_EXTRA_PX * taper;
          if (this._currentRidge[i] < base - 0.02) {
            this._currentRidge[i] += (base - this._currentRidge[i]) * settleRate;
            modified = true;
          } else if (this._currentRidge[i] > cap + 0.02) {
            this._currentRidge[i] += (cap - this._currentRidge[i]) * settleRate;
            modified = true;
          }
        }
        if (modified) this._ridgeDirty = true;

        // 2. Step and draw active falling particles
        const baseCount = 20 + 24 * Math.pow(clamp01(this._snowpack), 1.5);
        const activeCount = Math.min(this._flakes.length, Math.max(4, Math.round(baseCount * this._density)));
        ctx.fillStyle = `rgb(${palette.flakeRgb})`;

        for (let i = 0; i < activeCount; i++) {
          const fl = this._flakes[i];
          const prevY = fl.y;
          fl.y += fl.vy * dtSec;
          fl.x += Math.sin(timeSec * fl.swayFreq + fl.phase) * 7.5 * dtSec;
          fl.rot += fl.spin * dtSec;

          const col = Math.round(fl.x - deckX);
          if (col > 8 && col < len - 8) {
            const surfaceY = deckY + this._cornerCurve[col] - this._currentRidge[col];
            if (prevY < surfaceY && fl.y >= surfaceY) {
              let moundGrew = false;
              for (let dx = -5; dx <= 5; dx++) {
                const idx = col + dx;
                if (idx >= 0 && idx < len) {
                  const taper = clamp01((Math.min(idx, len - 1 - idx) - inset) / 22);
                  const maxH = this._targetRidge[idx] + RIDGE_MOUND_EXTRA_PX * taper;
                  const deposit = 0.3 * fl.radius * Math.exp(-(dx * dx) / 8);
                  const nextH = Math.min(maxH, this._currentRidge[idx] + deposit);
                  if (nextH > this._currentRidge[idx]) {
                    this._currentRidge[idx] = nextH;
                    moundGrew = true;
                  }
                }
              }
              if (moundGrew) this._ridgeDirty = true;
              this._spawnFlake(fl, true);
              continue;
            }
          }

          if (fl.y > this._canvasH + 4) {
            this._spawnFlake(fl, true);
          }

          const fadeTop = clamp01(fl.y / 22);
          const fadeBottom = fl.y > deckY + 4 ? clamp01(1 - (fl.y - (deckY + 4)) / 18) : 1;
          const alpha = fl.alpha * palette.flakeAlphaScale * fadeTop * fadeBottom;
          if (alpha > 0.01) {
            ctx.globalAlpha = clamp01(alpha);
            this._drawParticle(ctx, particleShape, fl.x, fl.y, fl.radius, fl.rot);
          }
        }
      }

      // 3. Step and draw typing / burst puff particles
      if (dtSec > 0 && this._puffs.length > 0) {
        ctx.fillStyle = `rgb(${palette.puffRgb})`;
        for (let i = this._puffs.length - 1; i >= 0; i--) {
          const pf = this._puffs[i];
          pf.life += dtSec;
          if (pf.life >= pf.maxLife) {
            this._puffs.splice(i, 1);
            continue;
          }
          pf.vy += 72 * dtSec;
          pf.x += pf.vx * dtSec;
          pf.y += pf.vy * dtSec;
          pf.rot += pf.spin * dtSec;
          ctx.globalAlpha = clamp01(palette.puffAlphaScale * (1 - pf.life / pf.maxLife));
          this._drawParticle(ctx, particleShape, pf.x, pf.y, pf.radius, pf.rot);
        }
      }

      // 4. Render snow ridge silhouette
      ctx.globalAlpha = 1;
      if (
        !this._cachedGrad ||
        this._cachedGradCtx !== ctx ||
        this._cachedGradPalette !== palette ||
        this._cachedGradY !== deckY
      ) {
        const grad = ctx.createLinearGradient(0, deckY - 14.5, 0, deckY + 3);
        grad.addColorStop(0, palette.ridgeTopRgba);
        grad.addColorStop(1, palette.ridgeBottomRgba);
        this._cachedGrad = grad;
        this._cachedGradCtx = ctx;
        this._cachedGradPalette = palette;
        this._cachedGradY = deckY;
      }

      ctx.fillStyle = this._cachedGrad;
      if (typeof Path2D === 'function') {
        if (this._ridgeDirty || !this._cachedPath) {
          this._cachedPath = this._buildRidgePath(ctx, len);
          this._ridgeDirty = false;
        }
        ctx.fill(this._cachedPath);
        if (palette.ridgeStrokeRgba) {
          ctx.strokeStyle = palette.ridgeStrokeRgba;
          ctx.lineWidth = 0.75;
          ctx.stroke(this._cachedPath);
        }
      } else {
        this._buildRidgePath(ctx, len);
        ctx.fill();
        if (palette.ridgeStrokeRgba) {
          ctx.strokeStyle = palette.ridgeStrokeRgba;
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
        this._ridgeDirty = false;
      }
    }
  }

  // ============================================================================
  // High-Level DOM Attachment Controller
  // ============================================================================
  function readInputLength(inputEl) {
    if (!inputEl) return 0;
    if (typeof inputEl.value === 'string') {
      return inputEl.value.trim().length;
    }
    const text = (inputEl.innerText || inputEl.textContent || '').replace(/\u200b/g, '').trim();
    return text.length;
  }

  function prefersReducedMotionNow() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }

  function attachHolidayFrost({
    outerEl,
    cardEl,
    inputEl = null,
    config: initialConfig = {},
    onDismiss = null,
    onOpenSettings = null,
    getContextFraction = null,
    getSurfaceMode = null,
    ridgeTopGap = 0
  }) {
    if (!outerEl || !cardEl) {
      throw new Error('attachHolidayFrost requires outerEl and cardEl');
    }

    let config = normalizeConfig(initialConfig);
    let disposed = false;
    let currentSurface = 'dark';
    let reducedMotion = config.respectReducedMotion && prefersReducedMotionNow();

    // Ensure proper positioning context without clobbering existing inline styles
    const outerStyle = window.getComputedStyle(outerEl);
    const prevOuterPos = outerEl.style.position;
    let forcedOuterPos = false;
    if (outerStyle.position === 'static') {
      outerEl.style.position = 'relative';
      forcedOuterPos = true;
    }

    const cardStyle = window.getComputedStyle(cardEl);
    const prevCardPos = cardEl.style.position;
    const prevCardZ = cardEl.style.zIndex;
    let forcedCardStacking = false;
    if (cardStyle.position === 'static' || cardStyle.zIndex === 'auto') {
      if (cardStyle.position === 'static') cardEl.style.position = 'relative';
      if (cardStyle.zIndex === 'auto') cardEl.style.zIndex = '1';
      forcedCardStacking = true;
    }

    // --- Layer 1 DOM: Frost inside card stacking context (z-index: -1 sits above card bg, below content) ---
    const frostWrap = document.createElement('div');
    frostWrap.setAttribute('aria-hidden', 'true');
    frostWrap.setAttribute('data-ag-hf-role', 'frost');
    frostWrap.style.cssText =
      'pointer-events:none;position:absolute;inset:0;z-index:-1;overflow:hidden;border-radius:inherit;';
    const frostCanvas = document.createElement('canvas');
    frostCanvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;';
    frostWrap.appendChild(frostCanvas);
    cardEl.insertBefore(frostWrap, cardEl.firstChild);

    // --- Layer 2 DOM: Snow above composer ---
    const snowWrap = document.createElement('div');
    snowWrap.setAttribute('data-ag-hf-role', 'snow');
    snowWrap.style.cssText =
      'pointer-events:none;position:absolute;inset:0;z-index:2;contain:layout;overflow:visible;';
    const snowCanvas = document.createElement('canvas');
    snowCanvas.setAttribute('aria-hidden', 'true');
    snowCanvas.style.cssText = 'position:absolute;display:block;pointer-events:none;';
    snowWrap.appendChild(snowCanvas);

    // Hover dismiss / quick-toggle pill
    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.setAttribute('data-ag-hf-role', 'dismiss');
    dismissBtn.setAttribute('aria-label', 'Hide Seasonal Frost');
    dismissBtn.title = 'Hide Seasonal Frost (Right-click snow ridge for settings)';
    dismissBtn.textContent = '×';
    dismissBtn.style.cssText = [
      'position:absolute',
      'right:-10px',
      'top:-92px',
      'z-index:3',
      'width:20px',
      'height:20px',
      'border-radius:9999px',
      'border:1px solid rgba(148,163,184,0.35)',
      'background:rgba(24,28,36,0.85)',
      'color:rgba(226,232,240,0.9)',
      'font-size:13px',
      'line-height:1',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'cursor:pointer',
      'opacity:0',
      'pointer-events:none',
      'transition:opacity 150ms ease,transform 150ms ease',
      'padding:0'
    ].join(';');
    snowWrap.appendChild(dismissBtn);

    // Right-click snow ridge hitbox (optional quick settings / hide)
    const ridgeHit = document.createElement('div');
    ridgeHit.setAttribute('data-ag-hf-role', 'ridge-hit');
    ridgeHit.title = 'Seasonal Frost — Right-click to configure or hide';
    ridgeHit.style.cssText =
      'position:absolute;left:16px;right:16px;height:10px;top:-8px;pointer-events:auto;background:transparent;';
    snowWrap.appendChild(ridgeHit);

    outerEl.insertBefore(snowWrap, outerEl.firstChild);

    // State
    const frostRenderer = new FrostCrystalRenderer();
    const snowSim = new SnowRidgeSimulation(42);

    let frostCtx = null;
    let frostW = 0;
    let frostH = 0;
    let frostDpr = getDevicePixelRatio();
    let trRadius = 18;
    let blRadius = 18;
    let textLen = readInputLength(inputEl);
    let targetGrowth = computeWarmthRetention(textLen, config.meltCharCount, config.typingMelt);
    let currentGrowth = reducedMotion ? 1 : 0;
    let frostRaf = 0;
    let frostLastTs = 0;

    let snowCtx = null;
    let snowDpr = getDevicePixelRatio();
    let snowLastWidth = 0;
    let snowRaf = 0;
    let snowTimer = null;
    let snowLastTs = 0;
    let isIntersecting = true;
    let lastPuffAt = 0;
    let hoverRaf = 0;
    let pointerX = -1;
    let pointerY = -1;

    function resolveSurface() {
      if (config.surfaceMode === 'dark' || config.surfaceMode === 'light') {
        return config.surfaceMode;
      }
      if (typeof getSurfaceMode === 'function') {
        const res = getSurfaceMode();
        if (res === 'dark' || res === 'light') return res;
      }
      return detectSurfaceFromElement(cardEl);
    }

    function getActiveBundle() {
      return resolveThemeBundle(config.theme, currentSurface);
    }

    function applyVisibility() {
      const showAll = config.enabled;
      frostWrap.style.display = showAll && config.frostEnabled ? '' : 'none';
      snowWrap.style.display = showAll && config.snowEnabled ? '' : 'none';
      dismissBtn.style.display = showAll && config.showDismissButton ? 'flex' : 'none';
    }

    function drawFrostFrame() {
      if (disposed || !config.enabled || !config.frostEnabled || frostW <= 0 || frostH <= 0) return;
      const nextDpr = getDevicePixelRatio();
      if (nextDpr !== frostDpr) {
        frostDpr = nextDpr;
        frostCtx = resizeCanvas(frostCanvas, frostW, frostH, frostDpr);
      }
      if (!frostCtx) return;
      clearCanvas(frostCtx, frostDpr);
      const { palette } = getActiveBundle();
      frostRenderer.render({
        ctx: frostCtx,
        width: frostW,
        height: frostH,
        growth: reducedMotion ? 1 : currentGrowth,
        topRightRadius: trRadius,
        bottomLeftRadius: blRadius,
        palette,
        intensity: config.frostIntensity
      });
    }

    function stopFrostLoop() {
      if (frostRaf) {
        window.cancelAnimationFrame(frostRaf);
        frostRaf = 0;
      }
      frostLastTs = 0;
    }

    function stepFrost(ts) {
      frostRaf = 0;
      if (disposed || document.hidden || !config.enabled || !config.frostEnabled) {
        frostLastTs = 0;
        return;
      }
      const dt = frostLastTs > 0 ? Math.min(0.05, (ts - frostLastTs) / 1000) : 0.016;
      frostLastTs = ts;
      const diff = targetGrowth - currentGrowth;
      if (Math.abs(diff) > 0.003) {
        const rate = diff > 0 ? 1.1 : 3.4;
        currentGrowth += diff * Math.min(1, dt * rate);
        drawFrostFrame();
        frostRaf = window.requestAnimationFrame(stepFrost);
      } else {
        if (currentGrowth !== targetGrowth) {
          currentGrowth = targetGrowth;
          drawFrostFrame();
        }
        frostLastTs = 0;
      }
    }

    function scheduleFrostAnim() {
      if (disposed || reducedMotion || document.hidden || !config.enabled || !config.frostEnabled) return;
      if (!frostRaf && Math.abs(targetGrowth - currentGrowth) > 0.003) {
        frostLastTs = 0;
        frostRaf = window.requestAnimationFrame(stepFrost);
      }
    }

    function syncFrostLayout() {
      const w = frostWrap.clientWidth || cardEl.clientWidth;
      const h = frostWrap.clientHeight || cardEl.clientHeight;
      if (w <= 0 || h <= 0) return;
      const cs = window.getComputedStyle(cardEl);
      trRadius = parseRadiusPx(cs, 'borderTopRightRadius', 18);
      blRadius = parseRadiusPx(cs, 'borderBottomLeftRadius', 18);
      frostW = w;
      frostH = h;
      frostDpr = getDevicePixelRatio();
      frostCtx = resizeCanvas(frostCanvas, w, h, frostDpr);
      if (reducedMotion) {
        frostCanvas.style.transition = 'opacity 220ms ease';
        frostCanvas.style.opacity = targetGrowth.toFixed(3);
      } else {
        frostCanvas.style.transition = '';
        frostCanvas.style.opacity = '1';
      }
      drawFrostFrame();
      scheduleFrostAnim();
    }

    function stopSnowLoop() {
      if (snowRaf) {
        window.cancelAnimationFrame(snowRaf);
        snowRaf = 0;
      }
      if (snowTimer !== null) {
        window.clearTimeout(snowTimer);
        snowTimer = null;
      }
      snowLastTs = 0;
    }

    function drawStaticSnow() {
      if (disposed || !config.enabled || !config.snowEnabled || !snowCtx) return;
      const nextDpr = getDevicePixelRatio();
      if (nextDpr !== snowDpr) syncSnowLayout(true);
      if (!snowCtx) return;
      clearCanvas(snowCtx, snowDpr);
      const { theme, palette } = getActiveBundle();
      snowSim.stepAndDraw(snowCtx, 0, 0, palette, theme.particleShape);
    }

    function scheduleSnowNext() {
      if (disposed || reducedMotion || !isIntersecting || document.hidden || !config.enabled || !config.snowEnabled) {
        return;
      }
      if (snowSim.hasActivePuffs()) {
        if (snowTimer !== null) {
          window.clearTimeout(snowTimer);
          snowTimer = null;
        }
        if (!snowRaf) {
          snowRaf = window.requestAnimationFrame(stepSnow);
        }
      } else if (!snowRaf && snowTimer === null) {
        // Gentle ~15fps cadence during quiet falling snow, ramps to 60fps during interactive puffs!
        snowTimer = window.setTimeout(() => {
          snowTimer = null;
          if (!disposed && !reducedMotion && isIntersecting && !document.hidden && config.enabled && config.snowEnabled) {
            if (!snowRaf) snowRaf = window.requestAnimationFrame(stepSnow);
          } else {
            snowLastTs = 0;
          }
        }, 55);
      }
    }

    function stepSnow(ts) {
      snowRaf = 0;
      if (disposed || reducedMotion || !isIntersecting || document.hidden || !config.enabled || !config.snowEnabled) {
        snowLastTs = 0;
        return;
      }
      const dt = snowLastTs > 0 ? Math.min(0.1, (ts - snowLastTs) / 1000) : 0.016;
      snowLastTs = ts;
      if (getDevicePixelRatio() !== snowDpr) {
        syncSnowLayout(true);
      }
      if (snowCtx) {
        clearCanvas(snowCtx, snowDpr);
        const { theme, palette } = getActiveBundle();
        snowSim.stepAndDraw(snowCtx, ts / 1000, dt, palette, theme.particleShape);
      }
      scheduleSnowNext();
    }

    function startSnowLoop() {
      if (disposed || reducedMotion || !isIntersecting || document.hidden || !config.enabled || !config.snowEnabled) {
        return;
      }
      if (!snowRaf && snowTimer === null) {
        snowLastTs = 0;
        snowRaf = window.requestAnimationFrame(stepSnow);
      }
    }

    function computeGap() {
      if (typeof ridgeTopGap === 'function') return Number(ridgeTopGap(outerEl, cardEl)) || 0;
      return Number(ridgeTopGap) || 0;
    }

    function syncSnowLayout(force = false) {
      const width = snowWrap.clientWidth || outerEl.clientWidth;
      if (width <= 0) return false;
      const dpr = getDevicePixelRatio();
      const gap = computeGap();
      if (!force && width === snowLastWidth && dpr === snowDpr) return false;

      snowLastWidth = width;
      snowDpr = dpr;
      const csOuter = window.getComputedStyle(outerEl);
      const csCard = window.getComputedStyle(cardEl);
      const outerRadius = parseRadiusPx(csOuter, 'borderTopLeftRadius', 0);
      const cardRadius = parseRadiusPx(csCard, 'borderTopLeftRadius', 18);
      const topLeftRadius = (outerRadius > 0 ? outerRadius : cardRadius) + gap;
      const canvasW = width + 32;
      const canvasH = 124;

      snowCanvas.style.left = '-16px';
      snowCanvas.style.top = `${-gap - 96}px`;
      ridgeHit.style.top = `${-gap - 4}px`;
      dismissBtn.style.top = `${-(gap + 96) + 6}px`;

      snowCtx = resizeCanvas(snowCanvas, canvasW, canvasH, dpr);
      snowSim.resize(canvasW, canvasH, {
        x: 16 - gap,
        y: 96,
        width: width + gap * 2,
        cornerRadiusPx: topLeftRadius
      });
      return true;
    }

    function syncContextSnowpack(snap = false) {
      let level = config.snowpackLevel;
      if (config.followContextUsage && typeof getContextFraction === 'function') {
        const external = getContextFraction();
        if (typeof external === 'number' && Number.isFinite(external)) {
          level = clamp01(external);
        }
      }
      snowSim.setSnowpack(level, { snap: snap || reducedMotion || document.hidden || !isIntersecting });
    }

    function setDismissVisible(visible) {
      if (!config.showDismissButton || !config.enabled) {
        dismissBtn.style.opacity = '0';
        dismissBtn.style.pointerEvents = 'none';
        return;
      }
      dismissBtn.style.opacity = visible ? '1' : '0';
      dismissBtn.style.pointerEvents = visible ? 'auto' : 'none';
    }

    function handleTextLengthChange(nextLen) {
      const normalized = Math.max(0, Number(nextLen) || 0);
      if (normalized === textLen) return;
      const prevLen = textLen;
      textLen = normalized;
      setDismissVisible(false);

      // Update frost warmth melt
      const nextTarget = computeWarmthRetention(textLen, config.meltCharCount, config.typingMelt);
      if (nextTarget !== targetGrowth) {
        targetGrowth = nextTarget;
        if (reducedMotion) {
          frostCanvas.style.opacity = targetGrowth.toFixed(3);
        } else {
          scheduleFrostAnim();
        }
      }

      // Trigger interactive snow puffs / submit burst
      if (!reducedMotion && !document.hidden && isIntersecting && config.enabled && config.snowEnabled) {
        const now = performance.now();
        if (textLen === 0 && prevLen >= 2 && config.submitBurst) {
          snowSim.triggerPuff(22, 0.04, false);
          scheduleSnowNext();
        } else if (textLen > 0 && config.typingPuffs && now - lastPuffAt > 90) {
          lastPuffAt = now;
          snowSim.triggerPuff(5, 0.74, false);
          scheduleSnowNext();
        }
      }
    }

    function refreshAll(forceLayout = false) {
      if (disposed) return;
      currentSurface = resolveSurface();
      reducedMotion = config.respectReducedMotion && prefersReducedMotionNow();
      snowSim.setDensity(config.snowDensity);
      applyVisibility();

      // Adapt dismiss button tone to light/dark surface
      if (currentSurface === 'light') {
        dismissBtn.style.background = 'rgba(255,255,255,0.92)';
        dismissBtn.style.color = 'rgba(51,65,85,0.9)';
        dismissBtn.style.borderColor = 'rgba(148,163,184,0.5)';
      } else {
        dismissBtn.style.background = 'rgba(24,28,36,0.88)';
        dismissBtn.style.color = 'rgba(226,232,240,0.92)';
        dismissBtn.style.borderColor = 'rgba(148,163,184,0.35)';
      }

      targetGrowth = computeWarmthRetention(textLen, config.meltCharCount, config.typingMelt);
      if (config.enabled && config.frostEnabled) {
        if (forceLayout || frostW === 0) {
          syncFrostLayout();
        } else {
          drawFrostFrame();
          scheduleFrostAnim();
        }
      } else {
        stopFrostLoop();
      }

      if (config.enabled && config.snowEnabled) {
        syncSnowLayout(forceLayout);
        syncContextSnowpack(forceLayout);
        drawStaticSnow();
        if (reducedMotion) {
          stopSnowLoop();
        } else {
          startSnowLoop();
        }
      } else {
        stopSnowLoop();
      }
    }

    // --- Event Listeners & Observers ---
    const onInputEvent = () => {
      if (!inputEl) return;
      handleTextLengthChange(readInputLength(inputEl));
    };

    let inputMutationObserver = null;
    if (inputEl) {
      inputEl.addEventListener('input', onInputEvent, { passive: true });
      inputEl.addEventListener('keyup', onInputEvent, { passive: true });
      if (typeof MutationObserver === 'function') {
        inputMutationObserver = new MutationObserver(onInputEvent);
        inputMutationObserver.observe(inputEl, {
          characterData: true,
          childList: true,
          subtree: true
        });
      }
    }

    const resizeObserver =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            if (disposed) return;
            syncFrostLayout();
            if (syncSnowLayout(false)) {
              drawStaticSnow();
              startSnowLoop();
            }
          })
        : null;
    if (resizeObserver) {
      resizeObserver.observe(cardEl);
      resizeObserver.observe(outerEl);
    }

    const intersectionObserver =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              const latest = entries[entries.length - 1];
              isIntersecting = latest ? latest.isIntersecting : true;
              if (isIntersecting) {
                startSnowLoop();
              } else {
                stopSnowLoop();
                setDismissVisible(false);
              }
            },
            { rootMargin: '120px' }
          )
        : null;
    if (intersectionObserver) {
      intersectionObserver.observe(outerEl);
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopFrostLoop();
        stopSnowLoop();
        snowSim.clearPuffs();
      } else {
        refreshAll(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onContextRestored = () => refreshAll(true);
    frostCanvas.addEventListener('contextrestored', onContextRestored);
    snowCanvas.addEventListener('contextrestored', onContextRestored);

    const unwatchDpr = watchDevicePixelRatio(() => refreshAll(true));

    const onPointerMove = (evt) => {
      if (disposed || !config.showDismissButton || !config.enabled || evt.buttons !== 0 || !isIntersecting || document.hidden) {
        return;
      }
      pointerX = evt.clientX;
      pointerY = evt.clientY;
      if (!hoverRaf) {
        hoverRaf = window.requestAnimationFrame(() => {
          hoverRaf = 0;
          if (disposed || !isIntersecting || document.hidden) {
            setDismissVisible(false);
            return;
          }
          const rect = outerEl.getBoundingClientRect();
          const topBound = rect.top - computeGap() - 96;
          const inside =
            rect.width > 0 &&
            pointerX >= rect.left - 16 &&
            pointerX <= rect.right + 16 &&
            pointerY >= topBound &&
            pointerY <= rect.top + 10;
          setDismissVisible(inside);
        });
      }
    };

    const onPointerLeave = () => {
      if (hoverRaf) {
        window.cancelAnimationFrame(hoverRaf);
        hoverRaf = 0;
      }
      setDismissVisible(false);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', onPointerLeave);
    document.documentElement.addEventListener('pointerleave', onPointerLeave);

    const onDismissClick = (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      if (typeof onDismiss === 'function') {
        onDismiss();
      } else {
        config = normalizeConfig({ ...config, enabled: false });
        refreshAll(false);
      }
    };
    dismissBtn.addEventListener('click', onDismissClick);

    const onRidgeContextMenu = (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      if (typeof onOpenSettings === 'function') {
        onOpenSettings(evt);
      } else if (typeof onDismiss === 'function') {
        onDismiss();
      }
    };
    ridgeHit.addEventListener('contextmenu', onRidgeContextMenu);

    // Initial render
    snowSim.setDensity(config.snowDensity);
    snowSim.setSnowpack(config.snowpackLevel, { snap: true });
    refreshAll(true);

    return {
      updateConfig(nextConfig) {
        config = normalizeConfig({ ...config, ...(nextConfig || {}) });
        refreshAll(false);
      },
      setTextLength(len) {
        handleTextLengthChange(len);
      },
      setSnowpack(fraction, opts = {}) {
        snowSim.setSnowpack(fraction, opts);
        if (!opts.snap) scheduleSnowNext();
        else drawStaticSnow();
      },
      triggerBurst(count = 24, collapseBase = false) {
        if (!config.enabled || !config.snowEnabled) return;
        snowSim.triggerPuff(count, collapseBase ? 0.14 : 0.08, collapseBase);
        scheduleSnowNext();
      },
      refreshTheme() {
        const nextSurface = resolveSurface();
        if (nextSurface !== currentSurface) {
          currentSurface = nextSurface;
          drawFrostFrame();
          drawStaticSnow();
        }
      },
      getConfig() {
        return { ...config };
      },
      destroy() {
        if (disposed) return;
        disposed = true;
        stopFrostLoop();
        stopSnowLoop();
        if (hoverRaf) window.cancelAnimationFrame(hoverRaf);
        if (resizeObserver) resizeObserver.disconnect();
        if (intersectionObserver) intersectionObserver.disconnect();
        if (inputMutationObserver) inputMutationObserver.disconnect();
        if (inputEl) {
          inputEl.removeEventListener('input', onInputEvent);
          inputEl.removeEventListener('keyup', onInputEvent);
        }
        document.removeEventListener('visibilitychange', onVisibilityChange);
        frostCanvas.removeEventListener('contextrestored', onContextRestored);
        snowCanvas.removeEventListener('contextrestored', onContextRestored);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('blur', onPointerLeave);
        document.documentElement.removeEventListener('pointerleave', onPointerLeave);
        dismissBtn.removeEventListener('click', onDismissClick);
        ridgeHit.removeEventListener('contextmenu', onRidgeContextMenu);
        unwatchDpr();
        frostWrap.remove();
        snowWrap.remove();
        if (forcedOuterPos) outerEl.style.position = prevOuterPos;
        if (forcedCardStacking) {
          cardEl.style.position = prevCardPos;
          cardEl.style.zIndex = prevCardZ;
        }
      }
    };
  }

  const exported = Object.freeze({
    version: CORE_VERSION,
    THEMES,
    DEFAULT_CONFIG,
    normalizeConfig,
    createRng,
    computeWarmthRetention,
    resolveThemeBundle,
    FrostCrystalRenderer,
    SnowRidgeSimulation,
    attachHolidayFrost
  });

  globalScope.__AG_HOLIDAY_FROST_CORE__ = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
