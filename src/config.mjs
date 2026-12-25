/**
 * Seasonal & Festival presets, custom RGB/Gradient options, and configuration
 * normalization for Antigravity Holiday Frost.
 */

export const CONFIG_VERSION = 2;

export const VALID_THEMES = Object.freeze([
  'winter-frost',
  'santa-hat',
  'lunar-new-year',
  'sakura-drift',
  'valentine-glow',
  'aurora-ice',
  'halloween-mist',
  'solstice-gold'
]);

export const VALID_SURFACE_MODES = Object.freeze(['auto', 'dark', 'light']);
export const VALID_NATIVE_BEHAVIORS = Object.freeze(['yield', 'replace', 'coexist']);
export const VALID_TARGET_SCOPES = Object.freeze(['primary', 'all']);
export const VALID_HAT_POSITIONS = Object.freeze(['left', 'right']);
export const VALID_HAT_COLOR_MODES = Object.freeze(['classic', 'theme']);

export const VALID_COLOR_MODES = Object.freeze(['solid', 'gradient']);
export const VALID_GRADIENT_TYPES = Object.freeze(['linear', 'radial', 'rainbow']);
export const VALID_CORNER_STYLES = Object.freeze(['frost-ferns', 'soft-glow', 'sparkle-burst', 'minimal-rim']);
export const VALID_CORNER_LAYOUTS = Object.freeze(['diagonal', 'top-corners', 'all-corners']);
export const VALID_PARTICLE_SHAPES = Object.freeze([
  'auto',
  'flake',
  'crystal',
  'petal',
  'sparkle',
  'heart',
  'confetti',
  'ember'
]);
export const VALID_RIDGE_STYLES = Object.freeze(['snow-ridge', 'soft-mist', 'none']);

