/**
 * Antigravity Holiday Frost — Hardened Preset Export / Import Codec (src/preset-io.mjs)
 *
 * Security model (Defense-in-Depth against XSS, CSS injection, Prototype Pollution, DoS, and RCE):
 *   1. Strict payload size limit (16 KB) & NUL / control-char rejection
 *   2. Pure JSON.parse only — zero eval/Function/dynamic code/URL/CSS/path execution
 *   3. Nesting depth (<= 4) & total key count (<= 64) bounds against DoS
 *   4. Explicit rejection of prototype-pollution keys (__proto__, constructor, prototype) anywhere in tree
 *   5. Closed visual-setting allowlist — unknown or runtime-privileged keys are never applied
 *   6. Strict regex validation for hex colors (#RRGGBB) & enum values; invalid values reject import cleanly
 *   7. Metadata string sanitization (strips control chars & HTML special chars, length capped)
 */
import {
  DEFAULT_CONFIG,
  THEME_CATALOG,
  VALID_THEMES,
  VALID_NATIVE_BEHAVIORS,
  VALID_HAT_POSITIONS,
  VALID_HAT_COLOR_MODES,
  VALID_COLOR_MODES,
  VALID_GRADIENT_TYPES,
  VALID_CORNER_STYLES,
  VALID_CORNER_LAYOUTS,
  VALID_PARTICLE_SHAPES,
  VALID_RIDGE_STYLES,
  normalizeConfig
} from './config.mjs';

export const PRESET_SCHEMA_ID = 'antigravity-holiday-frost/preset/v1';
export const PRESET_FORMAT_VERSION = 1;
export const MAX_PRESET_BYTES = 16 * 1024;
export const MAX_JSON_DEPTH = 4;
export const MAX_JSON_KEYS = 64;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const STRICT_HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * Closed allowlist of exportable/importable visual & interaction keys.
 * Deliberately excludes runtime-control keys like `injectSettingsPanel` or `version`, and the
 * per-machine accessibility / scope preferences `respectReducedMotion`, `targetScope` and
 * `surfaceMode`: a shared preset must not override those. Presets written by older versions still
 * carry them; on import they are reported in `ignoredKeys` like any other unknown key.
 * Keep this list identical to IMPORTABLE_KEYS in engine-core.js.
 */
