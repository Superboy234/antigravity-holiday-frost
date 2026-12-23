/**
 * Evaluates the real browser bundle (src/engine-core.js + antigravity/runtime-bootstrap.js) inside the
 * current realm, the same way antigravity/cdp-bridge.mjs injects it into a renderer. Call
 * installFakeDom() first so `window` / `document` exist.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ENGINE_PATH = fileURLToPath(new URL('../src/engine-core.js', import.meta.url));
const BOOTSTRAP_PATH = fileURLToPath(new URL('../antigravity/runtime-bootstrap.js', import.meta.url));

export const RUNTIME_KEY = '__AG_HOLIDAY_FROST_RUNTIME__';
export const STORAGE_KEY = 'ag_holiday_frost_config_v1';

const GLOBAL_KEYS = [
  RUNTIME_KEY,
  '__AG_HOLIDAY_FROST_BOOT_CONFIG__',
  '__AG_HOLIDAY_FROST_META__',
  '__agHolidayFrostSaveConfig',
  '__agHolidayFrostAction'
];

let engineScript = null;
let bootstrapScript = null;

function compile(filePath) {
  return new vm.Script(fs.readFileSync(filePath, 'utf8'), { filename: filePath });
}

/**
 * Inject the bundle. `bootConfig` / `meta` mirror the two globals the CDP bridge prepends;
 * `onSave` / `onAction` stand in for the two Runtime bindings (they receive the JSON payload string).
 */
export function injectRuntime({ bootConfig = null, meta = null, onSave = null, onAction = null } = {}) {
  if (bootConfig) globalThis.__AG_HOLIDAY_FROST_BOOT_CONFIG__ = bootConfig;
  else delete globalThis.__AG_HOLIDAY_FROST_BOOT_CONFIG__;
  if (meta) globalThis.__AG_HOLIDAY_FROST_META__ = meta;
  else delete globalThis.__AG_HOLIDAY_FROST_META__;
  if (onSave) globalThis.__agHolidayFrostSaveConfig = onSave;
  if (onAction) globalThis.__agHolidayFrostAction = onAction;

  engineScript ??= compile(ENGINE_PATH);
  bootstrapScript ??= compile(BOOTSTRAP_PATH);
  engineScript.runInThisContext();
  bootstrapScript.runInThisContext();
  return globalThis[RUNTIME_KEY] ?? null;
}

/** Destroy the running runtime (if any) and remove every global the bundle or this loader created. */
export function resetRuntime() {
  try {
    globalThis[RUNTIME_KEY]?.destroy?.();
  } catch {}
  for (const key of GLOBAL_KEYS) delete globalThis[key];
}

/** Visibility of the plugin layers on one composer, as the user would perceive it. */
export function pluginLayers({ outer, card }) {
  const snowWrap = outer.querySelector('[data-ag-hf-role="snow"]');
  const frostWrap = card.querySelector('[data-ag-hf-role="frost"]');
  return {
    attached: Boolean(snowWrap && frostWrap),
    snowVisible: Boolean(snowWrap) && snowWrap.style.display !== 'none',
    frostVisible: Boolean(frostWrap) && frostWrap.style.display !== 'none'
  };
}

/** Mount / unmount the two overlay nodes the host app renders for its own Seasonal Touches. */
export function setNativeOverlay(env, { outer, card }, mounted) {
  const existing = [
    ...outer.querySelectorAll('[data-testid="holiday-snow-overlay"]'),
    ...card.querySelectorAll('[data-testid="holiday-frost-overlay"]')
  ];
  for (const node of existing) node.remove();
  if (!mounted) return;
  const frost = env.document.createElement('div');
  frost.setAttribute('data-testid', 'holiday-frost-overlay');
  const snow = env.document.createElement('div');
  snow.setAttribute('data-testid', 'holiday-snow-overlay');
  for (const node of [frost, snow]) {
    node.clientWidth = 600;
    node.clientHeight = 110;
    node._rect = { left: 100, top: 400, width: 600, height: 110 };
  }
  card.appendChild(frost);
  outer.appendChild(snow);
}