export const THEME_CATALOG = Object.freeze({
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

export const DEFAULT_CONFIG = Object.freeze({
  version: CONFIG_VERSION,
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
  // Level-2 Custom RGB / Gradient
  customColorEnabled: false,
  colorMode: 'solid',
  primaryColor: '#7DD3FC',
  secondaryColor: '#C084FC',
  accentColor: '#FDE68A',
  gradientType: 'linear',
  gradientAngle: 135,
  gradientShiftSpeed: 0.35,
  // Level-2 Style & Physics
  cornerStyle: 'frost-ferns',
  cornerLayout: 'diagonal',
  particleShape: 'auto',
  ridgeStyle: 'snow-ridge',
  fallSpeed: 1.0,
  windSway: 1.0,
  particleScale: 1.0
});

// Keep clampNumber / asBool / normalizeConfig in step with their twins in engine-core.js:
// the test suite compares the output of the two normalisers.
function clampNumber(val, min, max, fallback) {
  // Only numbers and non-blank numeric strings are input. Number() turns null, '', false and []
  // into 0, which would be clamped to the range minimum instead of falling back to the default.
  if (typeof val !== 'number' && !(typeof val === 'string' && val.trim() !== '')) return fallback;
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function asBool(val, fallback) {
  if (typeof val === 'boolean') return val;
  if (val === 'true') return true;
  if (val === 'false') return false;
  return fallback;
}

export function normalizeHexColor(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  const shortMatch = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const fullMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1].toUpperCase()}`;
  }
  return fallback;
}

export function normalizeConfig(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    version: CONFIG_VERSION,
    enabled: asBool(src.enabled, DEFAULT_CONFIG.enabled),
    theme: VALID_THEMES.includes(src.theme) ? src.theme : DEFAULT_CONFIG.theme,
    surfaceMode: VALID_SURFACE_MODES.includes(src.surfaceMode)
      ? src.surfaceMode
      : DEFAULT_CONFIG.surfaceMode,
    frostEnabled: asBool(src.frostEnabled, DEFAULT_CONFIG.frostEnabled),
    snowEnabled: asBool(src.snowEnabled, DEFAULT_CONFIG.snowEnabled),
    hatEnabled: asBool(src.hatEnabled, DEFAULT_CONFIG.hatEnabled),
    hatCardEnabled: asBool(src.hatCardEnabled, DEFAULT_CONFIG.hatCardEnabled),
    hatPosition: VALID_HAT_POSITIONS.includes(src.hatPosition)
      ? src.hatPosition
      : DEFAULT_CONFIG.hatPosition,
    hatScale: Number(clampNumber(src.hatScale, 0.6, 1.5, DEFAULT_CONFIG.hatScale).toFixed(2)),
    hatPartyBurst: asBool(src.hatPartyBurst, DEFAULT_CONFIG.hatPartyBurst),
    hatColorMode: VALID_HAT_COLOR_MODES.includes(src.hatColorMode)
      ? src.hatColorMode
      : DEFAULT_CONFIG.hatColorMode,
    frostIntensity: Number(clampNumber(src.frostIntensity, 0.1, 1.8, DEFAULT_CONFIG.frostIntensity).toFixed(2)),
    snowDensity: Number(clampNumber(src.snowDensity, 0.2, 2.0, DEFAULT_CONFIG.snowDensity).toFixed(2)),
    snowpackLevel: Number(clampNumber(src.snowpackLevel, 0, 1, DEFAULT_CONFIG.snowpackLevel).toFixed(2)),
    followContextUsage: asBool(src.followContextUsage, DEFAULT_CONFIG.followContextUsage),
    typingMelt: asBool(src.typingMelt, DEFAULT_CONFIG.typingMelt),
    meltCharCount: Math.round(clampNumber(src.meltCharCount, 6, 80, DEFAULT_CONFIG.meltCharCount)),
    typingPuffs: asBool(src.typingPuffs, DEFAULT_CONFIG.typingPuffs),
    submitBurst: asBool(src.submitBurst, DEFAULT_CONFIG.submitBurst),
    showDismissButton: asBool(src.showDismissButton, DEFAULT_CONFIG.showDismissButton),
    respectReducedMotion: asBool(src.respectReducedMotion, DEFAULT_CONFIG.respectReducedMotion),
    targetScope: VALID_TARGET_SCOPES.includes(src.targetScope)
      ? src.targetScope
      : DEFAULT_CONFIG.targetScope,
    nativeBehavior: VALID_NATIVE_BEHAVIORS.includes(src.nativeBehavior)
      ? src.nativeBehavior
      : DEFAULT_CONFIG.nativeBehavior,
    injectSettingsPanel: asBool(src.injectSettingsPanel, DEFAULT_CONFIG.injectSettingsPanel),
    // Custom RGB & Gradient
    customColorEnabled: asBool(src.customColorEnabled, DEFAULT_CONFIG.customColorEnabled),
    colorMode: VALID_COLOR_MODES.includes(src.colorMode) ? src.colorMode : DEFAULT_CONFIG.colorMode,
    primaryColor: normalizeHexColor(src.primaryColor, DEFAULT_CONFIG.primaryColor),
    secondaryColor: normalizeHexColor(src.secondaryColor, DEFAULT_CONFIG.secondaryColor),
    accentColor: normalizeHexColor(src.accentColor, DEFAULT_CONFIG.accentColor),
    gradientType: VALID_GRADIENT_TYPES.includes(src.gradientType)
      ? src.gradientType
      : DEFAULT_CONFIG.gradientType,
    gradientAngle: Math.round(clampNumber(src.gradientAngle, 0, 360, DEFAULT_CONFIG.gradientAngle)),
    gradientShiftSpeed: Number(clampNumber(src.gradientShiftSpeed, 0, 2.0, DEFAULT_CONFIG.gradientShiftSpeed).toFixed(2)),
    // Style & Physics
    cornerStyle: VALID_CORNER_STYLES.includes(src.cornerStyle)
      ? src.cornerStyle
      : DEFAULT_CONFIG.cornerStyle,
    cornerLayout: VALID_CORNER_LAYOUTS.includes(src.cornerLayout)
      ? src.cornerLayout
      : DEFAULT_CONFIG.cornerLayout,
    particleShape: VALID_PARTICLE_SHAPES.includes(src.particleShape)
      ? src.particleShape
      : DEFAULT_CONFIG.particleShape,
    ridgeStyle: VALID_RIDGE_STYLES.includes(src.ridgeStyle)
      ? src.ridgeStyle
      : DEFAULT_CONFIG.ridgeStyle,
    fallSpeed: Number(clampNumber(src.fallSpeed, 0.2, 2.5, DEFAULT_CONFIG.fallSpeed).toFixed(2)),
    windSway: Number(clampNumber(src.windSway, 0, 2.5, DEFAULT_CONFIG.windSway).toFixed(2)),
    particleScale: Number(clampNumber(src.particleScale, 0.5, 2.0, DEFAULT_CONFIG.particleScale).toFixed(2))
  };
}