export const IMPORTABLE_SETTING_KEYS = Object.freeze([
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

const IMPORTABLE_SET = new Set(IMPORTABLE_SETTING_KEYS);

const ENUM_VALIDATORS = Object.freeze({
  theme: VALID_THEMES,
  nativeBehavior: VALID_NATIVE_BEHAVIORS,
  hatPosition: VALID_HAT_POSITIONS,
  hatColorMode: VALID_HAT_COLOR_MODES,
  colorMode: VALID_COLOR_MODES,
  gradientType: VALID_GRADIENT_TYPES,
  cornerStyle: VALID_CORNER_STYLES,
  cornerLayout: VALID_CORNER_LAYOUTS,
  particleShape: VALID_PARTICLE_SHAPES,
  ridgeStyle: VALID_RIDGE_STYLES
});

const NUMBER_RANGES = Object.freeze({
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

const BOOL_KEYS = new Set([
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

const COLOR_KEYS = new Set(['primaryColor', 'secondaryColor', 'accentColor']);

// Keys that decide what the effect looks like, and the subset whose default value is the official style.
const LOOK_KEYS = Object.freeze([
  'theme',
  'customColorEnabled',
  'cornerStyle',
  'cornerLayout',
  'particleShape',
  'ridgeStyle',
  'hatPosition',
  'hatColorMode'
]);
const STYLE_KEYS = Object.freeze([
  'cornerStyle',
  'cornerLayout',
  'particleShape',
  'ridgeStyle',
  'hatPosition',
  'hatColorMode'
]);

function isCustomLook(cfg) {
  return (
    THEME_CATALOG[cfg.theme]?.source !== 'official' ||
    cfg.customColorEnabled === true ||
    STYLE_KEYS.some((key) => cfg[key] !== DEFAULT_CONFIG[key])
  );
}

// Characters that must never reach the UI from a preset file: C0/C1 controls (Cc), invisible format
// characters such as bidi overrides, zero-width joiners, BOM and tag characters (Cf), private-use code
// points (Co), line / paragraph separators (Zl, Zp), lone surrogates (Cs; with the `u` flag a valid
// pair is one code point and is kept) and the HTML-special characters.
const UNSAFE_META_CHARS_RE = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}<>'"`\\]/gu;
const SAFE_VERSION_TOKEN_RE = /^[0-9A-Za-z._+-]{1,16}$/;

/** Clean a short display string taken from a preset. `maxLen` counts code points, so no character is cut in half. */
export function sanitizeMetaText(raw, maxLen = 48) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(UNSAFE_META_CHARS_RE, '').trim();
  return Array.from(cleaned).slice(0, maxLen).join('');
}

/**
 * The preset's formatVersion as it may be shown in an error: a finite number or a short plain token.
 * Anything else (long text, sentences, markup, control characters) is not echoed at all.
 */
function describeFormatVersion(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && SAFE_VERSION_TOKEN_RE.test(value)) return value;
  return '';
}

/**
 * Inspect parsed JSON tree for forbidden prototype keys, excessive depth, or key flooding.
 */
function inspectJsonSafety(node, depth = 0, counter = { keys: 0 }) {
  if (depth > MAX_JSON_DEPTH) {
    return 'JSON 嵌套層數過深（上限 4 層）';
  }
  if (node === null || typeof node !== 'object') {
    return null;
  }
  if (Array.isArray(node)) {
    return '設定檔不允許包含陣列結構';
  }
  const ownKeys = Object.keys(node);
  counter.keys += ownKeys.length;
  if (counter.keys > MAX_JSON_KEYS) {
    return `JSON 欄位數量超過上限（最多 ${MAX_JSON_KEYS} 個）`;
  }
  for (const key of ownKeys) {
    if (FORBIDDEN_KEYS.has(key)) {
      return `偵測到危險原型鍵名 "${key}"，已拒絕導入`;
    }
    const childErr = inspectJsonSafety(node[key], depth + 1, counter);
    if (childErr) return childErr;
  }
  return null;
}

/**
 * Export normalized configuration into a clean, portable, pure-data preset JSON string.
 */
export function exportPresetJson(configObj, meta = {}) {
  const norm = normalizeConfig(configObj);
  const settings = {};
  for (const key of IMPORTABLE_SETTING_KEYS) {
    settings[key] = norm[key];
  }
  const payload = {
    $schema: PRESET_SCHEMA_ID,
    formatVersion: PRESET_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    meta: {
      name: sanitizeMetaText(meta?.name || norm.theme, 48) || norm.theme
    },
    settings
  };
  return JSON.stringify(payload, null, 2) + '\n';
}

/**
 * Strictly validate and parse an untrusted JSON preset string.
 * Returns { ok: true, config, meta, ignoredKeys } or { ok: false, error }.
 */
export function importPresetJson(rawText, baseConfig = DEFAULT_CONFIG) {
  if (typeof rawText !== 'string') {
    return { ok: false, error: '無效的設定檔內容（非純文字）' };
  }

  const byteLen = Buffer.byteLength(rawText, 'utf8');
  if (byteLen === 0) {
    return { ok: false, error: '設定檔為空白' };
  }
  if (byteLen > MAX_PRESET_BYTES) {
    return { ok: false, error: `設定檔超過大小上限（${byteLen} bytes > ${MAX_PRESET_BYTES} bytes）` };
  }

  // Strip optional UTF-8 BOM, then reject NUL or non-whitespace control characters
  const cleaned = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cleaned)) {
    return { ok: false, error: '檔案包含非法控制字元或二進位資料，已拒絕導入' };
  }

  // Quick pre-parse guard for literal "__proto__" key (JSON.parse in V8 sets it as an own key,
  // which inspectJsonSafety also catches, so we defend at both layers).
  if (/"(?:__proto__|constructor|prototype)"\s*:/.test(cleaned)) {
    return { ok: false, error: '偵測到原型污染關鍵字（__proto__ / constructor / prototype），已拒絕導入' };
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: 'JSON 語法解析失敗，請確認檔案格式正確' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '設定檔根節點必須為 JSON 物件' };
  }

  const treeErr = inspectJsonSafety(parsed);
  if (treeErr) {
    return { ok: false, error: treeErr };
  }

  // Support both wrapped preset format ($schema + settings) and raw holiday-frost.json backup
  let rawSettings;
  let meta = { name: '' };

  if (Object.prototype.hasOwnProperty.call(parsed, '$schema') || Object.prototype.hasOwnProperty.call(parsed, 'settings')) {
    if (parsed.$schema !== PRESET_SCHEMA_ID) {
      return { ok: false, error: `不支援的設定檔格式標頭（預期 ${PRESET_SCHEMA_ID}）` };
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

    if (BOOL_KEYS.has(key)) {
      if (typeof val !== 'boolean') {
        return { ok: false, error: `欄位 "${key}" 必須為布林值 (true/false)` };
      }
      cleanPatch[key] = val;
      acceptedCount++;
      continue;
    }

    if (COLOR_KEYS.has(key)) {
      if (typeof val !== 'string' || !STRICT_HEX_RE.test(val.trim())) {
        return { ok: false, error: `色彩欄位 "${key}" 格式不合法（僅允許 #RRGGBB 六碼色值）` };
      }
      cleanPatch[key] = val.trim().toUpperCase();
      acceptedCount++;
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(ENUM_VALIDATORS, key)) {
      if (typeof val !== 'string' || !ENUM_VALIDATORS[key].includes(val)) {
        return { ok: false, error: `欄位 "${key}" 包含不允許的選項值` };
      }
      cleanPatch[key] = val;
      acceptedCount++;
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(NUMBER_RANGES, key)) {
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        return { ok: false, error: `數值欄位 "${key}" 必須為有限數字` };
      }
      const [min, max] = NUMBER_RANGES[key];
      if (val < min || val > max) {
        return { ok: false, error: `數值欄位 "${key}" 超出安全範圍 (${min} – ${max})` };
      }
      cleanPatch[key] = val;
      acceptedCount++;
    }
  }

  if (acceptedCount === 0) {
    return { ok: false, error: '設定檔中未包含任何有效的節慶點綴參數' };
  }

  // Merge strictly onto a clean normalized base (preserving runtime-only fields like injectSettingsPanel)
  const mergedBase = normalizeConfig(baseConfig);
  const finalObj = Object.assign({}, mergedBase);
  for (const key of Object.keys(cleanPatch)) {
    finalObj[key] = cleanPatch[key];
  }
  const config = normalizeConfig(finalObj);

  // With "yield" the runtime stays hidden wherever the official overlay is showing, so a custom look
  // imported under "yield" would report success and remain invisible. Do what every control in the
  // settings tab does when it leaves the official look: take over. A preset that states its own
  // nativeBehavior is taken at its word, and a preset that does not touch the look changes nothing here.
  if (
    cleanPatch.nativeBehavior === undefined &&
    config.nativeBehavior === 'yield' &&
    LOOK_KEYS.some((key) => cleanPatch[key] !== undefined) &&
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
