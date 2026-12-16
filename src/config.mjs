/**
 * Seasonal theme palettes and configuration normalization for Antigravity Holiday Frost.
 * Shared across Node daemon, Sidecar Studio server, and browser tests.
 */

export const CONFIG_VERSION = 1;

export const VALID_THEMES = Object.freeze([
  'winter-frost',
  'aurora-ice',
  'sakura-drift',
  'solstice-gold'
]);

export const VALID_SURFACE_MODES = Object.freeze(['auto', 'dark', 'light']);
export const VALID_NATIVE_BEHAVIORS = Object.freeze(['replace', 'yield', 'coexist']);
export const VALID_TARGET_SCOPES = Object.freeze(['primary', 'all']);

export const THEME_CATALOG = Object.freeze({
  'winter-frost': {
    id: 'winter-frost',
    label: 'Winter Frost',
    labelZh: '冬日冰霜',
    particleShape: 'flake',
    dark: {
      hazeRgb: '192,224,255',
      hazeAlphaInner: 0.14,
      hazeAlphaMid: 0.055,
      speckRgb: '232,244,255',
      speckAlphaScale: 1.0,
      fernRgb: '222,238,255',
      fernAlphaScale: 1.0,
      rimRgb: '236,247,255',
      rimAlpha: 0.44,
      flakeRgb: '255,255,255',
      flakeAlphaScale: 0.96,
      puffRgb: '245,250,255',
      puffAlphaScale: 0.86,
      ridgeTopRgba: 'rgba(255, 255, 255, 0.97)',
      ridgeBottomRgba: 'rgba(202, 224, 248, 0.94)',
      ridgeStrokeRgba: 'rgba(220, 238, 255, 0.32)'
    },
    light: {
      hazeRgb: '104,158,216',
      hazeAlphaInner: 0.15,
      hazeAlphaMid: 0.06,
      speckRgb: '72,126,188',
      speckAlphaScale: 0.88,
      fernRgb: '58,116,182',
      fernAlphaScale: 1.05,
      rimRgb: '88,148,214',
      rimAlpha: 0.44,
      flakeRgb: '106,158,216',
      flakeAlphaScale: 0.86,
      puffRgb: '88,148,214',
      puffAlphaScale: 0.8,
      ridgeTopRgba: 'rgba(236, 246, 255, 0.98)',
      ridgeBottomRgba: 'rgba(166, 202, 240, 0.92)',
      ridgeStrokeRgba: 'rgba(88, 148, 214, 0.40)'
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

export const DEFAULT_CONFIG = Object.freeze({
  version: CONFIG_VERSION,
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
  nativeBehavior: 'replace',
  injectSettingsPanel: true
});

function clampNumber(val, min, max, fallback) {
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
    injectSettingsPanel: asBool(src.injectSettingsPanel, DEFAULT_CONFIG.injectSettingsPanel)
  };
}
