/**
 * Antigravity Holiday Frost — Clean-Room Multi-Festival Tri-Layer Engine (src/engine-core.js)
 * Zero dependencies.
 *
 * Layer 1 (Corners): 4 corner styles (frost-ferns, soft-glow, sparkle-burst, minimal-rim),
 *                    3 layouts (diagonal, top-corners, all-corners), custom RGB & live Gradients,
 *                    plus smooth typing warmth-melt animation.
 * Layer 2 (Falling): 7 particle shapes (flake, crystal, petal, sparkle, heart, confetti, ember),
 *                    3 ridge styles (snow-ridge, soft-mist, none), custom speed / wind / scale,
 *                    Gaussian landing mounds, typing puffs, submit burst, and context avalanche.
 * Layer 3 (Santa Hat): Clean-room plush vector Santa Hat perched on the composer corner with
 *                    WAAPI hover wiggle, squash-and-stretch hop arc, 8-emoji party burst,
 *                    classic crimson or live theme/gradient dyeing, and 0% idle CPU.
 */
(function initHolidayFrostCore(globalScope) {
  'use strict';

  const CORE_VERSION = '1.8.1';

  const THEMES = Object.freeze({
    'winter-frost': {
      id: 'winter-frost',
      source: 'official',
      archiveTag: 'Official · Dec 2026 – Jan 1',
      label: 'Original Frost (1:1)',
      labelZh: '冬日結霜（官方原版）',
      season: '2026 官方存檔',
      particleShape: 'flake',
      cornerStyle: 'frost-ferns',
      previewColors: ['#C4E0FF', '#E6F2FF', '#FFFFFF'],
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
    'santa-hat': {
      id: 'santa-hat',
      source: 'official',
      archiveTag: 'Official · Dec 25, 2026 – Jan 1',
      label: 'Santa Hat (1:1)',
      labelZh: '聖誕帽彩蛋（官方原版）',
      season: '2026 官方存檔',
      particleShape: 'flake',
      cornerStyle: 'frost-ferns',
      previewColors: ['#B91C1C', '#F8F4EC', '#FDE68A'],
      dark: {
        hazeRgb: '248,148,154',
        hazeAlphaInner: 0.14,
        hazeAlphaMid: 0.055,
        speckRgb: '255,244,236',
        speckAlphaScale: 1.0,
        fernRgb: '255,224,228',
        fernAlphaScale: 0.98,
        rimRgb: '252,188,188',
        rimAlpha: 0.44,
        flakeRgb: '255,255,255',
        flakeAlphaScale: 1.0,
        puffRgb: '255,242,226',
        puffAlphaScale: 0.88,
        ridgeTopRgba: 'rgba(255, 252, 248, 0.98)',
        ridgeBottomRgba: 'rgba(230, 212, 216, 0.94)',
        ridgeStrokeRgba: 'rgba(248, 113, 113, 0.28)'
      },
      light: {
        hazeRgb: '185,28,28',
        hazeAlphaInner: 0.11,
        hazeAlphaMid: 0.045,
        speckRgb: '180,72,72',
        speckAlphaScale: 0.84,
        fernRgb: '165,42,52',
        fernAlphaScale: 0.94,
        rimRgb: '185,56,64',
        rimAlpha: 0.38,
        flakeRgb: '110,162,218',
        flakeAlphaScale: 0.85,
        puffRgb: '205,72,78',
        puffAlphaScale: 0.8,
        ridgeTopRgba: 'rgba(255, 250, 246, 0.98)',
        ridgeBottomRgba: 'rgba(232, 204, 206, 0.92)',
        ridgeStrokeRgba: 'rgba(185, 28, 28, 0.30)'
      }
    },
    'lunar-new-year': {
      id: 'lunar-new-year',
      source: 'custom',
      label: 'Lunar New Year',
      labelZh: '春節紅金',
      season: 'Festival',
      particleShape: 'confetti',
      cornerStyle: 'sparkle-burst',
      previewColors: ['#F87171', '#FBBF24', '#FDE68A'],
      dark: {
        hazeRgb: '248,113,113',
        hazeAlphaInner: 0.16,
        hazeAlphaMid: 0.06,
        speckRgb: '253,224,132',
        speckAlphaScale: 1.0,
        fernRgb: '251,191,36',
        fernAlphaScale: 0.96,
        rimRgb: '252,165,165',
        rimAlpha: 0.48,
        flakeRgb: '253,224,132',
        flakeAlphaScale: 0.96,
        puffRgb: '248,113,113',
        puffAlphaScale: 0.88,
        ridgeTopRgba: 'rgba(254, 240, 199, 0.96)',
        ridgeBottomRgba: 'rgba(239, 98, 98, 0.92)',
        ridgeStrokeRgba: 'rgba(251, 191, 36, 0.42)'
      },
      light: {
        hazeRgb: '220,38,38',
        hazeAlphaInner: 0.14,
        hazeAlphaMid: 0.055,
        speckRgb: '217,119,6',
        speckAlphaScale: 0.88,
        fernRgb: '185,28,28',
        fernAlphaScale: 0.95,
        rimRgb: '220,38,38',
        rimAlpha: 0.42,
        flakeRgb: '217,119,6',
        flakeAlphaScale: 0.88,
        puffRgb: '220,38,38',
        puffAlphaScale: 0.82,
        ridgeTopRgba: 'rgba(254, 242, 242, 0.98)',
        ridgeBottomRgba: 'rgba(252, 165, 165, 0.90)',
        ridgeStrokeRgba: 'rgba(220, 38, 38, 0.36)'
      }
    },
    'sakura-drift': {
      id: 'sakura-drift',
      source: 'custom',
      label: 'Sakura Drift',
      labelZh: '春櫻落英',
      season: 'Spring',
      particleShape: 'petal',
      cornerStyle: 'frost-ferns',
      previewColors: ['#F9A8D4', '#FBCFE8', '#FCE7F3'],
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
    'valentine-glow': {
      id: 'valentine-glow',
      source: 'custom',
      label: 'Valentine Rose',
      labelZh: '玫瑰星語',
      season: 'Festival',
      particleShape: 'heart',
      cornerStyle: 'soft-glow',
      previewColors: ['#FB7185', '#F472B6', '#FDA4AF'],
      dark: {
        hazeRgb: '251,113,133',
        hazeAlphaInner: 0.16,
        hazeAlphaMid: 0.06,
        speckRgb: '255,205,218',
        speckAlphaScale: 0.96,
        fernRgb: '244,114,182',
        fernAlphaScale: 0.95,
        rimRgb: '253,164,175',
        rimAlpha: 0.48,
        flakeRgb: '253,164,175',
        flakeAlphaScale: 0.95,
        puffRgb: '251,113,133',
        puffAlphaScale: 0.88,
        ridgeTopRgba: 'rgba(255, 228, 236, 0.95)',
        ridgeBottomRgba: 'rgba(244, 132, 166, 0.90)',
        ridgeStrokeRgba: 'rgba(251, 113, 133, 0.40)'
      },
      light: {
        hazeRgb: '225,29,72',
        hazeAlphaInner: 0.13,
        hazeAlphaMid: 0.05,
        speckRgb: '219,39,119',
        speckAlphaScale: 0.85,
        fernRgb: '190,24,93',
        fernAlphaScale: 0.92,
        rimRgb: '225,29,72',
        rimAlpha: 0.40,
        flakeRgb: '225,65,112',
        flakeAlphaScale: 0.86,
        puffRgb: '219,39,119',
        puffAlphaScale: 0.80,
        ridgeTopRgba: 'rgba(255, 236, 242, 0.98)',
        ridgeBottomRgba: 'rgba(249, 168, 212, 0.90)',
        ridgeStrokeRgba: 'rgba(225, 29, 72, 0.35)'
      }
    },
    'aurora-ice': {
      id: 'aurora-ice',
      source: 'custom',
      label: 'Aurora Borealis',
      labelZh: '極光霜雪',
      season: 'Winter',
      particleShape: 'sparkle',
      cornerStyle: 'frost-ferns',
      previewColors: ['#34D399', '#38BDF8', '#A78BFA'],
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
    'halloween-mist': {
      id: 'halloween-mist',
      source: 'custom',
      label: 'Halloween Mist',
      labelZh: '萬聖幽霧',
      season: 'Autumn',
      particleShape: 'ember',
      cornerStyle: 'soft-glow',
      previewColors: ['#A855F7', '#F97316', '#FDE047'],
      dark: {
        hazeRgb: '168,85,247',
        hazeAlphaInner: 0.18,
        hazeAlphaMid: 0.07,
        speckRgb: '249,168,78',
        speckAlphaScale: 0.96,
        fernRgb: '192,132,252',
        fernAlphaScale: 0.95,
        rimRgb: '251,146,60',
        rimAlpha: 0.48,
        flakeRgb: '251,146,60',
        flakeAlphaScale: 0.95,
        puffRgb: '192,132,252',
        puffAlphaScale: 0.88,
        ridgeTopRgba: 'rgba(216, 180, 254, 0.92)',
        ridgeBottomRgba: 'rgba(126, 34, 206, 0.88)',
        ridgeStrokeRgba: 'rgba(251, 146, 60, 0.42)'
      },
      light: {
        hazeRgb: '147,51,234',
        hazeAlphaInner: 0.14,
        hazeAlphaMid: 0.055,
        speckRgb: '234,88,12',
        speckAlphaScale: 0.86,
        fernRgb: '126,34,206',
        fernAlphaScale: 0.94,
        rimRgb: '234,88,12',
        rimAlpha: 0.42,
        flakeRgb: '234,88,12',
        flakeAlphaScale: 0.88,
        puffRgb: '147,51,234',
        puffAlphaScale: 0.82,
        ridgeTopRgba: 'rgba(243, 232, 255, 0.96)',
        ridgeBottomRgba: 'rgba(216, 180, 254, 0.90)',
        ridgeStrokeRgba: 'rgba(147, 51, 234, 0.36)'
      }
    },
    'solstice-gold': {
      id: 'solstice-gold',
      source: 'custom',
      label: 'Solstice Gold',
      labelZh: '暖冬星芒',
      season: 'New Year',
      particleShape: 'sparkle',
      cornerStyle: 'sparkle-burst',
      previewColors: ['#FDE68A', '#FBBF24', '#FFFBEB'],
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
    version: 2,
    enabled: true,
    theme: 'winter-frost',
    surfaceMode: 'auto',
    frostEnabled: true,
    snowEnabled: true,
    hatEnabled: true,
    hatCardEnabled: true,
    hatPosition: 'left',
    hatScale: 1.0,
    hatPartyBurst: true,
    hatColorMode: 'classic',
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
    injectSettingsPanel: true,
    // Custom RGB & Gradient
    customColorEnabled: false,
    colorMode: 'solid',
    primaryColor: '#7DD3FC',
    secondaryColor: '#C084FC',
    accentColor: '#FDE68A',
    gradientType: 'linear',
    gradientAngle: 135,
    gradientShiftSpeed: 0.35,
    // Style & Physics
    cornerStyle: 'frost-ferns',
    cornerLayout: 'diagonal',
    particleShape: 'auto',
    ridgeStyle: 'snow-ridge',
    fallSpeed: 1.0,
    windSway: 1.0,
    particleScale: 1.0
  });

  const VALID_CORNER_STYLES = ['frost-ferns', 'soft-glow', 'sparkle-burst', 'minimal-rim'];
  const VALID_CORNER_LAYOUTS = ['diagonal', 'top-corners', 'all-corners'];
  const VALID_PARTICLE_SHAPES = ['auto', 'flake', 'crystal', 'petal', 'sparkle', 'heart', 'confetti', 'ember'];
  const VALID_RIDGE_STYLES = ['snow-ridge', 'soft-mist', 'none'];
  const VALID_GRADIENT_TYPES = ['linear', 'radial', 'rainbow'];
  const VALID_HAT_POSITIONS = ['left', 'right'];
  const VALID_HAT_COLOR_MODES = ['classic', 'theme'];

  function clamp01(value) {
    return value < 0 ? 0 : value > 1 ? 1 : value;
  }

  // Keep clampRange / asBool / roundTo2 / normalizeConfig in step with their twins in config.mjs:
  // the test suite compares the output of the two normalisers.
  function clampRange(value, min, max, fallback) {
    // Only numbers and non-blank numeric strings are input. Number() turns null, '', false and []
    // into 0, which would be clamped to the range minimum instead of falling back to the default.
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim() !== '')) return fallback;
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    // Math.max/Math.min (not comparisons) so that -0 comes out as 0, as on the Node side.
    return Math.min(max, Math.max(min, num));
  }

  function asBool(val, fallback) {
    if (typeof val === 'boolean') return val;
    if (val === 'true') return true;
    if (val === 'false') return false;
    return fallback;
  }

  // Fractional settings are stored with two decimals, so the renderer holds the value the Node side saves.
  function roundTo2(num) {
    return Number(num.toFixed(2));
  }

  function normalizeHexColor(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    const shortMatch = /^#([0-9a-f]{3})$/i.exec(trimmed);
    if (shortMatch) {
      const [r, g, b] = shortMatch[1].split('');
      return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
    }
    const fullMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
    if (fullMatch) return `#${fullMatch[1].toUpperCase()}`;
    return fallback;
  }

  function hexToRgb(hex) {
    const norm = normalizeHexColor(hex, '#7DD3FC');
    return [
      Number.parseInt(norm.slice(1, 3), 16),
      Number.parseInt(norm.slice(3, 5), 16),
      Number.parseInt(norm.slice(5, 7), 16)
    ];
  }

  function rgbToStr(rgb) {
    return `${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])}`;
  }

  function mixRgb(a, b, t) {
    const k = clamp01(t);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  function hslToRgb(hDeg, s, l) {
    const h = (((hDeg % 360) + 360) % 360) / 360;
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(h + 1 / 3) * 255),
      Math.round(hue2rgb(h) * 255),
      Math.round(hue2rgb(h - 1 / 3) * 255)
    ];
  }

  function normalizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    // typeof guard: hasOwnProperty would coerce ['aurora-ice'] to a valid key and keep the array as the theme.
    const theme =
      typeof src.theme === 'string' && Object.prototype.hasOwnProperty.call(THEMES, src.theme)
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
      version: 2,
      enabled: asBool(src.enabled, DEFAULT_CONFIG.enabled),
      theme,
      surfaceMode,
      frostEnabled: asBool(src.frostEnabled, DEFAULT_CONFIG.frostEnabled),
      snowEnabled: asBool(src.snowEnabled, DEFAULT_CONFIG.snowEnabled),
      hatEnabled: asBool(src.hatEnabled, DEFAULT_CONFIG.hatEnabled),
      hatCardEnabled: asBool(src.hatCardEnabled, DEFAULT_CONFIG.hatCardEnabled),
      hatPosition: VALID_HAT_POSITIONS.includes(src.hatPosition) ? src.hatPosition : DEFAULT_CONFIG.hatPosition,
      hatScale: roundTo2(clampRange(src.hatScale, 0.6, 1.5, DEFAULT_CONFIG.hatScale)),
      hatPartyBurst: asBool(src.hatPartyBurst, DEFAULT_CONFIG.hatPartyBurst),
      hatColorMode: VALID_HAT_COLOR_MODES.includes(src.hatColorMode)
        ? src.hatColorMode
        : DEFAULT_CONFIG.hatColorMode,
      frostIntensity: roundTo2(clampRange(src.frostIntensity, 0.1, 1.8, DEFAULT_CONFIG.frostIntensity)),
      snowDensity: roundTo2(clampRange(src.snowDensity, 0.2, 2.0, DEFAULT_CONFIG.snowDensity)),
      snowpackLevel: roundTo2(clampRange(src.snowpackLevel, 0, 1, DEFAULT_CONFIG.snowpackLevel)),
      followContextUsage: asBool(src.followContextUsage, DEFAULT_CONFIG.followContextUsage),
      typingMelt: asBool(src.typingMelt, DEFAULT_CONFIG.typingMelt),
      meltCharCount: Math.round(clampRange(src.meltCharCount, 6, 80, DEFAULT_CONFIG.meltCharCount)),
      typingPuffs: asBool(src.typingPuffs, DEFAULT_CONFIG.typingPuffs),
      submitBurst: asBool(src.submitBurst, DEFAULT_CONFIG.submitBurst),
      showDismissButton: asBool(src.showDismissButton, DEFAULT_CONFIG.showDismissButton),
      respectReducedMotion: asBool(src.respectReducedMotion, DEFAULT_CONFIG.respectReducedMotion),
      targetScope,
      nativeBehavior,
      injectSettingsPanel: asBool(src.injectSettingsPanel, DEFAULT_CONFIG.injectSettingsPanel),
      // Custom RGB & Gradient
      customColorEnabled: asBool(src.customColorEnabled, DEFAULT_CONFIG.customColorEnabled),
      colorMode: src.colorMode === 'gradient' ? 'gradient' : 'solid',
      primaryColor: normalizeHexColor(src.primaryColor, DEFAULT_CONFIG.primaryColor),
      secondaryColor: normalizeHexColor(src.secondaryColor, DEFAULT_CONFIG.secondaryColor),
      accentColor: normalizeHexColor(src.accentColor, DEFAULT_CONFIG.accentColor),
      gradientType: VALID_GRADIENT_TYPES.includes(src.gradientType)
        ? src.gradientType
        : DEFAULT_CONFIG.gradientType,
      gradientAngle: Math.round(clampRange(src.gradientAngle, 0, 360, DEFAULT_CONFIG.gradientAngle)),
      gradientShiftSpeed: roundTo2(clampRange(src.gradientShiftSpeed, 0, 2.0, DEFAULT_CONFIG.gradientShiftSpeed)),
      // Style & Physics
      cornerStyle: VALID_CORNER_STYLES.includes(src.cornerStyle) ? src.cornerStyle : DEFAULT_CONFIG.cornerStyle,
      cornerLayout: VALID_CORNER_LAYOUTS.includes(src.cornerLayout)
        ? src.cornerLayout
        : DEFAULT_CONFIG.cornerLayout,
      particleShape: VALID_PARTICLE_SHAPES.includes(src.particleShape)
        ? src.particleShape
        : DEFAULT_CONFIG.particleShape,
      ridgeStyle: VALID_RIDGE_STYLES.includes(src.ridgeStyle) ? src.ridgeStyle : DEFAULT_CONFIG.ridgeStyle,
      fallSpeed: roundTo2(clampRange(src.fallSpeed, 0.2, 2.5, DEFAULT_CONFIG.fallSpeed)),
      windSway: roundTo2(clampRange(src.windSway, 0, 2.5, DEFAULT_CONFIG.windSway)),
      particleScale: roundTo2(clampRange(src.particleScale, 0.5, 2.0, DEFAULT_CONFIG.particleScale))
    };
  }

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

  /**
   * Resolves effective palette + gradient stops + active particle/corner styles for a given config & time.
   * Accepts an already-normalized config when `isNormalized=true` to avoid hot-path allocations.
   */
  function resolveEffectiveVisuals(config, surface, timeSec = 0, isNormalized = false) {
    const cfg = isNormalized ? config : normalizeConfig(config);
    const { theme, palette: basePalette } = resolveThemeBundle(cfg.theme, surface);
    const particleShape = cfg.particleShape === 'auto' ? theme.particleShape || 'flake' : cfg.particleShape;
    const cornerStyle = cfg.cornerStyle || theme.cornerStyle || 'frost-ferns';

    if (!cfg.customColorEnabled) {
      return {
        theme,
        palette: basePalette,
        particleShape,
        cornerStyle,
        cornerLayout: cfg.cornerLayout,
        ridgeStyle: cfg.ridgeStyle,
        gradient: null
      };
    }

    const isLight = surface === 'light';
    const whiteOrDark = isLight ? [255, 255, 255] : [245, 250, 255];

    let stopA = hexToRgb(cfg.primaryColor);
    let stopB = hexToRgb(cfg.secondaryColor);
    let stopC = hexToRgb(cfg.accentColor);

    if (cfg.colorMode === 'gradient' && cfg.gradientType === 'rainbow') {
      const baseHue = ((timeSec * cfg.gradientShiftSpeed * 55) % 360 + 360) % 360;
      const sat = isLight ? 0.72 : 0.86;
      const lit = isLight ? 0.46 : 0.72;
      stopA = hslToRgb(baseHue, sat, lit);
      stopB = hslToRgb(baseHue + 80, sat, lit);
      stopC = hslToRgb(baseHue + 165, sat, lit);
    } else if (cfg.colorMode === 'gradient' && cfg.gradientShiftSpeed > 0) {
      const wave = (Math.sin(timeSec * cfg.gradientShiftSpeed * 1.4) + 1) * 0.5;
      const a0 = stopA;
      const b0 = stopB;
      const c0 = stopC;
      stopA = mixRgb(a0, b0, wave * 0.45);
      stopB = mixRgb(b0, c0, wave * 0.45);
      stopC = mixRgb(c0, a0, wave * 0.45);
    }

    const solidOrPrimary = stopA;
    const secondary = cfg.colorMode === 'gradient' ? stopB : stopB;
    const accent = cfg.colorMode === 'gradient' ? stopC : stopC;
    const ridgeTop = mixRgb(accent, whiteOrDark, isLight ? 0.55 : 0.45);
    const ridgeBottom = mixRgb(solidOrPrimary, secondary, 0.45);

    const palette = {
      hazeRgb: rgbToStr(solidOrPrimary),
      hazeAlphaInner: isLight ? 0.15 : 0.16,
      hazeAlphaMid: isLight ? 0.06 : 0.065,
      speckRgb: rgbToStr(mixRgb(secondary, whiteOrDark, isLight ? 0.1 : 0.28)),
      speckAlphaScale: isLight ? 0.88 : 1.0,
      fernRgb: rgbToStr(secondary),
      fernAlphaScale: isLight ? 1.0 : 1.0,
      rimRgb: rgbToStr(mixRgb(solidOrPrimary, accent, 0.35)),
      rimAlpha: isLight ? 0.45 : 0.5,
      flakeRgb: rgbToStr(accent),
      flakeAlphaScale: isLight ? 0.88 : 0.96,
      puffRgb: rgbToStr(mixRgb(solidOrPrimary, accent, 0.5)),
      puffAlphaScale: isLight ? 0.82 : 0.88,
      ridgeTopRgba: `rgba(${rgbToStr(ridgeTop)}, 0.96)`,
      ridgeBottomRgba: `rgba(${rgbToStr(ridgeBottom)}, 0.90)`,
      ridgeStrokeRgba: `rgba(${rgbToStr(solidOrPrimary)}, 0.42)`
    };

    const gradient =
      cfg.colorMode === 'gradient'
        ? {
            type: cfg.gradientType,
            angleDeg: cfg.gradientAngle,
            shiftSpeed: cfg.gradientShiftSpeed,
            stops: [stopA, stopB, stopC],
            stopCss: [rgbToStr(stopA), rgbToStr(stopB), rgbToStr(stopC)]
          }
        : null;

    return {
      theme,
      palette,
      particleShape,
      cornerStyle,
      cornerLayout: cfg.cornerLayout,
      ridgeStyle: cfg.ridgeStyle,
      gradient
    };
  }

  function sampleGradientRgb(gradient, t) {
    if (!gradient || !gradient.stops || gradient.stops.length < 2) return null;
    const u = clamp01(t);
    const [a, b, c] = gradient.stops;
    if (u <= 0.5) return mixRgb(a, b, u * 2);
    return mixRgb(b, c || b, (u - 0.5) * 2);
  }

  function makeAngledLinearGradient(ctx, x0, y0, width, height, angleDeg, stopsRgba) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const cx = x0 + width * 0.5;
    const cy = y0 + height * 0.5;
    const halfLen = Math.hypot(width, height) * 0.5;
    const dx = Math.cos(rad) * halfLen;
    const dy = Math.sin(rad) * halfLen;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    const n = stopsRgba.length;
    for (let i = 0; i < n; i++) {
      grad.addColorStop(n > 1 ? i / (n - 1) : 0, stopsRgba[i]);
    }
    return grad;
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

    const themeAttr = (body && body.getAttribute('data-theme')) || (docEl && docEl.getAttribute('data-theme')) || '';
    if (/light/i.test(themeAttr)) return 'light';
    if (/dark/i.test(themeAttr)) return 'dark';
    if (docEl && docEl.classList.contains('light') && !docEl.classList.contains('dark')) {
      return 'light';
    }
    return 'dark';
  }

  function createLruCache(limit = 8) {
    const map = new Map();
    return {
      get size() {
        return map.size;
      },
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
  // Layer 1: Multi-Style Corner Effects Renderer (Frost / Glow / Sparkle / Rim)
  // ============================================================================
  const FROST_BASE_RADIUS = 175;
  const FROST_COMBINED_SPAN = FROST_BASE_RADIUS * 1.36;

  class FrostCrystalRenderer {
    constructor() {
      this._speckCache = createLruCache(8);
      this._fernCache = createLruCache(8);
      this._starCache = createLruCache(8);
      // Reusable 8-bucket buffer to eliminate per-render array allocations
      this._buckets = Array.from({ length: 8 }, () => []);
    }

    _getCornerGeometry(seed, scale, cornerRadius, cornerStyle = 'frost-ferns') {
      const speckKey = `${seed}:${scale.toFixed(3)}`;
      let specks = null;
      if (cornerStyle === 'frost-ferns') {
        specks = this._speckCache.get(speckKey);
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
      }

      let ferns = null;
      if (cornerStyle === 'frost-ferns') {
        const fernKey = `${speckKey}:${cornerRadius.toFixed(1)}`;
        ferns = this._fernCache.get(fernKey);
        if (!ferns) {
          const rng = createRng(seed + 137);
          const anchors = [];
          const horizontalReach = 152 * scale;
          const verticalReach = 86 * scale + 12;

          for (let x = Math.max(0, cornerRadius - 2); x < horizontalReach; x += 9 + rng() * 7) {
            anchors.push({ x, y: 0, angle: Math.PI * 0.5 + (rng() - 0.5) * 0.86, dist: x });
          }
          for (let y = Math.max(0, cornerRadius - 2); y < verticalReach; y += 9 + rng() * 7) {
            anchors.push({ x: 0, y, angle: (rng() - 0.5) * 0.86, dist: y * 1.65 });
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
      }

      let stars = null;
      if (cornerStyle === 'soft-glow' || cornerStyle === 'sparkle-burst') {
        stars = this._starCache.get(speckKey);
        if (!stars) {
          const radius = FROST_BASE_RADIUS * scale;
          const rng = createRng(seed + 503);
          const starCount = Math.max(10, Math.round(42 * scale));
          stars = new Array(starCount);
          for (let i = 0; i < starCount; i++) {
            const dist = Math.pow(rng(), 1.35) * radius * 0.88;
            const angle = rng() * (Math.PI * 0.5);
            stars[i] = {
              x: Math.cos(angle) * dist,
              y: Math.sin(angle) * dist,
              dist,
              r: 1.8 + rng() * 3.8,
              rot: rng() * Math.PI,
              alpha: 0.25 + rng() * 0.55
            };
          }
          this._starCache.set(speckKey, stars);
        }
      }

      return { specks, ferns, stars };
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

    _drawCornerStar(ctx, x, y, r, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      const inner = r * 0.26;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(inner, -inner);
      ctx.lineTo(r, 0);
      ctx.lineTo(inner, inner);
      ctx.lineTo(0, r);
      ctx.lineTo(-inner, inner);
      ctx.lineTo(-r, 0);
      ctx.lineTo(-inner, -inner);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawCorner(
      ctx,
      originX,
      originY,
      flipX,
      flipY,
      scale,
      seed,
      growth,
      cornerRadius,
      palette,
      intensity,
      cornerStyle,
      gradient
    ) {
      const reach = FROST_BASE_RADIUS * scale * (0.25 + 0.75 * growth);
      if (reach <= 1) return;

      const clampedRadius = Math.max(1, Math.min(cornerRadius, reach));
      const { specks, ferns, stars } = this._getCornerGeometry(seed, scale, clampedRadius, cornerStyle);

      ctx.save();
      ctx.translate(originX, originY);
      ctx.scale(flipX, flipY);

      // 1. Corner haze / radial glow
      const glowMul = cornerStyle === 'soft-glow' ? 1.45 : cornerStyle === 'minimal-rim' ? 0.55 : 1.0;
      const hazeGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
      if (gradient) {
        hazeGrad.addColorStop(0, `rgba(${gradient.stopCss[0]}, ${clamp01(palette.hazeAlphaInner * growth * intensity * glowMul)})`);
        hazeGrad.addColorStop(0.45, `rgba(${gradient.stopCss[1]}, ${clamp01(palette.hazeAlphaMid * growth * intensity * glowMul)})`);
        hazeGrad.addColorStop(1, `rgba(${gradient.stopCss[2]}, 0)`);
      } else {
        hazeGrad.addColorStop(0, `rgba(${palette.hazeRgb}, ${clamp01(palette.hazeAlphaInner * growth * intensity * glowMul)})`);
        hazeGrad.addColorStop(0.45, `rgba(${palette.hazeRgb}, ${clamp01(palette.hazeAlphaMid * growth * intensity * glowMul)})`);
        hazeGrad.addColorStop(1, `rgba(${palette.hazeRgb}, 0)`);
      }
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, 0, reach, reach);

      const accentFill = gradient
        ? makeAngledLinearGradient(
            ctx,
            0,
            0,
            reach,
            reach,
            gradient.angleDeg,
            gradient.stopCss.map((c) => `rgb(${c})`)
          )
        : `rgb(${palette.speckRgb})`;

      // In gradient mode the fern stroke uses the very same gradient as the accent fill: share it.
      const fernStroke = gradient ? accentFill : `rgb(${palette.fernRgb})`;

      // 2. Style-specific inner detail
      if (cornerStyle === 'frost-ferns') {
        const maxSpeckAlpha = 0.36 * palette.speckAlphaScale * growth * intensity;
        if (maxSpeckAlpha > 0.002) {
          const buckets = this._buckets;
          for (let b = 0; b < 8; b++) buckets[b].length = 0;
          for (let i = 0; i < specks.length; i++) {
            const sp = specks[i];
            if (sp.dist > reach) continue;
            const alpha = (1 - sp.dist / reach) * sp.baseAlpha * palette.speckAlphaScale * growth * intensity;
            const idx = Math.min(7, Math.max(0, Math.floor((alpha / maxSpeckAlpha) * 8)));
            buckets[idx].push(sp);
          }
          ctx.fillStyle = accentFill;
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

        ctx.strokeStyle = fernStroke;
        const fernAlphaMul = palette.fernAlphaScale * Math.min(1.4, intensity);
        for (let i = 0; i < ferns.length; i++) {
          const f = ferns[i];
          const fernProgress = clamp01(growth * 1.72 - (1 - f.nearness) * 0.72);
          this._drawFernBranch(ctx, f.seed, f.x, f.y, f.angle, f.length, 0, f.baseAlpha * fernAlphaMul, fernProgress);
        }
      } else if (cornerStyle === 'soft-glow') {
        ctx.fillStyle = accentFill;
        for (let i = 0; i < stars.length; i++) {
          const st = stars[i];
          if (st.dist > reach * 0.9) continue;
          const fade = (1 - st.dist / reach) * st.alpha * growth * intensity * 0.75;
          if (fade < 0.02) continue;
          ctx.globalAlpha = clamp01(fade);
          ctx.beginPath();
          ctx.arc(st.x, st.y, st.r * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cornerStyle === 'sparkle-burst') {
        ctx.fillStyle = accentFill;
        for (let i = 0; i < stars.length; i++) {
          const st = stars[i];
          if (st.dist > reach * 0.92) continue;
          const fade = (1 - st.dist / reach) * st.alpha * growth * intensity;
          if (fade < 0.02) continue;
          ctx.globalAlpha = clamp01(fade);
          this._drawCornerStar(ctx, st.x, st.y, st.r * 1.15, st.rot);
        }
      }

      // 3. Glowing rounded corner rim
      ctx.globalAlpha = 1;
      const rimGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, reach * 0.92);
      const rimStrength = cornerStyle === 'minimal-rim' ? 1.35 : 1.0;
      if (gradient) {
        rimGrad.addColorStop(0, `rgba(${gradient.stopCss[0]}, ${clamp01(palette.rimAlpha * growth * intensity * rimStrength)})`);
        rimGrad.addColorStop(0.5, `rgba(${gradient.stopCss[1]}, ${clamp01(palette.rimAlpha * 0.55 * growth * intensity * rimStrength)})`);
        rimGrad.addColorStop(1, `rgba(${gradient.stopCss[2]}, 0)`);
      } else {
        rimGrad.addColorStop(0, `rgba(${palette.rimRgb}, ${clamp01(palette.rimAlpha * growth * intensity * rimStrength)})`);
        rimGrad.addColorStop(1, `rgba(${palette.rimRgb}, 0)`);
      }
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = cornerStyle === 'minimal-rim' ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(reach, 0.5);
      ctx.lineTo(clampedRadius, 0.5);
      ctx.arc(clampedRadius, clampedRadius, Math.max(0.5, clampedRadius - 0.5), -Math.PI * 0.5, Math.PI, true);
      ctx.lineTo(0.5, reach);
      ctx.stroke();

      ctx.restore();
    }

    render({
      ctx,
      width,
      height,
      growth,
      topLeftRadius = 18,
      topRightRadius = 18,
      bottomLeftRadius = 18,
      bottomRightRadius = 18,
      palette,
      intensity = 1.0,
      cornerStyle = 'frost-ferns',
      cornerLayout = 'diagonal',
      gradient = null
    }) {
      ctx.clearRect(0, 0, width, height);
      if (growth < 0.01 || width <= 0 || height <= 0 || intensity <= 0.01) return;
      const baseScale = Math.min(1, (width * 0.92) / FROST_COMBINED_SPAN);
      if (baseScale <= 0) return;

      // Primary top-right corner always rendered
      this._drawCorner(
        ctx, width, 0, -1, 1, baseScale, 101, growth, topRightRadius, palette, intensity, cornerStyle, gradient
      );

      if (cornerLayout === 'top-corners') {
        this._drawCorner(
          ctx, 0, 0, 1, 1, baseScale * 0.72, 211, growth, topLeftRadius, palette, intensity, cornerStyle, gradient
        );
      } else if (cornerLayout === 'all-corners') {
        this._drawCorner(
          ctx, 0, 0, 1, 1, baseScale * 0.68, 211, growth, topLeftRadius, palette, intensity, cornerStyle, gradient
        );
        this._drawCorner(
          ctx, 0, height, 1, -1, baseScale * 0.42, 307, growth, bottomLeftRadius, palette, intensity, cornerStyle, gradient
        );
        this._drawCorner(
          ctx, width, height, -1, -1, baseScale * 0.42, 409, growth, bottomRightRadius, palette, intensity, cornerStyle, gradient
        );
      } else {
        // Default original diagonal layout: top-right 100% + bottom-left 36%
        this._drawCorner(
          ctx, 0, height, 1, -1, baseScale * 0.36, 307, growth, bottomLeftRadius, palette, intensity, cornerStyle, gradient
        );
      }
    }
  }

  // ============================================================================
  // Layer 2: Multi-Shape Falling Particle & Snow Ridge Simulation
  // ============================================================================
  const MAX_FLAKE_POOL = 72;
  const RIDGE_MOUND_EXTRA_PX = 2.4;
  // Falling circles are filled in batches of similar opacity. 16 levels keep the painted opacity within
  // 1/32 of the exact per-flake value the official effect uses, so the fade in and out stays smooth.
  const FLAKE_ALPHA_LEVELS = 16;

  class SnowRidgeSimulation {
    constructor(seed = 42) {
      this._rng = createRng(seed);
      this._flakes = [];
      this._puffs = [];
      this._flakeBuckets = Array.from({ length: FLAKE_ALPHA_LEVELS }, () => []);
      this._canvasW = 0;
      this._canvasH = 0;
      this._deck = { x: 0, y: 0, width: 0, cornerRadiusPx: 20 };
      this._snowpack = 0.35;
      this._density = 1.0;
      this._fallSpeed = 1.0;
      this._windSway = 1.0;
      this._particleScale = 1.0;
      this._cornerRadius = 20;
      this._edgeInset = 12;
      this._currentRidge = new Float32Array(0);
      this._targetRidge = new Float32Array(0);
      this._cornerCurve = new Float32Array(0);
      this._ridgeDirty = true;
      this._cachedPath = null;
      this._cachedGrad = null;
      this._cachedGradKey = '';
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
      flake.spin = (rng() - 0.5) * 2.6;
      flake.rot = rng() * Math.PI * 2;
      flake.tintT = rng();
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

    setPhysics({ fallSpeed, windSway, particleScale } = {}) {
      if (fallSpeed !== undefined) this._fallSpeed = clampRange(fallSpeed, 0.2, 2.5, 1.0);
      if (windSway !== undefined) this._windSway = clampRange(windSway, 0, 2.5, 1.0);
      if (particleScale !== undefined) this._particleScale = clampRange(particleScale, 0.5, 2.0, 1.0);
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
          spin: (rng() - 0.5) * 4,
          tintT: rng()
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

    _drawParticle(ctx, shape, x, y, rawRadius, rot) {
      const r = rawRadius * this._particleScale;
      if (shape === 'petal') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.9, r * 1.05, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      if (shape === 'confetti') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        const w = r * 2.4;
        const h = Math.max(0.7, r * 1.25 * Math.abs(Math.cos(rot * 1.3)));
        ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
        ctx.restore();
        return;
      }
      if (shape === 'heart') {
        const s = r * 1.35;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(rot) * 0.3);
        ctx.beginPath();
        ctx.moveTo(0, s * 0.85);
        ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.9, -s * 1.45, 0, -s * 0.4);
        ctx.bezierCurveTo(s * 0.9, -s * 1.45, s * 1.5, -s * 0.1, 0, s * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        return;
      }
      if (shape === 'crystal') {
        const arm = r * 2.1;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot * 0.45);
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = Math.max(0.55, r * 0.42);
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          const dx = Math.cos(a) * arm;
          const dy = Math.sin(a) * arm;
          ctx.moveTo(-dx, -dy);
          ctx.lineTo(dx, dy);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }
      if (shape === 'sparkle' && r >= 1.0) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot * 0.5);
        const arm = r * 1.85;
        const inner = r * 0.4;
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
      if (shape === 'ember') {
        ctx.beginPath();
        ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      // Classic flake circle
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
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

    stepAndDraw(ctx, timeSec, dtSec, palette, particleShape = 'flake', options = {}) {
      const ridgeStyle = options.ridgeStyle || 'snow-ridge';
      const gradient = options.gradient || null;
      const len = this._currentRidge.length;
      ctx.clearRect(0, 0, this._canvasW, this._canvasH);
      if (this._canvasW <= 0 || this._canvasH <= 0 || len <= this._edgeInset * 2) return;

      const inset = this._edgeInset;
      const deckX = this._deck.x;
      const deckY = this._deck.y;
      const speedMul = this._fallSpeed;
      const swayMul = this._windSway;
      // dtSec === 0 is a static redraw. By default it paints the ridge only (the parked picture). With
      // options.keepParticles the flakes and puffs are repainted exactly where the last step left them, so
      // a redraw between two animation ticks does not blank them; with a zero dt nothing moves or lands.
      const stepping = dtSec > 0;
      const drawParticles = stepping || Boolean(options.keepParticles);

      if (drawParticles) {
        if (stepping && ridgeStyle !== 'none') {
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
        }

        const baseCount = 20 + 24 * Math.pow(clamp01(this._snowpack), 1.5);
        const activeCount = Math.min(this._flakes.length, Math.max(4, Math.round(baseCount * this._density)));
        const canBatchCircles = !gradient && (particleShape === 'flake' || particleShape === 'ember');
        if (!gradient) {
          ctx.fillStyle = `rgb(${palette.flakeRgb})`;
        }
        if (canBatchCircles) {
          for (let b = 0; b < FLAKE_ALPHA_LEVELS; b++) this._flakeBuckets[b].length = 0;
        }

        for (let i = 0; i < activeCount; i++) {
          const fl = this._flakes[i];
          const prevY = fl.y;
          fl.y += fl.vy * speedMul * dtSec;
          fl.x += Math.sin(timeSec * fl.swayFreq + fl.phase) * 7.5 * swayMul * dtSec;
          fl.rot += fl.spin * dtSec;

          if (ridgeStyle !== 'none') {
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
          }

          if (stepping && fl.y > this._canvasH + 4) {
            this._spawnFlake(fl, true);
          }

          const fadeTop = clamp01(fl.y / 22);
          const fadeBottom = fl.y > deckY + 4 ? clamp01(1 - (fl.y - (deckY + 4)) / 18) : 1;
          const alpha = fl.alpha * palette.flakeAlphaScale * fadeTop * fadeBottom;
          if (alpha > 0.01) {
            if (canBatchCircles) {
              const bi = Math.min(FLAKE_ALPHA_LEVELS - 1, Math.floor(clamp01(alpha) * FLAKE_ALPHA_LEVELS));
              this._flakeBuckets[bi].push(fl);
            } else {
              if (gradient) {
                const gradT = clamp01((fl.x / Math.max(1, this._canvasW)) * 0.7 + fl.tintT * 0.3);
                const rgb = sampleGradientRgb(gradient, gradT);
                if (rgb) ctx.fillStyle = `rgb(${rgbToStr(rgb)})`;
              }
              ctx.globalAlpha = clamp01(alpha);
              this._drawParticle(ctx, particleShape, fl.x, fl.y, fl.radius, fl.rot);
            }
          }
        }

        // Batched circle draw: one fill per opacity level in use instead of one per flake
        if (canBatchCircles) {
          const rMul = particleShape === 'ember' ? this._particleScale * 1.35 : this._particleScale;
          for (let b = 0; b < FLAKE_ALPHA_LEVELS; b++) {
            const list = this._flakeBuckets[b];
            if (list.length === 0) continue;
            ctx.globalAlpha = (b + 0.5) / FLAKE_ALPHA_LEVELS;
            ctx.beginPath();
            for (let j = 0; j < list.length; j++) {
              const fl = list[j];
              const r = fl.radius * rMul;
              ctx.moveTo(fl.x + r, fl.y);
              ctx.arc(fl.x, fl.y, r, 0, Math.PI * 2);
            }
            ctx.fill();
          }
        }
      }

      if (drawParticles && this._puffs.length > 0) {
        if (!gradient) {
          ctx.fillStyle = `rgb(${palette.puffRgb})`;
        }
        for (let i = this._puffs.length - 1; i >= 0; i--) {
          const pf = this._puffs[i];
          pf.life += dtSec;
          if (pf.life >= pf.maxLife) {
            this._puffs.splice(i, 1);
            continue;
          }
          pf.vy += 72 * Math.max(0.5, speedMul) * dtSec;
          pf.x += pf.vx * dtSec;
          pf.y += pf.vy * dtSec;
          pf.rot += pf.spin * dtSec;
          if (gradient) {
            const rgb = sampleGradientRgb(gradient, pf.tintT);
            if (rgb) ctx.fillStyle = `rgb(${rgbToStr(rgb)})`;
          }
          ctx.globalAlpha = clamp01(palette.puffAlphaScale * (1 - pf.life / pf.maxLife));
          this._drawParticle(ctx, particleShape, pf.x, pf.y, pf.radius, pf.rot);
        }
      }

      if (ridgeStyle === 'none') {
        ctx.globalAlpha = 1;
        return;
      }

      // Render ridge / mist band
      ctx.globalAlpha = ridgeStyle === 'soft-mist' ? 0.45 : 1;
      const gradKey = gradient
        ? `g:${deckY}:${gradient.angleDeg}:${gradient.stopCss.join('|')}:${ridgeStyle}`
        : `p:${deckY}:${palette.ridgeTopRgba}:${palette.ridgeBottomRgba}:${ridgeStyle}`;

      if (this._cachedGradKey !== gradKey || !this._cachedGrad) {
        if (gradient) {
          const alphaTop = ridgeStyle === 'soft-mist' ? 0.62 : 0.94;
          const alphaBot = ridgeStyle === 'soft-mist' ? 0.12 : 0.88;
          this._cachedGrad = makeAngledLinearGradient(
            ctx,
            deckX,
            deckY - 14.5,
            this._deck.width,
            18,
            gradient.angleDeg,
            [
              `rgba(${gradient.stopCss[0]}, ${alphaTop})`,
              `rgba(${gradient.stopCss[1]}, ${alphaTop})`,
              `rgba(${gradient.stopCss[2]}, ${alphaBot})`
            ]
          );
        } else {
          const grad = ctx.createLinearGradient(0, deckY - 14.5, 0, deckY + 3);
          grad.addColorStop(0, palette.ridgeTopRgba);
          grad.addColorStop(1, palette.ridgeBottomRgba);
          this._cachedGrad = grad;
        }
        this._cachedGradKey = gradKey;
      }

      ctx.fillStyle = this._cachedGrad;
      if (typeof Path2D === 'function') {
        if (this._ridgeDirty || !this._cachedPath) {
          this._cachedPath = this._buildRidgePath(ctx, len);
          this._ridgeDirty = false;
        }
        ctx.fill(this._cachedPath);
        if (palette.ridgeStrokeRgba && ridgeStyle !== 'soft-mist') {
          ctx.strokeStyle = palette.ridgeStrokeRgba;
          ctx.lineWidth = 0.75;
          ctx.stroke(this._cachedPath);
        }
      } else {
        this._buildRidgePath(ctx, len);
        ctx.fill();
        if (palette.ridgeStrokeRgba && ridgeStyle !== 'soft-mist') {
          ctx.strokeStyle = palette.ridgeStrokeRgba;
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
        this._ridgeDirty = false;
      }
      ctx.globalAlpha = 1;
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

  // ============================================================================
  // Layer 3: Clean-Room Plush Vector Santa Hat & WAAPI Party Burst (0% Idle CPU)
  // ============================================================================
  const PARTY_BURST_SPECS = Object.freeze([
    { emoji: '\u{1F381}', peakX: -28, peakY: -86, endX: -32, endY: -94, rotateDeg: -12, fontSizePx: 19, delayMs: 0, durationMs: 880 },
    { emoji: '\u{1F384}', peakX: -66, peakY: -64, endX: -74, endY: -68, rotateDeg: -16, fontSizePx: 18, delayMs: 18, durationMs: 920 },
    { emoji: '\u{1F389}', peakX: 14, peakY: -74, endX: 19, endY: -80, rotateDeg: 14, fontSizePx: 18, delayMs: 12, durationMs: 860 },
    { emoji: '\u2744\uFE0F', peakX: -52, peakY: -96, endX: -58, endY: -102, rotateDeg: -22, fontSizePx: 15, delayMs: 32, durationMs: 940 },
    { emoji: '\u{1F381}', peakX: -8, peakY: -98, endX: -10, endY: -104, rotateDeg: 10, fontSizePx: 15, delayMs: 40, durationMs: 900 },
    { emoji: '\u2728', peakX: -80, peakY: -44, endX: -86, endY: -48, rotateDeg: -14, fontSizePx: 13, delayMs: 28, durationMs: 780 },
    { emoji: '\u2728', peakX: 28, peakY: -52, endX: 33, endY: -56, rotateDeg: 16, fontSizePx: 12, delayMs: 48, durationMs: 760 },
    { emoji: '\u2744\uFE0F', peakX: -36, peakY: -58, endX: -40, endY: -63, rotateDeg: 18, fontSizePx: 12, delayMs: 55, durationMs: 800 }
  ]);

  let hatSvgUidSeq = 0;

  function parseRgbString(str, fallback) {
    if (typeof str !== 'string') return fallback;
    const parts = str.split(',').map((v) => Number(v.trim()));
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return fallback;
    return [clampRange(parts[0], 0, 255, 180), clampRange(parts[1], 0, 255, 28), clampRange(parts[2], 0, 255, 34)];
  }

  function rgbTupleToHex(rgb) {
    const toHex = (n) => Math.round(clampRange(n, 0, 255, 0)).toString(16).padStart(2, '0');
    return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`.toUpperCase();
  }

  function resolveHatColors(config, visuals) {
    if (!config || config.hatColorMode !== 'theme' || !visuals) {
      return {
        highlight: '#D92634',
        mid: '#A81520',
        deep: '#600A11',
        crease: '#4A060B',
        cuffTop: '#FFFEFA',
        cuffMid: '#F3ECE0',
        cuffShadow: '#D8CEBD'
      };
    }
    let baseA;
    let baseB;
    if (visuals.gradient && visuals.gradient.stops && visuals.gradient.stops.length >= 2) {
      baseA = visuals.gradient.stops[0];
      baseB = visuals.gradient.stops[1];
    } else {
      baseA = parseRgbString(visuals.palette?.hazeRgb, [185, 28, 34]);
      baseB = parseRgbString(visuals.palette?.fernRgb, baseA);
    }
    const highlight = mixRgb(baseA, [255, 255, 255], 0.16);
    const mid = mixRgb(baseA, baseB, 0.45);
    const deep = mixRgb(mid, [12, 10, 18], 0.48);
    const crease = mixRgb(deep, [8, 6, 12], 0.42);
    return {
      highlight: rgbTupleToHex(highlight),
      mid: rgbTupleToHex(mid),
      deep: rgbTupleToHex(deep),
      crease: rgbTupleToHex(crease),
      cuffTop: '#FFFEFA',
      cuffMid: '#F3ECE0',
      cuffShadow: '#D8CEBD'
    };
  }

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k of Object.keys(attrs)) {
      el.setAttribute(k, String(attrs[k]));
    }
    return el;
  }

  function buildSantaHatSvg(uid, colors) {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 260 202',
      width: '260',
      height: '202',
      'aria-hidden': 'true',
      focusable: 'false'
    });
    svg.style.cssText = 'display:block;width:100%;height:auto;pointer-events:none;user-select:none;';

    const defs = createSvgEl('defs');
    const tailGradId = `${uid}-tail`;
    const crownGradId = `${uid}-crown`;
    const cuffGradId = `${uid}-cuff`;
    const pomGradId = `${uid}-pom`;

    const tailGrad = createSvgEl('linearGradient', { id: tailGradId, x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
    const tailStop0 = createSvgEl('stop', { offset: '0%', 'stop-color': colors.highlight });
    const tailStop1 = createSvgEl('stop', { offset: '55%', 'stop-color': colors.mid });
    const tailStop2 = createSvgEl('stop', { offset: '100%', 'stop-color': colors.deep });
    tailGrad.append(tailStop0, tailStop1, tailStop2);

    const crownGrad = createSvgEl('radialGradient', { id: crownGradId, cx: '42%', cy: '28%', r: '72%' });
    const crownStop0 = createSvgEl('stop', { offset: '0%', 'stop-color': colors.highlight });
    const crownStop1 = createSvgEl('stop', { offset: '54%', 'stop-color': colors.mid });
    const crownStop2 = createSvgEl('stop', { offset: '100%', 'stop-color': colors.deep });
    crownGrad.append(crownStop0, crownStop1, crownStop2);

    const cuffGrad = createSvgEl('linearGradient', { id: cuffGradId, x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    cuffGrad.append(
      createSvgEl('stop', { offset: '0%', 'stop-color': colors.cuffTop }),
      createSvgEl('stop', { offset: '62%', 'stop-color': colors.cuffMid }),
      createSvgEl('stop', { offset: '100%', 'stop-color': colors.cuffShadow })
    );

    const pomGrad = createSvgEl('radialGradient', { id: pomGradId, cx: '38%', cy: '34%', r: '68%' });
    pomGrad.append(
      createSvgEl('stop', { offset: '0%', 'stop-color': '#FFFFFF' }),
      createSvgEl('stop', { offset: '58%', 'stop-color': colors.cuffMid }),
      createSvgEl('stop', { offset: '100%', 'stop-color': colors.cuffShadow })
    );

    defs.append(tailGrad, crownGrad, cuffGrad, pomGrad);
    svg.appendChild(defs);

    const tailPath = createSvgEl('path', {
      d: 'M 140 16 C 102 6, 70 30, 50 66 C 38 88, 30 102, 22 114 L 54 122 C 68 96, 86 72, 114 54 C 128 45, 138 34, 148 22 Z',
      fill: `url(#${tailGradId})`
    });

    const crownPath = createSvgEl('path', {
      d: 'M 74 136 C 78 96, 94 56, 120 30 C 134 15, 154 12, 174 26 C 204 48, 226 88, 238 134 Z',
      fill: `url(#${crownGradId})`
    });

    const foldShadow = createSvgEl('path', {
      d: 'M 146 21 C 126 36, 108 58, 92 84 C 110 66, 130 48, 152 34 C 158 29, 154 19, 146 21 Z',
      fill: colors.crease,
      opacity: '0.52'
    });
    const velvetSheen = createSvgEl('path', {
      d: 'M 156 30 C 178 46, 198 76, 210 116 C 200 84, 182 58, 158 42 Z',
      fill: '#FFFFFF',
      opacity: '0.13'
    });
    const cuffCastShadow = createSvgEl('path', {
      d: 'M 72 130 Q 156 120 238 128 L 240 139 Q 156 131 70 140 Z',
      fill: colors.crease,
      opacity: '0.32'
    });

    const cuffPath = createSvgEl('path', {
      d: [
        'M 64 132',
        'Q 78 124 94 129',
        'Q 112 122 130 128',
        'Q 150 121 170 127',
        'Q 190 121 208 128',
        'Q 226 123 242 132',
        'Q 255 142 252 158',
        'Q 256 174 246 186',
        'Q 234 196 216 193',
        'Q 196 198 174 194',
        'Q 152 199 130 194',
        'Q 108 198 88 193',
        'Q 68 196 58 184',
        'Q 49 170 54 154',
        'Q 50 139 64 132 Z'
      ].join(' '),
      fill: `url(#${cuffGradId})`,
      stroke: 'rgba(180,168,150,0.34)',
      'stroke-width': '1.2'
    });

    const cuffHighlights = createSvgEl('g', { fill: '#FFFFFF', opacity: '0.58' });
    const tufts = [
      [82, 146, 9, 5],
      [118, 141, 11, 5.5],
      [158, 143, 12, 5.5],
      [198, 142, 11, 5],
      [230, 148, 8.5, 4.8],
      [98, 166, 10, 4.5],
      [146, 169, 11, 4.5],
      [192, 167, 10, 4.5]
    ];
    for (let i = 0; i < tufts.length; i++) {
      cuffHighlights.appendChild(
        createSvgEl('ellipse', { cx: tufts[i][0], cy: tufts[i][1], rx: tufts[i][2], ry: tufts[i][3] })
      );
    }

    const pomShadow = createSvgEl('circle', {
      cx: '33',
      cy: '122',
      r: '22',
      fill: 'rgba(40,18,18,0.16)'
    });
    const pomPath = createSvgEl('path', {
      d: [
        'M 29 95',
        'Q 42 93 48 104',
        'Q 57 112 52 125',
        'Q 53 139 40 142',
        'Q 29 149 18 140',
        'Q 6 136 8 122',
        'Q 2 110 13 102',
        'Q 18 93 29 95 Z'
      ].join(' '),
      fill: `url(#${pomGradId})`,
      stroke: 'rgba(180,168,150,0.30)',
      'stroke-width': '1.1'
    });
    const pomHighlight = createSvgEl('ellipse', {
      cx: '24',
      cy: '110',
      rx: '8',
      ry: '5.5',
      fill: '#FFFFFF',
      opacity: '0.7'
    });

    svg.append(
      tailPath,
      crownPath,
      foldShadow,
      velvetSheen,
      cuffCastShadow,
      cuffPath,
      cuffHighlights,
      pomShadow,
      pomPath,
      pomHighlight
    );

    let lastColorKey = `${colors.highlight}|${colors.mid}|${colors.deep}|${colors.crease}`;
    return {
      svg,
      setColors(nextColors) {
        const key = `${nextColors.highlight}|${nextColors.mid}|${nextColors.deep}|${nextColors.crease}`;
        if (key === lastColorKey) return;
        lastColorKey = key;
        tailStop0.setAttribute('stop-color', nextColors.highlight);
        tailStop1.setAttribute('stop-color', nextColors.mid);
        tailStop2.setAttribute('stop-color', nextColors.deep);
        crownStop0.setAttribute('stop-color', nextColors.highlight);
        crownStop1.setAttribute('stop-color', nextColors.mid);
        crownStop2.setAttribute('stop-color', nextColors.deep);
        foldShadow.setAttribute('fill', nextColors.crease);
        cuffCastShadow.setAttribute('fill', nextColors.crease);
      }
    };
  }

  class HolidayHatOverlay {
    constructor(outerEl, { onClick, onCelebrate, onHideHat, onContextMenu } = {}) {
      this.outerEl = outerEl;
      this.onClick = onClick || null;
      this.onCelebrate = onCelebrate || null;
      this.onHideHat = onHideHat || null;
      this.onContextMenu = onContextMenu || null;
      this.uid = `ag-hf-hat-${++hatSvgUidSeq}`;
      this.cardId = `${this.uid}-card`;
      this.disposed = false;
      this.hopping = false;
      this.cardOpen = false;
      this.cardPhase = 'offer'; // 'offer' | 'celebrated'
      this.cardHeight = 106;
      this.cardEnabled = true;
      this.surface = 'dark';
      this.wiggleAnim = null;
      this.hopAnim = null;
      this.activeBursts = new Set();
      this.cardTimers = new Set();
      this.escBound = false;
      this.position = 'left';
      this.scale = 1.0;
      this.gap = 0;
      this.reducedMotion = false;
      this.partyBurstEnabled = true;
      this._lastDisplay = null;
      this._lastTransformKey = '';
      this._lastSurface = '';

      this.wrap = document.createElement('div');
      this.wrap.setAttribute('data-ag-hf-role', 'hat');
      this.wrap.style.cssText =
        'pointer-events:none;position:absolute;inset:0;z-index:5;overflow:visible;';

      // Expandable holiday gift card sitting flush atop the composer (toggleable via hatCardEnabled)
      this.cardWrap = document.createElement('div');
      this.cardWrap.id = this.cardId;
      this.cardWrap.setAttribute('role', 'region');
      this.cardWrap.setAttribute('aria-label', '節慶驚喜彩蛋卡片');
      this.cardWrap.setAttribute('aria-hidden', 'true');
      this.cardWrap.setAttribute('data-ag-hf-role', 'hat-card-wrapper');
      this.cardWrap.setAttribute('data-open', 'false');
      this.cardWrap.style.cssText = [
        'position:absolute',
        'left:14px',
        'right:14px',
        'bottom:100%',
        'overflow:hidden',
        'height:0px',
        'z-index:4',
        'pointer-events:none',
        'transition:height 460ms cubic-bezier(0.22, 1, 0.36, 1)'
      ].join(';');

      this.cardInner = document.createElement('div');
      this.cardInner.setAttribute('data-ag-hf-role', 'hat-card');
      this.cardInner.style.cssText = [
        'border-radius:16px 16px 0 0',
        'border-width:1px 1px 0 1px',
        'border-style:solid',
        'padding:14px 16px 18px',
        'font-family:var(--font-sans,system-ui,-apple-system,Segoe UI,sans-serif)',
        'box-sizing:border-box'
      ].join(';');

      const topRow = document.createElement('div');
      topRow.style.cssText = 'display:flex;align-items:flex-start;gap:12px;';

      this.badgeEl = document.createElement('span');
      this.badgeEl.setAttribute('aria-hidden', 'true');
      this.badgeEl.style.cssText = [
        'display:inline-flex',
        'align-items:center',
        'justify-content:center',
        'width:28px',
        'height:28px',
        'border-radius:8px',
        'flex-shrink:0',
        'font-size:15px',
        'line-height:1'
      ].join(';');
      this.badgeEl.textContent = '\u{1F381}';

      const textCol = document.createElement('div');
      textCol.style.cssText = 'min-width:0;flex:1;';
      this.cardTitleEl = document.createElement('div');
      this.cardTitleEl.setAttribute('data-ag-hf-role', 'hat-card-title');
      this.cardTitleEl.style.cssText = 'font-size:13.5px;font-weight:600;line-height:1.35;';
      this.cardSubEl = document.createElement('div');
      this.cardSubEl.setAttribute('data-ag-hf-role', 'hat-card-subtitle');
      this.cardSubEl.style.cssText = 'margin-top:2px;font-size:12px;line-height:1.45;';
      textCol.append(this.cardTitleEl, this.cardSubEl);

      this.closeCardBtn = document.createElement('button');
      this.closeCardBtn.type = 'button';
      this.closeCardBtn.setAttribute('data-ag-hf-role', 'hat-card-close');
      this.closeCardBtn.setAttribute('aria-label', '收起彩蛋卡片');
      this.closeCardBtn.title = '收起彩蛋卡片';
      this.closeCardBtn.textContent = '×';
      this.closeCardBtn.style.cssText = [
        'margin-left:auto',
        'flex-shrink:0',
        'width:24px',
        'height:24px',
        'border-radius:8px',
        'border:0',
        'background:transparent',
        'cursor:pointer',
        'display:inline-flex',
        'align-items:center',
        'justify-content:center',
        'font-size:16px',
        'line-height:1',
        'padding:0'
      ].join(';');

      topRow.append(this.badgeEl, textCol, this.closeCardBtn);

      this.cardActionsEl = document.createElement('div');
      this.cardActionsEl.style.cssText = 'margin-top:12px;padding-left:40px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;';

      this.celebrateBtn = document.createElement('button');
      this.celebrateBtn.type = 'button';
      this.celebrateBtn.setAttribute('data-ag-hf-role', 'hat-card-celebrate');
      this.celebrateBtn.textContent = '慶祝一下';
      this.celebrateBtn.style.cssText = [
        'height:26px',
        'padding:0 12px',
        'border-radius:9999px',
        'border:0',
        'background:#3B82F6',
        'color:#FFFFFF',
        'font-size:12px',
        'font-weight:500',
        'cursor:pointer',
        'font-family:inherit'
      ].join(';');

      this.hideHatBtn = document.createElement('button');
      this.hideHatBtn.type = 'button';
      this.hideHatBtn.setAttribute('data-ag-hf-role', 'hat-card-hide');
      this.hideHatBtn.textContent = '隱藏聖誕帽';
      this.hideHatBtn.style.cssText = [
        'height:26px',
        'padding:0 10px',
        'border-radius:9999px',
        'border:1px solid transparent',
        'background:transparent',
        'font-size:12px',
        'font-weight:500',
        'cursor:pointer',
        'font-family:inherit'
      ].join(';');

      this.cardActionsEl.append(this.celebrateBtn, this.hideHatBtn);
      this.cardInner.append(topRow, this.cardActionsEl);
      this.cardWrap.appendChild(this.cardInner);

      this.btn = document.createElement('button');
      this.btn.type = 'button';
      this.btn.setAttribute('data-ag-hf-role', 'hat-button');
      this.btn.setAttribute('aria-label', '聖誕帽彩蛋（點擊展開卡片或放煙火 · 右鍵開啟選單）');
      this.btn.setAttribute('aria-expanded', 'false');
      this.btn.setAttribute('aria-controls', this.cardId);
      this.btn.title = '聖誕帽彩蛋 · 點擊互動 / 右鍵選單';
      this.btn.style.cssText = [
        'position:absolute',
        'top:0',
        'left:0',
        'width:70px',
        'padding:0',
        'margin:0',
        'border:0',
        'background:transparent',
        'cursor:pointer',
        'pointer-events:auto',
        'user-select:none',
        'outline:none',
        'border-radius:12px',
        'filter:drop-shadow(0 5px 7px rgba(0, 0, 0, 0.55))',
        'transition:opacity 240ms ease'
      ].join(';');

      this.svgBundle = buildSantaHatSvg(this.uid, resolveHatColors(null, null));
      this.btn.appendChild(this.svgBundle.svg);
      this.wrap.append(this.cardWrap, this.btn);
      this.outerEl.appendChild(this.wrap);

      this._onPointerEnter = () => this.triggerWiggle();
      this._onClick = (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        if (this.cardEnabled) {
          this.toggleCard();
        } else {
          this.triggerParty();
        }
        this.onClick?.(evt);
      };
      this._onContextMenu = (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        this.onContextMenu?.(evt);
      };
      this._onCloseCardClick = (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        this.closeCard(true);
      };
      this._onCelebrateClick = (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        this.celebrate();
      };
      this._onHideHatClick = (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        this.closeCard(false);
        this.onHideHat?.();
      };
      this._onKeyDown = (evt) => {
        if (evt.key === 'Escape' && this.cardOpen && this.cardPhase !== 'celebrated') {
          evt.preventDefault();
          evt.stopPropagation();
          this.closeCard(true);
          if (typeof document !== 'undefined' && document.hasFocus?.()) {
            this.btn.focus?.();
          }
        }
      };

      this.btn.addEventListener('pointerenter', this._onPointerEnter);
      this.btn.addEventListener('click', this._onClick);
      this.btn.addEventListener('contextmenu', this._onContextMenu);
      this.closeCardBtn.addEventListener('click', this._onCloseCardClick);
      this.celebrateBtn.addEventListener('click', this._onCelebrateClick);
      this.hideHatBtn.addEventListener('click', this._onHideHatClick);

      this._syncCardContent();
      this._applyCardSurface('dark');
      this._applyTransform(true);
    }

    _scheduleCardTimer(fn, ms) {
      const id = window.setTimeout(() => {
        this.cardTimers.delete(id);
        if (!this.disposed) fn();
      }, ms);
      this.cardTimers.add(id);
      return id;
    }

    _clearCardTimers() {
      for (const id of this.cardTimers) window.clearTimeout(id);
      this.cardTimers.clear();
    }

    _setEscListening(active) {
      if (active === this.escBound) return;
      this.escBound = active;
      if (active) {
        window.addEventListener('keydown', this._onKeyDown);
      } else {
        window.removeEventListener('keydown', this._onKeyDown);
      }
    }

    _syncCardContent() {
      const celebrated = this.cardPhase === 'celebrated';
      this.badgeEl.textContent = celebrated ? '\u2728' : '\u{1F381}';
      this.cardTitleEl.textContent = celebrated ? '節日快樂！' : '節慶點綴驚喜彩蛋';
      this.cardSubEl.textContent = celebrated
        ? '願雪花與好運常伴每一次靈感。'
        : '已為你永久留存 2026 冬日結霜與聖誕帽，突破 1 月 1 日到期限制。';
      this.cardActionsEl.style.visibility = celebrated ? 'hidden' : 'visible';
      const disableActions = !this.cardOpen || celebrated;
      this.closeCardBtn.disabled = disableActions;
      this.celebrateBtn.disabled = disableActions;
      this.hideHatBtn.disabled = disableActions;
    }

    _applyCardSurface(surface) {
      const mode = surface === 'light' ? 'light' : 'dark';
      if (mode === this._lastSurface) return;
      this._lastSurface = mode;
      if (mode === 'light') {
        this.cardInner.style.background = '#FFFFFF';
        this.cardInner.style.color = '#0F172A';
        this.cardInner.style.borderColor = 'rgba(15, 23, 42, 0.12)';
        this.cardInner.style.boxShadow = '0 -4px 16px rgba(15, 23, 42, 0.08)';
        this.cardSubEl.style.color = '#64748B';
        this.badgeEl.style.background = 'rgba(15, 23, 42, 0.06)';
        this.closeCardBtn.style.color = '#64748B';
        this.hideHatBtn.style.color = '#475569';
        this.hideHatBtn.style.borderColor = 'rgba(15, 23, 42, 0.14)';
      } else {
        this.cardInner.style.background = '#202226';
        this.cardInner.style.color = '#F4F4F5';
        this.cardInner.style.borderColor = 'rgba(255, 255, 255, 0.11)';
        this.cardInner.style.boxShadow = '0 -6px 20px rgba(0, 0, 0, 0.34)';
        this.cardSubEl.style.color = '#A1A1AA';
        this.badgeEl.style.background = 'rgba(255, 255, 255, 0.08)';
        this.closeCardBtn.style.color = '#A1A1AA';
        this.hideHatBtn.style.color = '#D4D4D8';
        this.hideHatBtn.style.borderColor = 'rgba(255, 255, 255, 0.14)';
      }
    }

    _coordsForState(open) {
      const isRight = this.position === 'right';
      const s = this.scale;
      const xMag = open ? 10 : 34;
      const baseX = isRight ? Math.round(xMag * s) : Math.round(-xMag * s);
      const baseY = open
        ? Math.round(-36 * s - this.cardHeight - this.gap)
        : Math.round(-42 * s - this.gap);
      return { isRight, s, baseX, baseY };
    }

    _baseCoords() {
      return this._coordsForState(this.cardOpen);
    }

    _applyTransform(force = false) {
      const { isRight, s, baseX, baseY } = this._baseCoords();
      const key = `${isRight ? 'R' : 'L'}|${s}|${baseX}|${baseY}`;
      if (!force && key === this._lastTransformKey) return;
      this._lastTransformKey = key;
      this.btn.style.width = `${Math.round(70 * s)}px`;
      if (isRight) {
        this.btn.style.left = 'auto';
        this.btn.style.right = '0';
        this.btn.style.transformOrigin = '38% 88%';
        this.svgBundle.svg.style.transform = 'scaleX(-1) rotate(-18deg)';
        this.svgBundle.svg.style.transformOrigin = '62% 88%';
      } else {
        this.btn.style.left = '0';
        this.btn.style.right = 'auto';
        this.btn.style.transformOrigin = '62% 88%';
        this.svgBundle.svg.style.transform = 'rotate(-18deg)';
        this.svgBundle.svg.style.transformOrigin = '62% 88%';
      }
      this.btn.style.transform = `translate(${baseX}px, ${baseY}px)`;
      this.cardWrap.style.bottom = this.gap > 0 ? `calc(100% + ${this.gap}px)` : '100%';
    }

    _animateHop(fromCoords, toCoords, opening) {
      if (this.reducedMotion || typeof this.btn.animate !== 'function') {
        this._applyTransform(true);
        return;
      }
      this.hopAnim?.cancel();
      const dir = toCoords.isRight ? -1 : 1;
      const sx = fromCoords.baseX;
      const sy = fromCoords.baseY;
      const tx = toCoords.baseX;
      const ty = toCoords.baseY;
      const midX = Math.round((sx + tx) / 2);
      const peakY = Math.min(sy, ty) - (opening ? 24 : 12);
      this.hopping = true;
      const frames = opening
        ? [
            { transform: `translate(${sx}px, ${sy}px) rotate(0deg) scale(1)`, offset: 0 },
            { transform: `translate(${sx}px, ${sy + 2}px) rotate(${-5 * dir}deg) scale(1.05, 0.9)`, offset: 0.16 },
            { transform: `translate(${midX}px, ${peakY}px) rotate(${13 * dir}deg) scale(0.97, 1.05)`, offset: 0.52 },
            { transform: `translate(${tx}px, ${ty + 1}px) rotate(${-4 * dir}deg) scale(1.06, 0.9)`, offset: 0.82 },
            { transform: `translate(${tx}px, ${ty}px) rotate(0deg) scale(1)`, offset: 1 }
          ]
        : [
            { transform: `translate(${sx}px, ${sy}px) rotate(0deg) scale(1)`, offset: 0 },
            { transform: `translate(${midX}px, ${peakY}px) rotate(${-8 * dir}deg) scale(0.98, 1.03)`, offset: 0.45 },
            { transform: `translate(${tx}px, ${ty + 1}px) rotate(${3 * dir}deg) scale(1.05, 0.92)`, offset: 0.82 },
            { transform: `translate(${tx}px, ${ty}px) rotate(0deg) scale(1)`, offset: 1 }
          ];
      const anim = this.btn.animate(frames, {
        duration: opening ? 680 : 520,
        easing: 'cubic-bezier(0.33, 0, 0.3, 1)'
      });
      this.hopAnim = anim;
      const finish = () => {
        if (this.hopAnim === anim) {
          this.hopAnim = null;
          this.hopping = false;
          this._applyTransform(true);
        }
      };
      anim.onfinish = finish;
      anim.oncancel = finish;
    }

    openCard() {
      if (this.disposed || !this.cardEnabled || this.cardOpen || this.hopping) return;
      this._clearCardTimers();
      this.cardPhase = 'offer';
      const fromCoords = this._coordsForState(false);
      this.cardHeight = this.cardInner.offsetHeight || 106;
      this.cardOpen = true;
      this.cardWrap.style.transition = this.reducedMotion ? 'none' : 'height 460ms cubic-bezier(0.22, 1, 0.36, 1)';
      this.cardWrap.style.height = `${this.cardHeight}px`;
      this.cardWrap.style.pointerEvents = 'auto';
      this.cardWrap.setAttribute('data-open', 'true');
      this.cardWrap.removeAttribute('aria-hidden');
      this.btn.setAttribute('aria-expanded', 'true');
      this._syncCardContent();
      this._setEscListening(true);

      const toCoords = this._coordsForState(true);
      this._animateHop(fromCoords, toCoords, true);
      if (this.partyBurstEnabled && !this.reducedMotion) {
        this._spawnPartyBurst();
      }
    }

    closeCard(animate = true) {
      if (this.disposed || !this.cardOpen) return;
      const fromCoords = this._coordsForState(true);
      this.cardOpen = false;
      this.cardWrap.style.transition =
        !animate || this.reducedMotion ? 'none' : 'height 460ms cubic-bezier(0.22, 1, 0.36, 1)';
      this.cardWrap.style.height = '0px';
      this.cardWrap.style.pointerEvents = 'none';
      this.cardWrap.setAttribute('data-open', 'false');
      this.cardWrap.setAttribute('aria-hidden', 'true');
      this.btn.setAttribute('aria-expanded', 'false');
      this._setEscListening(false);
      this._syncCardContent();

      const toCoords = this._coordsForState(false);
      if (animate) {
        this._animateHop(fromCoords, toCoords, false);
      } else {
        this.hopAnim?.cancel();
        this.hopping = false;
        this._applyTransform(true);
      }
    }

    toggleCard() {
      if (this.cardPhase === 'celebrated') return;
      if (this.cardOpen) this.closeCard(true);
      else this.openCard();
    }

    celebrate() {
      if (this.disposed || this.cardPhase === 'celebrated') return;
      this._clearCardTimers();
      this.cardPhase = 'celebrated';
      this._syncCardContent();
      if (this.partyBurstEnabled && !this.reducedMotion) {
        this._spawnPartyBurst();
      }
      this.onCelebrate?.();
      this._scheduleCardTimer(() => {
        this.closeCard(true);
        this._scheduleCardTimer(() => {
          this.cardPhase = 'offer';
          this._syncCardContent();
        }, this.reducedMotion ? 0 : 480);
      }, 1600);
    }

    setGap(gap) {
      const next = Number(gap) || 0;
      if (next === this.gap) return;
      this.gap = next;
      if (!this.hopping) this._applyTransform();
    }

    update({ visible, cardEnabled, surface, position, scale, gap, reducedMotion, partyBurst, colors }) {
      if (this.disposed) return;
      const nextDisplay = visible ? '' : 'none';
      if (nextDisplay !== this._lastDisplay) {
        this._lastDisplay = nextDisplay;
        this.wrap.style.display = nextDisplay;
      }
      this.cardEnabled = Boolean(cardEnabled);
      this.position = position === 'right' ? 'right' : 'left';
      this.scale = clampRange(scale, 0.6, 1.5, 1.0);
      this.gap = Number(gap) || 0;
      this.reducedMotion = Boolean(reducedMotion);
      this.partyBurstEnabled = Boolean(partyBurst);
      this.cardWrap.style.display = this.cardEnabled ? '' : 'none';
      if ((!visible || !this.cardEnabled) && this.cardOpen) {
        this._clearCardTimers();
        this.cardPhase = 'offer';
        this.closeCard(false);
      }
      if (surface) this._applyCardSurface(surface);
      if (colors) this.svgBundle.setColors(colors);
      if (!this.hopping) this._applyTransform();
    }

    triggerWiggle() {
      if (this.disposed || this.reducedMotion || this.cardPhase === 'celebrated' || typeof this.svgBundle.svg.animate !== 'function') {
        return;
      }
      this.wiggleAnim?.cancel();
      const prefix = this.position === 'right' ? 'scaleX(-1) ' : '';
      const anim = this.svgBundle.svg.animate(
        [
          { transform: `${prefix}rotate(-18deg)`, offset: 0 },
          { transform: `${prefix}rotate(-25deg)`, offset: 0.3 },
          { transform: `${prefix}rotate(-14deg)`, offset: 0.65 },
          { transform: `${prefix}rotate(-18deg)`, offset: 1 }
        ],
        { duration: 550, easing: 'ease-in-out' }
      );
      this.wiggleAnim = anim;
      const done = () => {
        if (this.wiggleAnim === anim) this.wiggleAnim = null;
      };
      anim.onfinish = done;
      anim.oncancel = done;
    }

    triggerParty() {
      if (this.disposed) return;
      if (this.partyBurstEnabled && !this.reducedMotion) {
        this._spawnPartyBurst();
      }
      if (this.reducedMotion || this.hopping || typeof this.btn.animate !== 'function') return;
      const base = this._baseCoords();
      const dir = base.isRight ? -1 : 1;
      this._animateHop(base, { ...base, baseX: base.baseX }, true);
      void dir;
    }

    _spawnPartyBurst() {
      if (this.activeBursts.size >= 2) return;
      const isRight = this.position === 'right';
      const dir = isRight ? -1 : 1;
      const topY = (this.cardOpen ? -8 - this.cardHeight : -8) - this.gap;
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.setAttribute('data-ag-hf-role', 'hat-party-burst');
      host.style.cssText = isRight
        ? `pointer-events:none;position:absolute;right:26px;top:${topY}px;width:0;height:0;z-index:6;overflow:visible;user-select:none;`
        : `pointer-events:none;position:absolute;left:26px;top:${topY}px;width:0;height:0;z-index:6;overflow:visible;user-select:none;`;
      this.wrap.appendChild(host);
      this.activeBursts.add(host);

      const anims = [];
      let maxTotalMs = 0;
      for (let i = 0; i < PARTY_BURST_SPECS.length; i++) {
        const sp = PARTY_BURST_SPECS[i];
        const el = document.createElement('span');
        el.textContent = sp.emoji;
        el.style.cssText = `position:absolute;left:0;top:0;display:block;line-height:1;font-size:${sp.fontSizePx}px;opacity:0;`;
        host.appendChild(el);
        if (typeof el.animate === 'function') {
          const px = sp.peakX * dir;
          const ex = sp.endX * dir;
          const rot = sp.rotateDeg * dir;
          const delay = 120 + sp.delayMs;
          maxTotalMs = Math.max(maxTotalMs, delay + sp.durationMs);
          const a = el.animate(
            [
              { transform: 'translate(-50%, -50%) scale(0.25) rotate(0deg)', opacity: 0, offset: 0 },
              {
                transform: `translate(calc(-50% + ${Math.round(px * 0.62)}px), calc(-50% + ${Math.round(sp.peakY * 0.68)}px)) scale(1.08) rotate(${Math.round(rot * 0.55)}deg)`,
                opacity: 1,
                offset: 0.24
              },
              {
                transform: `translate(calc(-50% + ${px}px), calc(-50% + ${sp.peakY}px)) scale(1) rotate(${Math.round(rot * 0.85)}deg)`,
                opacity: 1,
                offset: 0.58
              },
              {
                transform: `translate(calc(-50% + ${ex}px), calc(-50% + ${sp.endY}px)) scale(0.86) rotate(${rot}deg)`,
                opacity: 0,
                offset: 1
              }
            ],
            { duration: sp.durationMs, delay, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
          );
          anims.push(a);
        }
      }

      const cleanupTimer = window.setTimeout(() => {
        for (let i = 0; i < anims.length; i++) {
          try {
            anims[i].cancel();
          } catch {}
        }
        host.remove();
        this.activeBursts.delete(host);
      }, maxTotalMs + 80);
      host._cleanupTimer = cleanupTimer;
    }

    destroy() {
      if (this.disposed) return;
      this.disposed = true;
      this._clearCardTimers();
      this._setEscListening(false);
      this.wiggleAnim?.cancel();
      this.hopAnim?.cancel();
      for (const host of this.activeBursts) {
        if (host._cleanupTimer) window.clearTimeout(host._cleanupTimer);
        host.remove();
      }
      this.activeBursts.clear();
      this.btn.removeEventListener('pointerenter', this._onPointerEnter);
      this.btn.removeEventListener('click', this._onClick);
      this.btn.removeEventListener('contextmenu', this._onContextMenu);
      this.closeCardBtn.removeEventListener('click', this._onCloseCardClick);
      this.celebrateBtn.removeEventListener('click', this._onCelebrateClick);
      this.hideHatBtn.removeEventListener('click', this._onHideHatClick);
      this.wrap.remove();
    }
  }

  // Frost grow/melt redraw gate (see stepFrost). 9.5 ms keeps every frame on displays up to ~105 Hz.
  const FROST_MIN_DRAW_INTERVAL_MS = 9.5;
  const FROST_MIN_DRAW_DELTA = 0.002;
  const LIVE_GRADIENT_INTERVAL_MS = 100;

  function attachHolidayFrost({
    outerEl,
    cardEl,
    inputEl = null,
    config: initialConfig = {},
    onDismiss = null,
    onHideHat = null,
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

    const frostWrap = document.createElement('div');
    frostWrap.setAttribute('aria-hidden', 'true');
    frostWrap.setAttribute('data-ag-hf-role', 'frost');
    frostWrap.style.cssText =
      'pointer-events:none;position:absolute;inset:0;z-index:-1;overflow:hidden;border-radius:inherit;';
    const frostCanvas = document.createElement('canvas');
    frostCanvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;';
    frostWrap.appendChild(frostCanvas);
    cardEl.insertBefore(frostWrap, cardEl.firstChild);

    const snowWrap = document.createElement('div');
    snowWrap.setAttribute('data-ag-hf-role', 'snow');
    snowWrap.style.cssText =
      'pointer-events:none;position:absolute;inset:0;z-index:2;contain:layout;overflow:visible;';
    const snowCanvas = document.createElement('canvas');
    snowCanvas.setAttribute('aria-hidden', 'true');
    snowCanvas.style.cssText = 'position:absolute;display:block;pointer-events:none;';
    snowWrap.appendChild(snowCanvas);

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.setAttribute('data-ag-hf-role', 'dismiss');
    dismissBtn.setAttribute('aria-label', 'Hide Seasonal Touches');
    dismissBtn.title = '隱藏節慶點綴（右鍵點擊雪脊開啟選單）';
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

    const ridgeHit = document.createElement('div');
    ridgeHit.setAttribute('data-ag-hf-role', 'ridge-hit');
    ridgeHit.title =
      typeof onOpenSettings === 'function' ? '節慶點綴 — 右鍵開啟快捷選單' : '節慶點綴 — 右鍵隱藏特效';
    ridgeHit.style.cssText =
      'position:absolute;left:16px;right:16px;height:10px;top:-4px;pointer-events:auto;background:transparent;';
    snowWrap.appendChild(ridgeHit);

    outerEl.insertBefore(snowWrap, outerEl.firstChild);

    const frostRenderer = new FrostCrystalRenderer();
    const snowSim = new SnowRidgeSimulation(42);
    const hatOverlay = new HolidayHatOverlay(outerEl, {
      onClick: () => {
        if (isAnimatingAllowed() && config.enabled && config.snowEnabled) {
          snowSim.triggerPuff(10, 0.12, false);
          scheduleSnowNext();
        }
      },
      onCelebrate: () => {
        if (isAnimatingAllowed() && config.enabled && config.snowEnabled) {
          snowSim.triggerPuff(22, 0.04, false);
          scheduleSnowNext();
        }
      },
      onHideHat: () => {
        if (typeof onHideHat === 'function') {
          onHideHat();
        } else {
          config = normalizeConfig({ ...config, hatEnabled: false });
          refreshAll(false);
        }
      },
      onContextMenu: (evt) => {
        if (typeof onOpenSettings === 'function') {
          onOpenSettings(evt);
        } else if (typeof onDismiss === 'function') {
          onDismiss();
        }
      }
    });

    let frostCtx = null;
    let frostW = 0;
    let frostH = 0;
    let frostDpr = getDevicePixelRatio();
    let tlRadius = 18;
    let trRadius = 18;
    let blRadius = 18;
    let brRadius = 18;
    let textLen = readInputLength(inputEl);
    let targetGrowth = computeWarmthRetention(textLen, config.meltCharCount, config.typingMelt);
    let currentGrowth = reducedMotion ? 1 : 0;
    let frostRaf = 0;
    let frostTimer = null;
    let frostLastTs = 0;
    // Redraw gate for the grow/melt loop (see stepFrost).
    let frostLastDrawTs = 0;
    let frostDrawnGrowth = -1;

    let snowCtx = null;
    let snowDpr = getDevicePixelRatio();
    let snowLastWidth = 0;
    let snowLastGap = null;
    let snowRaf = 0;
    let snowTimer = null;
    let snowLastTs = 0;
    let isIntersecting = true;
    let windowFocused = typeof document === 'undefined' ? true : document.hasFocus();
    let cachedVisuals = null;
    let cachedVisualsKey = '';
    // Signature of the picture currently on the frost canvas ('' = unknown or just reallocated).
    let frostDrawnKey = '';
    let frostRefreshOwed = false; // a forced layout was asked for while the card had no box
    let lastPuffAt = 0;
    let hoverRaf = 0;
    let pointerX = -1;
    let pointerY = -1;
    // Composer text is read lazily: input events only set textDirty, the read happens once per frame.
    let textDirty = false;
    let inputReadRaf = 0;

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

    function isLiveGradientActive() {
      return (
        !reducedMotion &&
        config.customColorEnabled &&
        config.colorMode === 'gradient' &&
        config.gradientShiftSpeed > 0
      );
    }

    function getVisuals(timeSec = 0) {
      if (isLiveGradientActive()) {
        return resolveEffectiveVisuals(config, currentSurface, timeSec, true);
      }
      if (!cachedVisuals) {
        cachedVisuals = resolveEffectiveVisuals(config, currentSurface, 0, true);
        cachedVisualsKey = '';
      }
      return cachedVisuals;
    }

    function invalidateVisuals() {
      cachedVisuals = null;
      cachedVisualsKey = '';
    }

    /**
     * Everything FrostCrystalRenderer.render() is fed, as one string. Two equal keys mean the canvas
     * already shows that exact picture. A live (time-varying) gradient is never memoised.
     */
    function frostPictureKey(vis) {
      if (vis !== cachedVisuals) return '';
      if (!cachedVisualsKey) {
        cachedVisualsKey = JSON.stringify([vis.palette, vis.cornerStyle, vis.cornerLayout, vis.gradient]);
      }
      const growth = reducedMotion ? 1 : currentGrowth;
      return `${cachedVisualsKey}|${frostW}x${frostH}@${frostDpr}|${tlRadius},${trRadius},${blRadius},${brRadius}|${growth}|${config.frostIntensity}`;
    }

    function isAnimatingAllowed() {
      return !disposed && !reducedMotion && isIntersecting && !document.hidden && windowFocused;
    }

    function applyVisibility() {
      const showAll = config.enabled;
      frostWrap.style.display = showAll && config.frostEnabled ? '' : 'none';
      snowWrap.style.display = showAll && config.snowEnabled ? '' : 'none';
      dismissBtn.style.display = showAll && config.showDismissButton ? 'flex' : 'none';
      hatOverlay.update({
        visible: showAll && config.hatEnabled,
        cardEnabled: config.hatCardEnabled,
        surface: currentSurface,
        position: config.hatPosition,
        scale: config.hatScale,
        gap: computeGap(),
        reducedMotion,
        partyBurst: config.hatPartyBurst,
        colors: resolveHatColors(config, getVisuals(0))
      });
    }

    function drawFrostFrame(timeSec = performance.now() / 1000, onlyIfChanged = false) {
      if (disposed || !config.enabled || !config.frostEnabled || frostW <= 0 || frostH <= 0) return;
      const nextDpr = getDevicePixelRatio();
      if (nextDpr !== frostDpr) {
        frostDpr = nextDpr;
        frostCtx = resizeCanvas(frostCanvas, frostW, frostH, frostDpr);
        frostDrawnKey = '';
      }
      if (!frostCtx) return;
      const vis = getVisuals(timeSec);
      const pictureKey = frostPictureKey(vis);
      if (onlyIfChanged && pictureKey !== '' && pictureKey === frostDrawnKey) return;
      clearCanvas(frostCtx, frostDpr);
      frostRenderer.render({
        ctx: frostCtx,
        width: frostW,
        height: frostH,
        growth: reducedMotion ? 1 : currentGrowth,
        topLeftRadius: tlRadius,
        topRightRadius: trRadius,
        bottomLeftRadius: blRadius,
        bottomRightRadius: brRadius,
        palette: vis.palette,
        intensity: config.frostIntensity,
        cornerStyle: vis.cornerStyle,
        cornerLayout: vis.cornerLayout,
        gradient: vis.gradient
      });
      frostDrawnKey = pictureKey;
      frostDrawnGrowth = currentGrowth;
    }

    function stopFrostLoop() {
      if (frostRaf) {
        window.cancelAnimationFrame(frostRaf);
        frostRaf = 0;
      }
      if (frostTimer !== null) {
        window.clearTimeout(frostTimer);
        frostTimer = null;
      }
      frostLastTs = 0;
    }

    function stepFrost(ts) {
      frostRaf = 0;
      if (disposed || document.hidden || !isIntersecting || !config.enabled || !config.frostEnabled) {
        frostLastTs = 0;
        return;
      }
      const dt = frostLastTs > 0 ? Math.min(0.05, (ts - frostLastTs) / 1000) : 0.016;
      frostLastTs = ts;
      const diff = targetGrowth - currentGrowth;
      const melting = Math.abs(diff) > 0.003;
      if (melting) {
        const rate = diff > 0 ? 1.1 : 3.4;
        currentGrowth += diff * Math.min(1, dt * rate);
      } else if (currentGrowth !== targetGrowth) {
        currentGrowth = targetGrowth;
      }
      // The growth is integrated on every frame, but a full repaint of the layer (~2,600 canvas calls)
      // is only worth it when the picture can differ: at most one repaint per FROST_MIN_DRAW_INTERVAL_MS
      // (so 120/144/240 Hz panels do not repaint a multi-second fade faster than ~60-80 fps) and only
      // once the growth has moved by FROST_MIN_DRAW_DELTA (0.002 = a quarter pixel of reach and half an
      // 8-bit alpha step, which trims the long sub-perceptual tail of the exponential approach). The
      // settling frame (!melting) is always painted, exactly on target. A moving gradient changes colour
      // on its own and keeps the cadence it has at rest.
      if (
        !melting ||
        (isLiveGradientActive() && ts - frostLastDrawTs >= LIVE_GRADIENT_INTERVAL_MS) ||
        (ts - frostLastDrawTs >= FROST_MIN_DRAW_INTERVAL_MS &&
          Math.abs(currentGrowth - frostDrawnGrowth) >= FROST_MIN_DRAW_DELTA)
      ) {
        drawFrostFrame(ts / 1000);
        frostLastDrawTs = ts;
      }

      if (melting) {
        frostRaf = window.requestAnimationFrame(stepFrost);
      } else if (isLiveGradientActive() && windowFocused) {
        frostLastTs = 0;
        if (frostTimer === null) {
          frostTimer = window.setTimeout(() => {
            frostTimer = null;
            if (isAnimatingAllowed() && config.enabled && config.frostEnabled && !frostRaf) {
              frostRaf = window.requestAnimationFrame(stepFrost);
            }
          }, LIVE_GRADIENT_INTERVAL_MS);
        }
      } else {
        frostLastTs = 0;
      }
    }

    /**
     * An unfocused window never animates. Jump straight to the settled growth so the corners show the
     * right picture (a composer attached in the background would otherwise stay empty) without a loop.
     * Returns true when the growth changed and the frost needs one repaint.
     */
    function settleFrostIfUnfocused() {
      if (windowFocused || reducedMotion || currentGrowth === targetGrowth) return false;
      currentGrowth = targetGrowth;
      return true;
    }

    function scheduleFrostAnim() {
      if (disposed || reducedMotion || document.hidden || !isIntersecting || !config.enabled || !config.frostEnabled) {
        return;
      }
      if (!windowFocused) {
        if (settleFrostIfUnfocused()) drawFrostFrame();
        return;
      }
      const needsLoop = Math.abs(targetGrowth - currentGrowth) > 0.003 || (isLiveGradientActive() && windowFocused);
      if (needsLoop && !frostRaf && frostTimer === null) {
        frostLastTs = 0;
        frostRaf = window.requestAnimationFrame(stepFrost);
      }
    }

    /** Under reduced motion the frost is painted fully grown and the melt is a plain opacity fade. */
    function syncFrostOpacity() {
      if (reducedMotion) {
        frostCanvas.style.transition = 'opacity 220ms ease';
        frostCanvas.style.opacity = targetGrowth.toFixed(3);
      } else {
        frostCanvas.style.transition = '';
        frostCanvas.style.opacity = '1';
      }
    }

    function syncFrostLayout(force = false) {
      const w = frostWrap.clientWidth || cardEl.clientWidth;
      const h = frostWrap.clientHeight || cardEl.clientHeight;
      if (w <= 0 || h <= 0) {
        // No box right now (an ancestor is hidden). Make sure a forced refresh happens once it is back,
        // even if it comes back at the same size.
        if (force) frostRefreshOwed = true;
        return;
      }
      const cs = window.getComputedStyle(cardEl);
      const tl = parseRadiusPx(cs, 'borderTopLeftRadius', 18);
      const tr = parseRadiusPx(cs, 'borderTopRightRadius', 18);
      const bl = parseRadiusPx(cs, 'borderBottomLeftRadius', 18);
      const br = parseRadiusPx(cs, 'borderBottomRightRadius', 18);
      const dpr = getDevicePixelRatio();
      if (
        !force &&
        !frostRefreshOwed &&
        frostCtx &&
        w === frostW &&
        h === frostH &&
        dpr === frostDpr &&
        tl === tlRadius &&
        tr === trRadius &&
        bl === blRadius &&
        br === brRadius
      ) {
        // Same box as the last layout (the initial ResizeObserver callback, or only the outer element
        // changed). Assigning canvas.width would throw the backing store away and force a full repaint.
        scheduleFrostAnim();
        return;
      }
      tlRadius = tl;
      trRadius = tr;
      blRadius = bl;
      brRadius = br;
      frostRefreshOwed = false;
      frostW = w;
      frostH = h;
      frostDpr = dpr;
      frostCtx = resizeCanvas(frostCanvas, w, h, frostDpr);
      frostDrawnKey = '';
      syncFrostOpacity();
      settleFrostIfUnfocused();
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
      const vis = getVisuals(performance.now() / 1000);
      snowSim.stepAndDraw(snowCtx, 0, 0, vis.palette, vis.particleShape, {
        ridgeStyle: vis.ridgeStyle,
        gradient: vis.gradient,
        // While the loop is running, a redraw between two ticks must not wipe the falling flakes.
        keepParticles: isAnimatingAllowed()
      });
    }

    function scheduleSnowNext() {
      if (!isAnimatingAllowed() || !config.enabled || !config.snowEnabled) {
        return;
      }
      if (snowSim.hasActivePuffs()) {
        if (snowTimer !== null) {
          window.clearTimeout(snowTimer);
          snowTimer = null;
        }
        if (!snowRaf) snowRaf = window.requestAnimationFrame(stepSnow);
      } else if (!snowRaf && snowTimer === null) {
        // Ambient snow cadence, the same as the official effect: a ~70 ms timer followed by an animation
        // frame, i.e. 12 fps on a 60 Hz display. Ramps to the display rate while puffs are in flight.
        snowTimer = window.setTimeout(() => {
          snowTimer = null;
          if (isAnimatingAllowed() && config.enabled && config.snowEnabled) {
            if (!snowRaf) snowRaf = window.requestAnimationFrame(stepSnow);
          } else {
            snowLastTs = 0;
          }
        }, 68);
      }
    }

    function stepSnow(ts) {
      snowRaf = 0;
      if (!isAnimatingAllowed() || !config.enabled || !config.snowEnabled) {
        snowLastTs = 0;
        return;
      }
      const dt = snowLastTs > 0 ? Math.min(0.1, (ts - snowLastTs) / 1000) : 0.016;
      snowLastTs = ts;
      if (getDevicePixelRatio() !== snowDpr) syncSnowLayout(true);
      if (snowCtx) {
        clearCanvas(snowCtx, snowDpr);
        const vis = getVisuals(ts / 1000);
        snowSim.stepAndDraw(snowCtx, ts / 1000, dt, vis.palette, vis.particleShape, {
          ridgeStyle: vis.ridgeStyle,
          gradient: vis.gradient,
          // A keystroke can step the snow a second time in the same frame (dt = 0): repaint, not wipe.
          keepParticles: true
        });
      }
      scheduleSnowNext();
    }

    function startSnowLoop() {
      if (!isAnimatingAllowed() || !config.enabled || !config.snowEnabled) {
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
      if (!force && width === snowLastWidth && dpr === snowDpr && gap === snowLastGap) return false;

      snowLastWidth = width;
      snowLastGap = gap;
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
      hatOverlay.setGap(gap);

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

      const nextTarget = computeWarmthRetention(textLen, config.meltCharCount, config.typingMelt);
      if (nextTarget !== targetGrowth) {
        targetGrowth = nextTarget;
        if (reducedMotion) {
          frostCanvas.style.opacity = targetGrowth.toFixed(3);
        } else {
          scheduleFrostAnim();
        }
      }

      // Puffs are only queued while they can actually play (same rule as the official effect); queued
      // while parked they would never be stepped and would all fire at once on the next focus.
      if (isAnimatingAllowed() && config.enabled && config.snowEnabled) {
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
      if (textDirty && inputEl && config.enabled) {
        // Text changed while the effect was disabled or the document hidden (no frame ran to read it):
        // catch up with one read, without puffs. targetGrowth is recomputed from textLen below.
        textDirty = false;
        textLen = Math.max(0, Number(readInputLength(inputEl)) || 0);
      }
      currentSurface = resolveSurface();
      invalidateVisuals();
      reducedMotion = config.respectReducedMotion && prefersReducedMotionNow();
      if (reducedMotion) {
        // The preference (or respectReducedMotion) can flip while a loop is running or puffs are queued.
        stopFrostLoop();
        snowSim.clearPuffs();
      }
      snowSim.setDensity(config.snowDensity);
      snowSim.setPhysics({
        fallSpeed: config.fallSpeed,
        windSway: config.windSway,
        particleScale: config.particleScale
      });
      applyVisibility();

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
          syncFrostLayout(true);
        } else {
          syncFrostOpacity();
          settleFrostIfUnfocused();
          // Most config changes (snow sliders, toggles) leave the frost picture untouched.
          drawFrostFrame(undefined, true);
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

    // One keystroke reaches us three times ('input', the MutationObserver, 'keyup'). Reading innerText
    // inside those handlers forces a synchronous layout in the middle of the host's own key handling, so
    // the handlers only mark the text dirty and a single read happens in the next animation frame, where
    // layout is about to be computed anyway. A disabled (or yielding) effect does not read at all.
    function readPendingText(ts) {
      inputReadRaf = 0;
      if (disposed || !textDirty || !inputEl || !config.enabled) return;
      textDirty = false;
      const frostWasIdle = !frostRaf && frostTimer === null;
      const snowFrameWasPending = snowRaf !== 0;
      if (clearedBeforeRead) {
        clearedBeforeRead = false;
        // The text was sent (and possibly followed by new text) between two frames.
        textLen = Math.max(textLen, 2);
        handleTextLengthChange(0);
      }
      handleTextLengthChange(readInputLength(inputEl));
      if (typeof ts !== 'number') return;
      // The read moved from the event handler into this frame. Run the steps it scheduled right now
      // rather than one frame later, so the melt and the puffs start on the same frame as before.
      if (frostWasIdle && frostRaf) {
        window.cancelAnimationFrame(frostRaf);
        stepFrost(ts);
      }
      if (!snowFrameWasPending && snowRaf) {
        window.cancelAnimationFrame(snowRaf);
        stepSnow(ts);
      }
    }

    // Longest text seen since the last read, and whether it was emptied since. The cheap check below does
    // not touch layout; it only has to notice a submit that a read once per frame would miss.
    let longestSinceRead = 0;
    let clearedBeforeRead = false;

    const onInputEvent = () => {
      if (!inputEl || disposed) return;
      if (!textDirty) {
        longestSinceRead = textLen;
        clearedBeforeRead = false;
      }
      textDirty = true;
      const roughLen = (typeof inputEl.value === 'string' ? inputEl.value : inputEl.textContent || '')
        .replace(/\u200b/g, '')
        .trim().length;
      if (roughLen === 0 && longestSinceRead >= 2) clearedBeforeRead = true;
      longestSinceRead = Math.max(longestSinceRead, roughLen);
      if (!config.enabled || inputReadRaf) return;
      inputReadRaf = window.requestAnimationFrame(readPendingText);
    };

    let inputMutationObserver = null;
    if (inputEl) {
      inputEl.addEventListener('input', onInputEvent, { passive: true });
      inputEl.addEventListener('keyup', onInputEvent, { passive: true });
      if (typeof MutationObserver === 'function') {
        inputMutationObserver = new MutationObserver(onInputEvent);
        inputMutationObserver.observe(inputEl, { characterData: true, childList: true, subtree: true });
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
                scheduleFrostAnim();
                startSnowLoop();
              } else {
                stopFrostLoop();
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

    const onContextRestored = () => {
      frostDrawnKey = ''; // the bitmap is blank, even if the layer is off right now and not repainted below
      refreshAll(true);
    };
    frostCanvas.addEventListener('contextrestored', onContextRestored);
    snowCanvas.addEventListener('contextrestored', onContextRestored);

    const unwatchDpr = watchDevicePixelRatio(() => refreshAll(true));

    // Follow the OS "reduce motion" switch live, like the official effect does, instead of waiting for
    // the next config change or tab switch to notice it.
    let motionQuery = null;
    const onMotionPreferenceChange = () => refreshAll(true);
    if (typeof window.matchMedia === 'function') {
      try {
        motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        motionQuery?.addEventListener?.('change', onMotionPreferenceChange);
      } catch {
        motionQuery = null;
      }
    }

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

    const onWindowBlur = () => {
      windowFocused = false;
      stopFrostLoop();
      stopSnowLoop();
      snowSim.clearPuffs();
      if (config.enabled && config.frostEnabled && settleFrostIfUnfocused()) drawFrostFrame();
      drawStaticSnow();
      onPointerLeave();
    };
    const onWindowFocus = () => {
      windowFocused = true;
      if (!document.hidden && isIntersecting) {
        scheduleFrostAnim();
        startSnowLoop();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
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

    snowSim.setDensity(config.snowDensity);
    snowSim.setPhysics({
      fallSpeed: config.fallSpeed,
      windSway: config.windSway,
      particleScale: config.particleScale
    });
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
        // Same rule as the internal context sync and the official effect: snap when the ridge could never
        // settle (reduced motion, hidden document, off-screen, layer switched off or yielding), otherwise avalanche puffs would never
        // expire. A merely unfocused window keeps the transition for when its loop resumes, but the
        // parked picture is repainted now.
        const layerOff = !config.enabled || !config.snowEnabled;
        const snap = Boolean(opts && opts.snap) || reducedMotion || document.hidden || !isIntersecting || layerOff;
        snowSim.setSnowpack(fraction, { ...(opts || {}), snap });
        if (snap || !isAnimatingAllowed()) drawStaticSnow();
        else scheduleSnowNext();
      },
      triggerBurst(count = 22, collapseBase = false) {
        if (!config.enabled || !config.snowEnabled || !isAnimatingAllowed()) return;
        snowSim.triggerPuff(count, collapseBase ? 0.14 : 0.04, collapseBase);
        scheduleSnowNext();
      },
      triggerHatParty() {
        if (!config.enabled || !config.hatEnabled) return;
        hatOverlay.triggerParty();
      },
      refreshTheme() {
        const nextSurface = resolveSurface();
        if (nextSurface !== currentSurface) {
          currentSurface = nextSurface;
          invalidateVisuals();
          drawFrostFrame();
          drawStaticSnow();
          applyVisibility();
        }
        // A theme can add or remove the frame the ridge sits on.
        if (syncSnowLayout()) drawStaticSnow();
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
        if (inputReadRaf) window.cancelAnimationFrame(inputReadRaf);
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
        window.removeEventListener('blur', onWindowBlur);
        window.removeEventListener('focus', onWindowFocus);
        document.documentElement.removeEventListener('pointerleave', onPointerLeave);
        dismissBtn.removeEventListener('click', onDismissClick);
        ridgeHit.removeEventListener('contextmenu', onRidgeContextMenu);
        unwatchDpr();
        motionQuery?.removeEventListener?.('change', onMotionPreferenceChange);
        hatOverlay.destroy();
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

  const PRESET_SCHEMA_ID = 'antigravity-holiday-frost/preset/v1';
  const PRESET_FORMAT_VERSION = 1;
  const MAX_PRESET_BYTES = 16 * 1024;
  const MAX_JSON_DEPTH = 4;
  const MAX_JSON_KEYS = 64;
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const STRICT_HEX_RE = /^#[0-9A-Fa-f]{6}$/;

  // Closed allowlist of what a preset may carry. The per-machine accessibility / scope preferences
  // (respectReducedMotion, targetScope, surfaceMode) are deliberately absent: a shared preset must not
  // override them. Older presets still contain them; on import they land in ignoredKeys.
  // Keep this list identical to IMPORTABLE_SETTING_KEYS in preset-io.mjs.
  const IMPORTABLE_KEYS = Object.freeze([
    'enabled',
    'theme',
    'frostEnabled',
    'snowEnabled',
    'hatEnabled',
    'hatCardEnabled',
    'hatPosition',
    'hatScale',
    'hatPartyBurst',
    'hatColorMode',
    'frostIntensity',
    'snowDensity',
    'snowpackLevel',
    'followContextUsage',
    'typingMelt',
    'meltCharCount',
    'typingPuffs',
    'submitBurst',
    'showDismissButton',
    'nativeBehavior',
    'customColorEnabled',
    'colorMode',
    'primaryColor',
    'secondaryColor',
    'accentColor',
    'gradientType',
    'gradientAngle',
    'gradientShiftSpeed',
    'cornerStyle',
    'cornerLayout',
    'particleShape',
    'ridgeStyle',
    'fallSpeed',
    'windSway',
    'particleScale'
  ]);
  const IMPORTABLE_SET = new Set(IMPORTABLE_KEYS);
  const PRESET_BOOL_KEYS = new Set([
    'enabled',
    'frostEnabled',
    'snowEnabled',
    'hatEnabled',
    'hatCardEnabled',
    'hatPartyBurst',
    'followContextUsage',
    'typingMelt',
    'typingPuffs',
    'submitBurst',
    'showDismissButton',
    'customColorEnabled'
  ]);
  const PRESET_COLOR_KEYS = new Set(['primaryColor', 'secondaryColor', 'accentColor']);
  // Keys that decide what the effect looks like, and the subset whose default value is the official style.
  const PRESET_LOOK_KEYS = [
    'theme',
    'customColorEnabled',
    'cornerStyle',
    'cornerLayout',
    'particleShape',
    'ridgeStyle',
    'hatPosition',
    'hatColorMode'
  ];
  const PRESET_STYLE_KEYS = [
    'cornerStyle',
    'cornerLayout',
    'particleShape',
    'ridgeStyle',
    'hatPosition',
    'hatColorMode'
  ];
  const PRESET_ENUMS = Object.freeze({
    theme: Object.keys(THEMES),
    nativeBehavior: ['yield', 'replace', 'coexist'],
    hatPosition: VALID_HAT_POSITIONS,
    hatColorMode: VALID_HAT_COLOR_MODES,
    colorMode: ['solid', 'gradient'],
    gradientType: VALID_GRADIENT_TYPES,
    cornerStyle: VALID_CORNER_STYLES,
    cornerLayout: VALID_CORNER_LAYOUTS,
    particleShape: VALID_PARTICLE_SHAPES,
    ridgeStyle: VALID_RIDGE_STYLES
  });
  const PRESET_NUMBERS = Object.freeze({
    frostIntensity: [0.1, 1.8],
    hatScale: [0.6, 1.5],
    snowDensity: [0.2, 2.0],
    snowpackLevel: [0, 1],
    meltCharCount: [6, 80],
    gradientAngle: [0, 360],
    gradientShiftSpeed: [0, 2.0],
    fallSpeed: [0.2, 2.5],
    windSway: [0, 2.5],
    particleScale: [0.5, 2.0]
  });

  // Characters that must never reach the UI from a preset file: C0/C1 controls (Cc), invisible format
  // characters such as bidi overrides, zero-width joiners, BOM and tag characters (Cf), private-use code
  // points (Co), line / paragraph separators (Zl, Zp), lone surrogates (Cs; with the `u` flag a valid
  // pair is one code point and is kept) and the HTML-special characters.
  const UNSAFE_META_CHARS_RE = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}<>'"`\\]/gu;
  const SAFE_VERSION_TOKEN_RE = /^[0-9A-Za-z._+-]{1,16}$/;

  // Clean a short display string taken from a preset. maxLen counts code points, so no character is cut in half.
  function sanitizeMetaText(raw, maxLen = 48) {
    if (typeof raw !== 'string') return '';
    const cleaned = raw.replace(UNSAFE_META_CHARS_RE, '').trim();
    return Array.from(cleaned).slice(0, maxLen).join('');
  }

  // The preset's formatVersion as it may be shown in an error: a finite number or a short plain token.
  // Anything else (long text, sentences, markup, control characters) is not echoed at all.
  function describeFormatVersion(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (typeof value === 'string' && SAFE_VERSION_TOKEN_RE.test(value)) return value;
    return '';
  }

  function inspectJsonSafety(node, depth = 0, counter = { keys: 0 }) {
    if (depth > MAX_JSON_DEPTH) return 'JSON 嵌套層數過深（上限 4 層）';
    if (node === null || typeof node !== 'object') return null;
    if (Array.isArray(node)) return '設定檔不允許包含陣列結構';
    const ownKeys = Object.keys(node);
    counter.keys += ownKeys.length;
    if (counter.keys > MAX_JSON_KEYS) return `JSON 欄位數量超過上限（最多 ${MAX_JSON_KEYS} 個）`;
    for (let i = 0; i < ownKeys.length; i++) {
      const k = ownKeys[i];
      if (FORBIDDEN_KEYS.has(k)) return `偵測到危險原型鍵名 "${k}"，已拒絕導入`;
      const err = inspectJsonSafety(node[k], depth + 1, counter);
      if (err) return err;
    }
    return null;
  }

  function isCustomLook(cfg) {
    return (
      THEMES[cfg.theme]?.source !== 'official' ||
      cfg.customColorEnabled === true ||
      PRESET_STYLE_KEYS.some((key) => cfg[key] !== DEFAULT_CONFIG[key])
    );
  }

  function exportPresetJson(configObj, meta = {}) {
    const norm = normalizeConfig(configObj);
    const settings = {};
    for (let i = 0; i < IMPORTABLE_KEYS.length; i++) {
      const k = IMPORTABLE_KEYS[i];
      settings[k] = norm[k];
    }
    return (
      JSON.stringify(
        {
          $schema: PRESET_SCHEMA_ID,
          formatVersion: PRESET_FORMAT_VERSION,
          exportedAt: new Date().toISOString(),
          meta: { name: sanitizeMetaText(meta?.name || norm.theme, 48) || norm.theme },
          settings
        },
        null,
        2
      ) + '\n'
    );
  }

  function importPresetJson(rawText, baseConfig = DEFAULT_CONFIG) {
    if (typeof rawText !== 'string') return { ok: false, error: '無效的設定檔內容（非純文字）' };
    const byteLen =
      typeof TextEncoder === 'function' ? new TextEncoder().encode(rawText).length : rawText.length * 2;
    if (byteLen === 0) return { ok: false, error: '設定檔為空白' };
    if (byteLen > MAX_PRESET_BYTES) {
      return { ok: false, error: `設定檔超過 16 KB 安全上限（${byteLen} bytes）` };
    }
    const cleaned = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cleaned)) {
      return { ok: false, error: '檔案包含非法控制字元或二進位資料，已拒絕導入' };
    }
    if (/"(?:__proto__|constructor|prototype)"\s*:/.test(cleaned)) {
      return { ok: false, error: '偵測到原型污染關鍵字，已拒絕導入' };
    }

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return { ok: false, error: 'JSON 語法解析失敗，請確認檔案格式' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '設定檔根節點必須為 JSON 物件' };
    }
    const treeErr = inspectJsonSafety(parsed);
    if (treeErr) return { ok: false, error: treeErr };

    let rawSettings;
    const meta = { name: '' };
    if (Object.prototype.hasOwnProperty.call(parsed, '$schema') || Object.prototype.hasOwnProperty.call(parsed, 'settings')) {
      if (parsed.$schema !== PRESET_SCHEMA_ID) {
        return { ok: false, error: `不支援的設定檔標頭（預期 ${PRESET_SCHEMA_ID}）` };
      }
      if (parsed.formatVersion !== PRESET_FORMAT_VERSION) {
        const shownVersion = describeFormatVersion(parsed.formatVersion);
        return {
          ok: false,
          error: shownVersion
            ? `不支援的設定檔版本（formatVersion=${shownVersion}）`
            : '不支援的設定檔版本（formatVersion 缺漏或格式不正確）'
        };
      }
      if (!parsed.settings || typeof parsed.settings !== 'object' || Array.isArray(parsed.settings)) {
        return { ok: false, error: '設定檔缺少合法的 settings 物件' };
      }
      rawSettings = parsed.settings;
      if (parsed.meta && typeof parsed.meta === 'object') {
        meta.name = sanitizeMetaText(parsed.meta.name || '', 48);
      }
    } else {
      rawSettings = parsed;
    }

    const cleanPatch = Object.create(null);
    const ignoredKeys = [];
    let acceptedCount = 0;

    for (const key of Object.keys(rawSettings)) {
      if (!IMPORTABLE_SET.has(key)) {
        ignoredKeys.push(key);
        continue;
      }
      const val = rawSettings[key];
      if (PRESET_BOOL_KEYS.has(key)) {
        if (typeof val !== 'boolean') return { ok: false, error: `欄位 "${key}" 必須為布林值` };
        cleanPatch[key] = val;
        acceptedCount++;
      } else if (PRESET_COLOR_KEYS.has(key)) {
        if (typeof val !== 'string' || !STRICT_HEX_RE.test(val.trim())) {
          return { ok: false, error: `色彩欄位 "${key}" 格式不合法（僅允許 #RRGGBB）` };
        }
        cleanPatch[key] = val.trim().toUpperCase();
        acceptedCount++;
      } else if (Object.prototype.hasOwnProperty.call(PRESET_ENUMS, key)) {
        if (typeof val !== 'string' || !PRESET_ENUMS[key].includes(val)) {
          return { ok: false, error: `欄位 "${key}" 包含不允許的選項值` };
        }
        cleanPatch[key] = val;
        acceptedCount++;
      } else if (Object.prototype.hasOwnProperty.call(PRESET_NUMBERS, key)) {
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          return { ok: false, error: `數值欄位 "${key}" 必須為有限數字` };
        }
        const [min, max] = PRESET_NUMBERS[key];
        if (val < min || val > max) {
          return { ok: false, error: `數值欄位 "${key}" 超出安全範圍 (${min} – ${max})` };
        }
        cleanPatch[key] = val;
        acceptedCount++;
      }
    }

    if (acceptedCount === 0) return { ok: false, error: '設定檔未包含任何有效參數' };

    const merged = Object.assign({}, normalizeConfig(baseConfig));
    for (const key of Object.keys(cleanPatch)) {
      merged[key] = cleanPatch[key];
    }
    const config = normalizeConfig(merged);

    // With "yield" the runtime stays hidden wherever the official overlay is showing, so a custom look
    // imported under "yield" would report success and remain invisible. Do what every control in the
    // settings tab does when it leaves the official look: take over. A preset that states its own
    // nativeBehavior is taken at its word, and a preset that does not touch the look changes nothing here.
    if (
      cleanPatch.nativeBehavior === undefined &&
      config.nativeBehavior === 'yield' &&
      PRESET_LOOK_KEYS.some((key) => cleanPatch[key] !== undefined) &&
      isCustomLook(config)
    ) {
      config.nativeBehavior = 'replace';
    }

    return {
      ok: true,
      config,
      meta,
      ignoredKeys,
      acceptedCount
    };
  }

  const exported = Object.freeze({
    version: CORE_VERSION,
    THEMES,
    DEFAULT_CONFIG,
    PRESET_SCHEMA_ID,
    MAX_PRESET_BYTES,
    normalizeConfig,
    normalizeHexColor,
    sanitizeMetaText,
    exportPresetJson,
    importPresetJson,
    hexToRgb,
    hslToRgb,
    createRng,
    computeWarmthRetention,
    resolveThemeBundle,
    resolveEffectiveVisuals,
    FrostCrystalRenderer,
    SnowRidgeSimulation,
    HolidayHatOverlay,
    PARTY_BURST_SPECS,
    resolveHatColors,
    attachHolidayFrost
  });

  globalScope.__AG_HOLIDAY_FROST_CORE__ = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
