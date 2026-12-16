/**
 * Antigravity Holiday Frost — Native-Style Renderer Runtime (antigravity/runtime-bootstrap.js)
 * Version 1.3.0
 *
 * - 1:1 preserves Antigravity's original Seasonal Touches past Jan 1 and future removals
 * - Extensible multi-festival presets + 2-level Settings menu (RGB/Gradient, Style/Speed/Physics, Interactions)
 * - Live embedded mini preview composer inside Level-2 customization subpages
 * - Pixel-aligned with Codex Theme & native Antigravity Settings sidebar + live hot-reload & GitHub updates
 */
(function initHolidayFrostRuntime(globalScope) {
  'use strict';

  const CORE = globalScope.__AG_HOLIDAY_FROST_CORE__;
  if (!CORE) return;

  const RUNTIME_KEY = '__AG_HOLIDAY_FROST_RUNTIME__';
  const STORAGE_KEY = 'ag_holiday_frost_config_v1';
  const STYLE_ID = 'ag-hf-runtime-style';
  const SETTINGS_NAV_WRAP_ID = 'ag-hf-settings-nav-wrap';
  const SETTINGS_NAV_BTN_ID = 'ag-hf-settings-nav-btn';
  const SETTINGS_NAV_TESTID = 'settings-nav-item-HolidayFrost';
  const SETTINGS_PANE_ID = 'ag-hf-settings-pane';
  const POPOVER_ID = 'ag-hf-quick-menu';

  const INITIAL_BOOT_CONFIG = globalScope.__AG_HOLIDAY_FROST_BOOT_CONFIG__ || null;
  const INITIAL_META =
    globalScope.__AG_HOLIDAY_FROST_META__ && typeof globalScope.__AG_HOLIDAY_FROST_META__ === 'object'
      ? { ...globalScope.__AG_HOLIDAY_FROST_META__ }
      : { version: CORE.version, commit: null, hotReloadCount: 0 };

  const GRADIENT_PRESETS = Object.freeze([
    { name: '極光青紫', primary: '#34D399', secondary: '#38BDF8', accent: '#A78BFA', type: 'linear', angle: 135 },
    { name: '賽博霓虹', primary: '#F43F5E', secondary: '#A855F7', accent: '#22D3EE', type: 'linear', angle: 120 },
    { name: '春節紅金', primary: '#EF4444', secondary: '#F59E0B', accent: '#FEF08A', type: 'linear', angle: 140 },
    { name: '櫻花白粉', primary: '#F472B6', secondary: '#FBCFE8', accent: '#FFF1F2', type: 'linear', angle: 150 },
    { name: '夕陽暖橘', primary: '#FB7185', secondary: '#FB923C', accent: '#FDE047', type: 'linear', angle: 115 },
    { name: '流光彩虹', primary: '#60A5FA', secondary: '#C084FC', accent: '#34D399', type: 'rainbow', angle: 135 }
  ]);

  const CORNER_STYLE_LABELS = Object.freeze({
    'frost-ferns': ['原版冰晶霜蕨', '分枝霜蕨 + 微粒'],
    'soft-glow': ['柔霧星塵', '溫暖柔光 + 圓點'],
    'sparkle-burst': ['閃耀星芒', '四芒晶星佈局'],
    'minimal-rim': ['極簡冰緣', '僅留發光圓角線']
  });

  const CORNER_LAYOUT_LABELS = Object.freeze({
    diagonal: '原版對角（右上＋左下）',
    'top-corners': '頂部雙角（左上＋右上）',
    'all-corners': '四角全覆蓋'
  });

  const PARTICLE_SHAPE_LABELS = Object.freeze({
    auto: '跟隨節日預設',
    flake: '原版圓晶雪花',
    crystal: '六芒雪花 ❄',
    petal: '旋轉花瓣',
    sparkle: '閃耀四芒星',
    heart: '愛心微粒 ♥',
    confetti: '節慶彩帶／金箔',
    ember: '柔光星火'
  });

  const RIDGE_STYLE_LABELS = Object.freeze({
    'snow-ridge': '原版立體積雪脊',
    'soft-mist': '柔和微光霧帶',
    none: '僅飄落（無堆積）'
  });

  // Preserve open Settings tab & Level-2 subpage across hot-reloads
  let restoreSettingsTabAfterReload = false;
  let restoreSubpageAfterReload = 'root';
  if (globalScope[RUNTIME_KEY] && typeof globalScope[RUNTIME_KEY].destroy === 'function') {
    try {
      restoreSettingsTabAfterReload = Boolean(globalScope[RUNTIME_KEY].isSettingsTabOpen?.());
      restoreSubpageAfterReload = String(globalScope[RUNTIME_KEY].getActiveSubpage?.() || 'root');
      globalScope[RUNTIME_KEY].destroy();
    } catch {}
  }

  function loadStoredConfig() {
    if (INITIAL_BOOT_CONFIG && typeof INITIAL_BOOT_CONFIG === 'object') {
      return CORE.normalizeConfig(INITIAL_BOOT_CONFIG);
    }
    try {
      const raw = globalScope.localStorage?.getItem(STORAGE_KEY);
      if (raw) return CORE.normalizeConfig(JSON.parse(raw));
    } catch {}
    return CORE.normalizeConfig(CORE.DEFAULT_CONFIG);
  }

  let config = loadStoredConfig();
  let buildMeta = { ...INITIAL_META };
  const initialReloadMsg =
    buildMeta.lastReloadReason === 'git-update'
      ? `已更新至 v${buildMeta.version || CORE.version} (${buildMeta.commit || ''}) 並完成熱重載 ✓`
      : buildMeta.lastReloadReason === 'manual'
        ? `已完成熱重載 (#${buildMeta.hotReloadCount || 1}) ✓`
        : '';
  let updateState = {
    checking: false,
    applying: false,
    reloading: false,
    status: buildMeta.lastReloadReason === 'git-update' ? 'updated' : 'idle',
    message: initialReloadMsg,
    canAutoUpdate: false,
    remoteCommit: null,
    remoteSubject: '',
    behindCount: 0
  };

  let disposed = false;
  const attachedMap = new Map(); // outerEl -> { controller, cardEl, inputEl }
  const pendingActions = new Map();
  let actionSeq = 0;
  let scanTimer = null;
  let contextTimer = null;
  let domObserver = null;
  let lastDetectedCtxPct = null;

  let settingsTabOpen = restoreSettingsTabAfterReload;
  let activeSubpage = ['root', 'colors', 'style', 'interactions'].includes(restoreSubpageAfterReload)
    ? restoreSubpageAfterReload
    : 'root';
  let activeDlg = null;
  let activeSidebar = null;
  let boundSidebarClick = null;
  let previewController = null;

  function isChineseUi() {
    const lang = (document.documentElement?.lang || navigator.language || '').toLowerCase();
    if (lang.startsWith('zh')) return true;
    const sidebarText = document.querySelector('[data-testid="settings-sidebar"]')?.textContent || '';
    return /[\u4e00-\u9fff]/.test(sidebarText);
  }

  function invokeHostAction(action, extra = {}, timeoutMs = 20000) {
    return new Promise((resolve) => {
      if (typeof globalScope.__agHolidayFrostAction !== 'function') {
        resolve({ ok: false, message: '未偵測到背景守護程式連線（目前為離線單次模式）' });
        return;
      }
      const reqId = `hf-${Date.now()}-${++actionSeq}`;
      const timer = window.setTimeout(() => {
        pendingActions.delete(reqId);
        resolve({ ok: false, message: '操作逾時，請確認背景守護程式正在執行' });
      }, timeoutMs);
      pendingActions.set(reqId, { resolve, timer });
      try {
        globalScope.__agHolidayFrostAction(JSON.stringify({ reqId, action, ...extra }));
      } catch (err) {
        window.clearTimeout(timer);
        pendingActions.delete(reqId);
        resolve({ ok: false, message: err?.message || '呼叫失敗' });
      }
    });
  }

  function ensureStyleTag() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }

    const hideNative =
      config.enabled && config.nativeBehavior === 'replace'
        ? '[data-testid="holiday-frost-overlay"],[data-testid="holiday-snow-overlay"]{display:none !important;}'
        : '';

    const alignNativeSnowOnCodex =
      'html[data-ag-preset] body[data-agy-theme] [data-testid="holiday-snow-overlay"] > canvas,' +
      'html[data-ag-preset] body[data-agy-theme] [data-testid="holiday-snow-ridge-hit"]' +
      '{transform:translateY(5px);}';

    style.textContent = `
${hideNative}
${alignNativeSnowOnCodex}

/* Settings sidebar entry — pixel-aligned with native items & Codex Theme */
#${SETTINGS_NAV_WRAP_ID} {
  position: relative;
  margin: 0 8px;
}
#${SETTINGS_NAV_BTN_ID} {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 4px 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--foreground, inherit);
  font-family: var(--font-sans, inherit);
  font-size: 14px;
  line-height: 20px;
  font-weight: 400;
  cursor: pointer;
  text-align: left;
  outline: none;
  user-select: none;
  transition: background-color 120ms ease, color 120ms ease;
}
#${SETTINGS_NAV_BTN_ID}:hover {
  background-color: var(--muted, rgba(128, 128, 128, 0.08));
  color: var(--foreground, inherit);
}
#${SETTINGS_NAV_BTN_ID}:focus-visible {
  outline: 2px solid var(--primary, #60a5fa);
  outline-offset: -2px;
}
[data-ag-hf-settings-open="1"] #${SETTINGS_NAV_BTN_ID} {
  background-color: var(--sidebar-secondary, var(--secondary, rgba(128, 128, 128, 0.16))) !important;
  color: var(--foreground, inherit) !important;
  font-weight: 500 !important;
}
[data-ag-hf-settings-open="1"] [data-testid="settings-sidebar"] button:not(#${SETTINGS_NAV_BTN_ID}):not(:hover) {
  background-color: transparent !important;
  font-weight: 400 !important;
}
#${SETTINGS_NAV_BTN_ID} .ag-hf-nav-left {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
#${SETTINGS_NAV_BTN_ID} .ag-hf-nav-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
#${SETTINGS_NAV_BTN_ID} .ag-hf-nav-ver {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  color: var(--muted-foreground, rgba(142, 142, 142, 0.9));
  flex-shrink: 0;
}

/* Right pane switching */
#${SETTINGS_PANE_ID} {
  display: none;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  padding: 26px 32px 48px;
  color: var(--foreground, inherit);
  font-family: inherit;
  box-sizing: border-box;
}
[data-ag-hf-settings-open="1"] [data-ag-hf-right-pane="1"] > :not(#${SETTINGS_PANE_ID}) {
  display: none !important;
}
[data-ag-hf-settings-open="1"] #${SETTINGS_PANE_ID} {
  display: block !important;
}

#${SETTINGS_PANE_ID} .ag-hf-inner {
  max-width: 700px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
#${SETTINGS_PANE_ID} .ag-hf-subhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
#${SETTINGS_PANE_ID} .ag-hf-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.24));
  background: var(--secondary, rgba(128, 128, 128, 0.08));
  color: var(--foreground, inherit);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-back:hover {
  border-color: var(--primary, #60a5fa);
  background: rgba(96, 165, 250, 0.14);
}
#${SETTINGS_PANE_ID} h2 {
  margin: 0;
  font-size: 19px;
  font-weight: 650;
  letter-spacing: -0.01em;
  display: flex;
  align-items: center;
  gap: 8px;
}
#${SETTINGS_PANE_ID} .ag-hf-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: var(--secondary, rgba(96, 165, 250, 0.14));
  color: var(--secondary-foreground, inherit);
  border: 1px solid var(--border, rgba(148, 163, 184, 0.22));
}
#${SETTINGS_PANE_ID} .ag-hf-sub {
  margin: 5px 0 0;
  font-size: 12.5px;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.85));
  line-height: 1.5;
}
#${SETTINGS_PANE_ID} .ag-hf-card {
  border: 1px solid var(--card-border, var(--border, rgba(148, 163, 184, 0.2)));
  border-radius: 12px;
  background: var(--card, rgba(128, 128, 128, 0.04));
  overflow: hidden;
}
#${SETTINGS_PANE_ID} .ag-hf-card-title {
  padding: 10px 16px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.85));
  border-bottom: 1px solid var(--border, rgba(148, 163, 184, 0.14));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
#${SETTINGS_PANE_ID} .ag-hf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-row + .ag-hf-row {
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.12));
}
#${SETTINGS_PANE_ID} .ag-hf-nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  width: 100%;
  padding: 12px 16px;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  transition: background-color 120ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-nav-row + .ag-hf-nav-row {
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.12));
}
#${SETTINGS_PANE_ID} .ag-hf-nav-row:hover {
  background: var(--muted, rgba(128, 128, 128, 0.08));
}
#${SETTINGS_PANE_ID} .ag-hf-nav-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.85));
  font-size: 12px;
  flex-shrink: 0;
}
#${SETTINGS_PANE_ID} .ag-hf-label {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--foreground, inherit);
}
#${SETTINGS_PANE_ID} .ag-hf-desc {
  font-size: 12px;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.82));
  margin-top: 2px;
}
#${SETTINGS_PANE_ID} .ag-hf-mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11.5px;
}

/* Embedded live mini preview stage inside Level-2 pages */
#${SETTINGS_PANE_ID} .ag-hf-preview-stage {
  border: 1px solid var(--border, rgba(148, 163, 184, 0.2));
  border-radius: 12px;
  padding: 74px 20px 16px;
  background: var(--background, rgba(15, 23, 42, 0.35));
}
#${SETTINGS_PANE_ID} .ag-hf-preview-outer {
  position: relative;
  border-radius: 18px;
  padding: 1px;
  background: var(--border, rgba(148, 163, 184, 0.25));
}
#${SETTINGS_PANE_ID} .ag-hf-preview-card {
  position: relative;
  z-index: 1;
  border-radius: 17px;
  background: var(--card, rgba(36, 36, 40, 0.92));
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: var(--foreground, inherit);
  font-size: 13px;
  font-family: inherit;
}

/* Festival preset cards with color dots */
#${SETTINGS_PANE_ID} .ag-hf-presets {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 8px;
  padding: 12px 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-preset-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 10px 11px;
  border-radius: 10px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.22));
  background: transparent;
  color: var(--foreground, inherit);
  cursor: pointer;
  text-align: left;
  transition: border-color 130ms ease, background-color 130ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-preset-btn:hover {
  background: var(--muted, rgba(128, 128, 128, 0.08));
}
#${SETTINGS_PANE_ID} .ag-hf-preset-btn[data-active="true"] {
  border-color: var(--primary, #60a5fa);
  background: rgba(96, 165, 250, 0.14);
}
#${SETTINGS_PANE_ID} .ag-hf-preset-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 6px;
}
#${SETTINGS_PANE_ID} .ag-hf-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
#${SETTINGS_PANE_ID} .ag-hf-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.25);
}
#${SETTINGS_PANE_ID} .ag-hf-preset-name {
  font-size: 12.5px;
  font-weight: 600;
}
#${SETTINGS_PANE_ID} .ag-hf-preset-meta {
  font-size: 10.5px;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.8));
}

/* Segmented control & option grid */
#${SETTINGS_PANE_ID} .ag-hf-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  background: var(--secondary, rgba(128, 128, 128, 0.12));
  border: 1px solid var(--border, rgba(148, 163, 184, 0.18));
  gap: 2px;
}
#${SETTINGS_PANE_ID} .ag-hf-seg button {
  padding: 4px 11px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--muted-foreground, inherit);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-seg button[data-active="true"] {
  background: var(--card, var(--background, #27272a));
  color: var(--foreground, inherit);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}

#${SETTINGS_PANE_ID} .ag-hf-opt-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
  gap: 8px;
  padding: 12px 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-opt-btn {
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.22));
  background: transparent;
  color: var(--foreground, inherit);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-opt-btn:hover {
  background: var(--muted, rgba(128, 128, 128, 0.08));
}
#${SETTINGS_PANE_ID} .ag-hf-opt-btn[data-active="true"] {
  border-color: var(--primary, #60a5fa);
  background: rgba(96, 165, 250, 0.14);
  font-weight: 600;
}
#${SETTINGS_PANE_ID} .ag-hf-opt-btn small {
  display: block;
  font-size: 10.5px;
  font-weight: 400;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.8));
  margin-top: 2px;
}

/* Color picker row */
#${SETTINGS_PANE_ID} .ag-hf-color-ctl {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
#${SETTINGS_PANE_ID} input[type="color"] {
  width: 30px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.3));
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-hex-input {
  width: 78px;
  padding: 4px 7px;
  border-radius: 6px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.28));
  background: var(--secondary, rgba(128, 128, 128, 0.1));
  color: var(--foreground, inherit);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11.5px;
  text-transform: uppercase;
}
#${SETTINGS_PANE_ID} .ag-hf-grad-swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 8px;
  padding: 12px 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-swatch-btn {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 7px 8px;
  border-radius: 9px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.22));
  background: transparent;
  color: var(--foreground, inherit);
  font-size: 11.5px;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-swatch-btn:hover {
  border-color: var(--primary, #60a5fa);
}
#${SETTINGS_PANE_ID} .ag-hf-swatch-bar {
  width: 100%;
  height: 12px;
  border-radius: 5px;
}

/* Native-style toggle switch */
#${SETTINGS_PANE_ID} .ag-hf-switch {
  position: relative;
  display: inline-flex;
  width: 36px;
  height: 20px;
  flex-shrink: 0;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}
#${SETTINGS_PANE_ID} .ag-hf-track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.34);
  transition: background-color 150ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-track::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 150ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-switch input:checked + .ag-hf-track {
  background: var(--primary, #3b82f6);
}
#${SETTINGS_PANE_ID} .ag-hf-switch input:checked + .ag-hf-track::after {
  transform: translateX(16px);
}

#${SETTINGS_PANE_ID} .ag-hf-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
#${SETTINGS_PANE_ID} .ag-hf-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.28));
  background: var(--secondary, rgba(128, 128, 128, 0.1));
  color: var(--foreground, inherit);
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-btn:hover:not(:disabled) {
  border-color: var(--primary, #60a5fa);
  background: rgba(96, 165, 250, 0.14);
}
#${SETTINGS_PANE_ID} .ag-hf-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
#${SETTINGS_PANE_ID} .ag-hf-btn-primary {
  border-color: var(--primary, #60a5fa);
  background: rgba(96, 165, 250, 0.2);
}
#${SETTINGS_PANE_ID} input[type="range"] {
  width: 150px;
  accent-color: var(--primary, #60a5fa);
}
#${SETTINGS_PANE_ID} select {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.28));
  background: var(--secondary, rgba(128, 128, 128, 0.12));
  color: var(--foreground, inherit);
  font-size: 12px;
  outline: none;
}

/* Snow ridge right-click quick menu */
#${POPOVER_ID} {
  position: fixed;
  z-index: 2147483640;
  min-width: 196px;
  padding: 6px;
  border-radius: 10px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.28));
  background: var(--popover, var(--card, rgba(24, 24, 27, 0.96)));
  color: var(--popover-foreground, var(--foreground, #f4f4f5));
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.38);
  font-family: inherit;
  font-size: 12.5px;
  backdrop-filter: blur(12px);
}
#${POPOVER_ID} button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 9px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font-size: 12.5px;
}
#${POPOVER_ID} button:hover {
  background: var(--muted, rgba(148, 163, 184, 0.16));
}
#${POPOVER_ID} .ag-hf-sep {
  height: 1px;
  margin: 4px 2px;
  background: var(--border, rgba(148, 163, 184, 0.18));
}
`;
  }

  function destroyPreviewController() {
    if (previewController) {
      try {
        previewController.destroy();
      } catch {}
      previewController = null;
    }
  }

  function persistConfig(nextPartial, pushToHost = true, rerenderPane = true) {
    config = CORE.normalizeConfig({ ...config, ...(nextPartial || {}) });
    try {
      globalScope.localStorage?.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {}

    if (pushToHost && typeof globalScope.__agHolidayFrostSaveConfig === 'function') {
      try {
        globalScope.__agHolidayFrostSaveConfig(JSON.stringify(config));
      } catch {}
    }

    ensureStyleTag();
    applyConfigToAll();
    if (previewController) {
      previewController.updateConfig({ ...config, enabled: true, followContextUsage: false, showDismissButton: false });
      previewController.setSnowpack(config.snowpackLevel, { snap: false });
    }
    if (settingsTabOpen && rerenderPane) {
      renderSettingsPane();
    }
  }

  function hasVisibleNativeHolidayOverlay(outerEl) {
    if (!outerEl) return false;
    const nativeEl =
      outerEl.querySelector('[data-testid="holiday-frost-overlay"],[data-testid="holiday-snow-overlay"]');
    if (!nativeEl) return false;
    const cs = window.getComputedStyle(nativeEl);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function detectComposerContextFraction(outerEl) {
    const pills = document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill');
    for (const pill of pills) {
      const m = (pill.textContent || '').match(/\bCtx\s*[:·]?\s*(\d{1,3})\s*%/i);
      if (m) {
        const pct = Number(m[1]);
        if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
          lastDetectedCtxPct = pct;
          return pct / 100;
        }
      }
    }

    const scopes = [outerEl, outerEl?.parentElement, outerEl?.parentElement?.parentElement].filter(Boolean);
    for (const scope of scopes) {
      const ctxEl = scope.querySelector('[aria-label*="context" i], [data-testid*="context" i]');
      if (ctxEl) {
        const raw = `${ctxEl.getAttribute('aria-label') || ''} ${ctxEl.textContent || ''}`;
        const m = raw.match(/(\d{1,3})\s*%/);
        if (m) {
          const pct = Number(m[1]);
          if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
            lastDetectedCtxPct = pct;
            return pct / 100;
          }
        }
      }
      const m = (scope.textContent || '').match(/(?:\bCtx|\bContext)\s*[:·]?\s*(\d{1,3})\s*%/i);
      if (m) {
        const pct = Number(m[1]);
        if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
          lastDetectedCtxPct = pct;
          return pct / 100;
        }
      }
    }
    return null;
  }

  function getRidgeTopGap(outerEl) {
    if (!document.body || !document.body.hasAttribute('data-agy-theme')) return 0;
    if (document.documentElement?.hasAttribute('data-ag-preset')) return 0;
    if (outerEl) {
      try {
        const cs = window.getComputedStyle(outerEl);
        const padTop = Number.parseFloat(cs.paddingTop) || 0;
        const beforeContent = window.getComputedStyle(outerEl, '::before')?.content;
        if (padTop <= 2 && (!beforeContent || beforeContent === 'none')) return 0;
      } catch {}
    }
    return 5;
  }

  function closeQuickMenu() {
    document.getElementById(POPOVER_ID)?.remove();
  }

  function openQuickMenu(evt) {
    closeQuickMenu();
    const menu = document.createElement('div');
    menu.id = POPOVER_ID;
    const x = Math.min(window.innerWidth - 220, Math.max(8, evt.clientX));
    const y = Math.min(window.innerHeight - 310, Math.max(8, evt.clientY - 12));
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    const addItem = (label, badge, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const span = document.createElement('span');
      span.textContent = label;
      btn.appendChild(span);
      if (badge) {
        const b = document.createElement('span');
        b.style.opacity = '0.68';
        b.textContent = badge;
        btn.appendChild(b);
      }
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeQuickMenu();
        onClick();
      });
      menu.appendChild(btn);
    };

    addItem(config.enabled ? '隱藏節慶點綴' : '開啟節慶點綴', '', () => {
      persistConfig({ enabled: !config.enabled });
    });

    const sep1 = document.createElement('div');
    sep1.className = 'ag-hf-sep';
    menu.appendChild(sep1);

    Object.values(CORE.THEMES).forEach((t) => {
      addItem(t.labelZh, !config.customColorEnabled && config.theme === t.id ? '✓' : '', () => {
        const isOrig = t.id === 'winter-frost';
        persistConfig({
          theme: t.id,
          customColorEnabled: false,
          cornerStyle: t.cornerStyle || 'frost-ferns',
          particleShape: 'auto',
          enabled: true,
          nativeBehavior: isOrig ? config.nativeBehavior : 'replace'
        });
      });
    });

    const sep2 = document.createElement('div');
    sep2.className = 'ag-hf-sep';
    menu.appendChild(sep2);

    addItem('觸發雪爆測試', '❄', () => {
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(22, false);
    });
    addItem('立即熱重載', '↻', () => void invokeHostAction('hotReload'));

    document.body.appendChild(menu);
    const onOutside = (e) => {
      if (!menu.contains(e.target)) {
        closeQuickMenu();
        window.removeEventListener('pointerdown', onOutside, true);
      }
    };
    window.addEventListener('pointerdown', onOutside, true);
  }

  function findComposerTargets() {
    const outers = Array.from(document.querySelectorAll('.surface-composer'));
    const fallbackById = document.getElementById('antigravity.agentSidePanelInputBox');
    if (fallbackById && !outers.includes(fallbackById)) outers.push(fallbackById);

    const targets = [];
    for (const outer of outers) {
      if (!outer.isConnected) continue;
      if (config.targetScope === 'primary') {
        const isPrimary =
          outer.id === 'antigravity.agentSidePanelInputBox' ||
          !outer.closest('[data-testid="side-question-tab-composer"],[data-testid="subagent-tab-composer"]');
        if (!isPrimary) continue;
      }
      const card = outer.querySelector('.surface-composer-card') || outer.firstElementChild;
      if (!card || card === outer) continue;
      const input = card.querySelector('[contenteditable="true"]') || card.querySelector('textarea') || null;
      targets.push({ outer, card, input });
    }
    return targets;
  }

  function effectiveConfigForOuter(outerEl) {
    if (config.nativeBehavior === 'yield' && hasVisibleNativeHolidayOverlay(outerEl)) {
      return { ...config, enabled: false };
    }
    return config;
  }

  function applyConfigToAll() {
    for (const [outerEl, entry] of attachedMap.entries()) {
      if (!outerEl.isConnected || !entry.cardEl.isConnected) {
        entry.controller.destroy();
        attachedMap.delete(outerEl);
        continue;
      }
      entry.controller.updateConfig(effectiveConfigForOuter(outerEl));
    }
    syncComposers();
  }

  function syncComposers() {
    if (disposed) return;
    const targets = findComposerTargets();
    const activeOuters = new Set(targets.map((t) => t.outer));

    for (const [outerEl, entry] of attachedMap.entries()) {
      if (!activeOuters.has(outerEl) || !outerEl.isConnected || !entry.cardEl.isConnected) {
        entry.controller.destroy();
        attachedMap.delete(outerEl);
      }
    }

    for (const { outer, card, input } of targets) {
      const existing = attachedMap.get(outer);
      if (existing) {
        if (existing.cardEl === card && existing.inputEl === input) {
          existing.controller.refreshTheme();
          continue;
        }
        existing.controller.destroy();
        attachedMap.delete(outer);
      }

      const controller = CORE.attachHolidayFrost({
        outerEl: outer,
        cardEl: card,
        inputEl: input,
        config: effectiveConfigForOuter(outer),
        ridgeTopGap: (oEl) => getRidgeTopGap(oEl),
        getContextFraction: () => detectComposerContextFraction(outer),
        onDismiss: () => persistConfig({ enabled: false }),
        onOpenSettings: (evt) => openQuickMenu(evt)
      });
      attachedMap.set(outer, { controller, cardEl: card, inputEl: input });
    }
  }

  // ============================================================================
  // 2-Level Native Settings Panel
  // ============================================================================
  function setSettingsTabOpen(open) {
    settingsTabOpen = Boolean(open);
    if (!settingsTabOpen) {
      destroyPreviewController();
    }
    if (activeDlg && activeDlg.isConnected) {
      if (settingsTabOpen) {
        activeDlg.setAttribute('data-ag-hf-settings-open', '1');
        activeDlg.removeAttribute('data-ag-codex-settings-open');
        activeDlg.removeAttribute('data-ag-usage-analytics-open');
      } else {
        activeDlg.removeAttribute('data-ag-hf-settings-open');
      }
    }
    if (settingsTabOpen) {
      renderSettingsPane();
    }
  }

  function cleanupSettingsUi() {
    settingsTabOpen = false;
    destroyPreviewController();
    if (activeSidebar && boundSidebarClick) {
      try {
        activeSidebar.removeEventListener('click', boundSidebarClick, true);
      } catch {}
    }
    activeSidebar = null;
    boundSidebarClick = null;
    if (activeDlg && activeDlg.isConnected) {
      activeDlg.removeAttribute('data-ag-hf-settings-open');
    }
    activeDlg = null;
    document.getElementById(SETTINGS_NAV_WRAP_ID)?.remove();
    document.getElementById(SETTINGS_PANE_ID)?.remove();
    document.querySelectorAll('[data-ag-hf-right-pane]').forEach((el) => {
      el.removeAttribute('data-ag-hf-right-pane');
    });
  }

  function makeToggleSwitch(checked, onChange) {
    const label = document.createElement('label');
    label.className = 'ag-hf-switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(checked);
    input.addEventListener('change', () => onChange(input.checked));
    const track = document.createElement('span');
    track.className = 'ag-hf-track';
    label.append(input, track);
    return label;
  }

  function makeCard(parent, title, rightBadge = '') {
    const card = document.createElement('div');
    card.className = 'ag-hf-card';
    if (title) {
      const hdr = document.createElement('div');
      hdr.className = 'ag-hf-card-title';
      const left = document.createElement('span');
      left.textContent = title;
      hdr.appendChild(left);
      if (rightBadge) {
        const right = document.createElement('span');
        right.className = 'ag-hf-mono';
        right.textContent = rightBadge;
        hdr.appendChild(right);
      }
      card.appendChild(hdr);
    }
    parent.appendChild(card);
    return card;
  }

  function addSwitchRow(card, label, desc, key, extraOnTrue = null) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const left = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'ag-hf-label';
    l.textContent = label;
    const d = document.createElement('div');
    d.className = 'ag-hf-desc';
    d.textContent = desc;
    left.append(l, d);
    row.append(
      left,
      makeToggleSwitch(config[key], (val) => {
        const patch = { [key]: val, ...(val && extraOnTrue ? extraOnTrue : {}) };
        persistConfig(patch, true, true);
      })
    );
    card.appendChild(row);
  }

  function addLiveRangeRow(card, label, desc, key, min, max, step, fmt, autoReplace = false) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const left = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'ag-hf-label';
    l.textContent = `${label} · ${fmt(config[key])}`;
    const d = document.createElement('div');
    d.className = 'ag-hf-desc';
    d.textContent = desc;
    left.append(l, d);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(config[key]);
    input.addEventListener('input', () => {
      const val = Number(input.value);
      l.textContent = `${label} · ${fmt(val)}`;
      const patch = { [key]: val };
      if (autoReplace && config.nativeBehavior === 'yield') patch.nativeBehavior = 'replace';
      // Live update without tearing down the slider DOM
      persistConfig(patch, true, false);
    });
    row.append(left, input);
    card.appendChild(row);
  }

  function mountMiniPreviewStage(parent) {
    destroyPreviewController();
    const stage = document.createElement('div');
    stage.className = 'ag-hf-preview-stage';
    const outer = document.createElement('div');
    outer.className = 'ag-hf-preview-outer';
    const card = document.createElement('div');
    card.className = 'ag-hf-preview-card';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ag-hf-preview-input';
    input.placeholder = '即時預覽框 · 在這裡打字或按 Enter 測試融霜與粒子爆發…';

    const burstBtn = document.createElement('button');
    burstBtn.type = 'button';
    burstBtn.className = 'ag-hf-btn';
    burstBtn.textContent = '爆發 ❄';
    burstBtn.addEventListener('click', () => {
      previewController?.triggerBurst(22, false);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (input.value.trim().length < 2) {
          previewController?.triggerBurst(22, false);
        } else {
          input.value = '';
          previewController?.setTextLength(0);
        }
      }
    });

    card.append(input, burstBtn);
    outer.appendChild(card);
    stage.appendChild(outer);
    parent.appendChild(stage);

    previewController = CORE.attachHolidayFrost({
      outerEl: outer,
      cardEl: card,
      inputEl: input,
      config: { ...config, enabled: true, followContextUsage: false, showDismissButton: false },
      ridgeTopGap: 0
    });
  }

  async function runCheckUpdate() {
    updateState = { ...updateState, checking: true, message: '正在連線 GitHub 檢查更新…' };
    renderSettingsPane();
    const res = await invokeHostAction('checkUpdate');
    updateState = {
      ...updateState,
      checking: false,
      status: res.status || (res.ok ? 'up_to_date' : 'error'),
      message: res.message || '',
      canAutoUpdate: Boolean(res.canAutoUpdate),
      remoteCommit: res.remoteCommit || null,
      remoteSubject: res.remoteSubject || '',
      behindCount: Number(res.behindCount || 0)
    };
    if (res.localVersion) buildMeta.version = res.localVersion;
    if (res.localCommit) buildMeta.commit = res.localCommit;
    if (settingsTabOpen) renderSettingsPane();
  }

  async function runApplyUpdate() {
    updateState = { ...updateState, applying: true, message: '正在從 GitHub 拉取更新並熱重載…' };
    renderSettingsPane();
    const res = await invokeHostAction('applyUpdate', {}, 30000);
    updateState = {
      ...updateState,
      applying: false,
      status: res.status || (res.ok ? 'updated' : 'error'),
      message: res.message || '',
      canAutoUpdate: false
    };
    if (res.localVersion) buildMeta.version = res.localVersion;
    if (res.localCommit) buildMeta.commit = res.localCommit;
    if (settingsTabOpen) renderSettingsPane();
  }

  async function runHotReload() {
    updateState = { ...updateState, reloading: true, message: '正在熱重載程式碼與畫布…' };
    renderSettingsPane();
    const res = await invokeHostAction('hotReload');
    updateState = {
      ...updateState,
      reloading: false,
      message: res.message || '熱重載完成'
    };
    if (res.meta) buildMeta = { ...buildMeta, ...res.meta };
    if (settingsTabOpen) renderSettingsPane();
  }

  function renderSubpageHeader(inner, title, onResetSubpage) {
    const bar = document.createElement('div');
    bar.className = 'ag-hf-subhead';

    const left = document.createElement('div');
    left.style.cssText = 'display:flex;align-items:center;gap:10px;';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'ag-hf-back';
    backBtn.textContent = '← 返回節慶點綴';
    backBtn.addEventListener('click', () => {
      activeSubpage = 'root';
      renderSettingsPane();
    });
    const h2 = document.createElement('h2');
    h2.textContent = title;
    left.append(backBtn, h2);

    const actions = document.createElement('div');
    actions.className = 'ag-hf-actions';
    if (onResetSubpage) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'ag-hf-btn';
      resetBtn.textContent = '還原此頁預設';
      resetBtn.addEventListener('click', onResetSubpage);
      actions.appendChild(resetBtn);
    }
    bar.append(left, actions);
    inner.appendChild(bar);
  }

  // --- Level 1: Root Overview ---
  function renderRootPage(inner) {
    const head = document.createElement('div');
    head.className = 'ag-hf-head';
    const headLeft = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = '節慶點綴';
    const pill = document.createElement('span');
    pill.className = 'ag-hf-pill';
    pill.textContent = '永久保留 · 突破 1/1 限制';
    h2.appendChild(pill);
    const sub = document.createElement('p');
    sub.className = 'ag-hf-sub';
    sub.textContent =
      '1:1 保留原版冬日結霜與飄雪特效，並預留未來全季節／節日擴充與 2 級自訂義工作台。';
    headLeft.append(h2, sub);

    const actions = document.createElement('div');
    actions.className = 'ag-hf-actions';
    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'ag-hf-btn';
    restoreBtn.textContent = '原版 1:1 預設';
    restoreBtn.addEventListener('click', () => persistConfig({ ...CORE.DEFAULT_CONFIG }));

    const burstBtn = document.createElement('button');
    burstBtn.type = 'button';
    burstBtn.className = 'ag-hf-btn';
    burstBtn.textContent = '雪爆 ❄';
    burstBtn.addEventListener('click', () => {
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(22, false);
    });

    const avalancheBtn = document.createElement('button');
    avalancheBtn.type = 'button';
    avalancheBtn.className = 'ag-hf-btn';
    avalancheBtn.textContent = '雪崩';
    avalancheBtn.addEventListener('click', () => {
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(28, true);
    });

    actions.append(restoreBtn, burstBtn, avalancheBtn);
    head.append(headLeft, actions);
    inner.appendChild(head);

    // Card 1: Core Switches
    const ctxText = lastDetectedCtxPct !== null ? `Ctx ${lastDetectedCtxPct}%` : '基準積雪模式';
    const coreCard = makeCard(inner, '原版節慶點綴', ctxText);
    addSwitchRow(coreCard, '啟用節慶點綴', '全年可用，不受 1 月 1 日到期與未來版本移除影響。', 'enabled');
    addSwitchRow(coreCard, '角落特效層 (Corners)', '輸入框角落結霜、柔霧或星芒與圓角發光邊緣。', 'frostEnabled');
    addSwitchRow(coreCard, '頂部飄落與堆積 (Falling)', '飄落粒子於輸入框頂部沿圓角堆積並支援打字互動。', 'snowEnabled');
    addSwitchRow(coreCard, '自動跟隨上下文濃度 (Ctx %)', '隨對話容量增加積雪與飄落密度，壓縮時觸發雪崩。', 'followContextUsage');

    const nativeRow = document.createElement('div');
    nativeRow.className = 'ag-hf-row';
    const nativeLeft = document.createElement('div');
    const nl = document.createElement('div');
    nl.className = 'ag-hf-label';
    nl.textContent = '官方原生特效共存策略';
    const nd = document.createElement('div');
    nd.className = 'ag-hf-desc';
    nd.textContent = '官方開啟時「自動退讓」並修正 Codex 5px 對齊；選用自訂顏色或節日會自動接管。';
    nativeLeft.append(nl, nd);

    const nativeSel = document.createElement('select');
    [
      ['yield', '自動退讓（1/1 後接手）'],
      ['replace', '一律由插件接管'],
      ['coexist', '並存顯示']
    ].forEach(([val, txt]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      opt.selected = config.nativeBehavior === val;
      nativeSel.appendChild(opt);
    });
    nativeSel.addEventListener('change', () => persistConfig({ nativeBehavior: nativeSel.value }));
    nativeRow.append(nativeLeft, nativeSel);
    coreCard.appendChild(nativeRow);

    // Card 2: Festival Presets Registry
    const presetCard = makeCard(inner, '節日與季節預設（未來節日可持續擴充）', `${Object.keys(CORE.THEMES).length} 款預設`);
    const grid = document.createElement('div');
    grid.className = 'ag-hf-presets';
    Object.values(CORE.THEMES).forEach((t) => {
      const isSelected = !config.customColorEnabled && config.theme === t.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-hf-preset-btn';
      btn.setAttribute('data-active', String(isSelected));

      const top = document.createElement('div');
      top.className = 'ag-hf-preset-top';
      const dots = document.createElement('span');
      dots.className = 'ag-hf-dots';
      (t.previewColors || ['#C4E0FF', '#FFFFFF']).forEach((hex) => {
        const dot = document.createElement('span');
        dot.className = 'ag-hf-dot';
        dot.style.background = hex;
        dots.appendChild(dot);
      });
      const tag = document.createElement('span');
      tag.className = 'ag-hf-preset-meta';
      tag.textContent = t.season || '';
      top.append(dots, tag);

      const name = document.createElement('div');
      name.className = 'ag-hf-preset-name';
      name.textContent = t.labelZh;

      const meta = document.createElement('div');
      meta.className = 'ag-hf-preset-meta';
      meta.textContent = PARTICLE_SHAPE_LABELS[t.particleShape] || t.label;

      btn.append(top, name, meta);
      btn.addEventListener('click', () => {
        const isOrig = t.id === 'winter-frost';
        persistConfig({
          theme: t.id,
          customColorEnabled: false,
          cornerStyle: t.cornerStyle || 'frost-ferns',
          particleShape: 'auto',
          ridgeStyle: 'snow-ridge',
          enabled: true,
          nativeBehavior: isOrig ? 'yield' : 'replace'
        });
      });
      grid.appendChild(btn);
    });
    presetCard.appendChild(grid);

    // Card 3: Level-2 Customization Submenu Entries
    const subCard = makeCard(inner, '進階自訂義設置（2 級菜單）');
    const addSubmenuRow = (title, desc, summaryNode, targetSubpage) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-hf-nav-row';
      const left = document.createElement('div');
      const l = document.createElement('div');
      l.className = 'ag-hf-label';
      l.textContent = title;
      const d = document.createElement('div');
      d.className = 'ag-hf-desc';
      d.textContent = desc;
      left.append(l, d);

      const right = document.createElement('div');
      right.className = 'ag-hf-nav-right';
      if (typeof summaryNode === 'string') {
        const s = document.createElement('span');
        s.textContent = summaryNode;
        right.appendChild(s);
      } else if (summaryNode) {
        right.appendChild(summaryNode);
      }
      const chev = document.createElement('span');
      chev.style.fontSize = '15px';
      chev.textContent = '›';
      right.appendChild(chev);

      btn.append(left, right);
      btn.addEventListener('click', () => {
        activeSubpage = targetSubpage;
        renderSettingsPane();
      });
      subCard.appendChild(btn);
    };

    const colorSummary = document.createElement('span');
    colorSummary.style.cssText = 'display:inline-flex;align-items:center;gap:6px;';
    if (config.customColorEnabled) {
      const dots = document.createElement('span');
      dots.className = 'ag-hf-dots';
      [config.primaryColor, config.secondaryColor, config.accentColor].forEach((hex) => {
        const dot = document.createElement('span');
        dot.className = 'ag-hf-dot';
        dot.style.background = hex;
        dots.appendChild(dot);
      });
      const txt = document.createElement('span');
      txt.textContent =
        config.colorMode === 'gradient'
          ? config.gradientType === 'rainbow'
            ? '流光彩虹'
            : `漸層 ${config.gradientAngle}°`
          : '自訂 RGB';
      colorSummary.append(dots, txt);
    } else {
      colorSummary.textContent = '跟隨節日預設';
    }

    addSubmenuRow(
      '色彩與漸層（RGB & Gradient）',
      '自選 RGB 三色票、線性／放射／流光彩虹漸層、角度與流動速度',
      colorSummary,
      'colors'
    );

    const shapeName = PARTICLE_SHAPE_LABELS[config.particleShape] || config.particleShape;
    const styleSummary = `${shapeName} · ${config.fallSpeed.toFixed(1)}x`;
    addSubmenuRow(
      '樣式、速度與物理',
      '角落樣式與佈局、7 種飄落粒子、堆積樣式、飄落速度、風力與粒子大小',
      styleSummary,
      'style'
    );

    const interSummary = [
      config.typingMelt ? `融霜 ${config.meltCharCount}字` : '不融霜',
      config.typingPuffs ? '揚雪' : null,
      config.submitBurst ? '雪爆' : null
    ]
      .filter(Boolean)
      .join(' · ');
    addSubmenuRow('互動手感與無障礙', '打字融霜門檻、揚雪與雪爆開關、快速關閉鈕與掛載範圍', interSummary, 'interactions');

    // Card 4: Hot Reload & GitHub Updates
    const verBadge = `v${buildMeta.version || CORE.version}${buildMeta.commit ? ` · ${buildMeta.commit}` : ''}`;
    const updateCard = makeCard(inner, '熱重載與線上更新', verBadge);
    const updRow = document.createElement('div');
    updRow.className = 'ag-hf-row';
    const updLeft = document.createElement('div');
    const ul = document.createElement('div');
    ul.className = 'ag-hf-label';
    ul.textContent = '檔案熱重載與 GitHub 更新';
    const ud = document.createElement('div');
    ud.className = 'ag-hf-desc';
    const reloadTag = buildMeta.hotReloadCount > 0 ? `已熱重載 ${buildMeta.hotReloadCount} 次 · ` : '';
    ud.textContent =
      updateState.message ||
      `${reloadTag}背景守護程式會自動監聽程式碼變更並於 1 秒內無感熱重載，免重啟 Antigravity。`;
    updLeft.append(ul, ud);

    const updActions = document.createElement('div');
    updActions.className = 'ag-hf-actions';

    const hotBtn = document.createElement('button');
    hotBtn.type = 'button';
    hotBtn.className = 'ag-hf-btn';
    hotBtn.disabled = updateState.reloading || updateState.applying;
    hotBtn.textContent = updateState.reloading ? '熱重載中…' : '立即熱重載';
    hotBtn.addEventListener('click', () => void runHotReload());

    const chkBtn = document.createElement('button');
    chkBtn.type = 'button';
    chkBtn.className = 'ag-hf-btn';
    chkBtn.disabled = updateState.checking || updateState.applying;
    chkBtn.textContent = updateState.checking ? '檢查中…' : '檢查更新';
    chkBtn.addEventListener('click', () => void runCheckUpdate());

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = `ag-hf-btn${updateState.canAutoUpdate ? ' ag-hf-btn-primary' : ''}`;
    applyBtn.disabled = !updateState.canAutoUpdate || updateState.applying || updateState.checking;
    applyBtn.textContent = updateState.applying
      ? '更新中…'
      : updateState.behindCount > 0
        ? `更新並熱重載 (+${updateState.behindCount})`
        : '更新並熱重載';
    applyBtn.addEventListener('click', () => void runApplyUpdate());

    updActions.append(hotBtn, chkBtn, applyBtn);
    updRow.append(updLeft, updActions);
    updateCard.appendChild(updRow);
  }

  // --- Level 2A: RGB & Gradient Customization ---
  function renderColorsSubpage(inner) {
    renderSubpageHeader(inner, '色彩與漸層（RGB & Gradient）', () => {
      persistConfig({
        customColorEnabled: false,
        colorMode: CORE.DEFAULT_CONFIG.colorMode,
        primaryColor: CORE.DEFAULT_CONFIG.primaryColor,
        secondaryColor: CORE.DEFAULT_CONFIG.secondaryColor,
        accentColor: CORE.DEFAULT_CONFIG.accentColor,
        gradientType: CORE.DEFAULT_CONFIG.gradientType,
        gradientAngle: CORE.DEFAULT_CONFIG.gradientAngle,
        gradientShiftSpeed: CORE.DEFAULT_CONFIG.gradientShiftSpeed
      });
    });

    mountMiniPreviewStage(inner);

    const modeCard = makeCard(inner, '色彩模式');
    addSwitchRow(
      modeCard,
      '啟用自訂 RGB / 漸層覆寫',
      '開啟後覆蓋節日預設配色，並自動切為插件接管以即時呈現自訂色彩。',
      'customColorEnabled',
      { nativeBehavior: 'replace', enabled: true }
    );

    const segRow = document.createElement('div');
    segRow.className = 'ag-hf-row';
    const segLeft = document.createElement('div');
    const sl = document.createElement('div');
    sl.className = 'ag-hf-label';
    sl.textContent = '著色類型';
    const sd = document.createElement('div');
    sd.className = 'ag-hf-desc';
    sd.textContent = '單色 RGB 精準配三通道，或開啟多色漸層與動態流光。';
    segLeft.append(sl, sd);

    const seg = document.createElement('div');
    seg.className = 'ag-hf-seg';
    [
      ['solid', '單色 RGB'],
      ['gradient', '多色漸層']
    ].forEach(([val, txt]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      b.setAttribute('data-active', String(config.colorMode === val));
      b.addEventListener('click', () => {
        persistConfig({
          customColorEnabled: true,
          colorMode: val,
          nativeBehavior: 'replace',
          enabled: true
        });
      });
      seg.appendChild(b);
    });
    segRow.append(segLeft, seg);
    modeCard.appendChild(segRow);

    // Quick gradient swatches
    const swatchCard = makeCard(inner, '一鍵漸層調色板');
    const swGrid = document.createElement('div');
    swGrid.className = 'ag-hf-grad-swatches';
    GRADIENT_PRESETS.forEach((gp) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-hf-swatch-btn';
      const bar = document.createElement('span');
      bar.className = 'ag-hf-swatch-bar';
      bar.style.background =
        gp.type === 'rainbow'
          ? 'linear-gradient(90deg,#f43f5e,#f59e0b,#10b981,#3b82f6,#a855f7)'
          : `linear-gradient(${gp.angle}deg, ${gp.primary}, ${gp.secondary}, ${gp.accent})`;
      const lbl = document.createElement('span');
      lbl.textContent = gp.name;
      btn.append(bar, lbl);
      btn.addEventListener('click', () => {
        persistConfig({
          customColorEnabled: true,
          colorMode: 'gradient',
          primaryColor: gp.primary,
          secondaryColor: gp.secondary,
          accentColor: gp.accent,
          gradientType: gp.type,
          gradientAngle: gp.angle,
          nativeBehavior: 'replace',
          enabled: true
        });
      });
      swGrid.appendChild(btn);
    });
    swatchCard.appendChild(swGrid);

    // RGB Pickers (in-place live updates so native color dialog stays open!)
    const rgbCard = makeCard(inner, '自選 RGB 通道（即時生效）');
    const addColorRow = (label, desc, key) => {
      const row = document.createElement('div');
      row.className = 'ag-hf-row';
      const left = document.createElement('div');
      const l = document.createElement('div');
      l.className = 'ag-hf-label';
      l.textContent = label;
      const d = document.createElement('div');
      d.className = 'ag-hf-desc ag-hf-mono';
      const fmtRgb = (hex) => {
        const [r, g, b] = CORE.hexToRgb(hex);
        return `${desc} · RGB(${r}, ${g}, ${b})`;
      };
      d.textContent = fmtRgb(config[key]);
      left.append(l, d);

      const ctl = document.createElement('div');
      ctl.className = 'ag-hf-color-ctl';
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = config[key];

      const hexInput = document.createElement('input');
      hexInput.type = 'text';
      hexInput.className = 'ag-hf-hex-input';
      hexInput.value = config[key];
      hexInput.maxLength = 7;

      const applyColor = (rawHex) => {
        const norm = CORE.normalizeHexColor(rawHex, config[key]);
        picker.value = norm;
        hexInput.value = norm;
        d.textContent = fmtRgb(norm);
        persistConfig(
          {
            customColorEnabled: true,
            [key]: norm,
            nativeBehavior: 'replace',
            enabled: true
          },
          true,
          false
        );
      };

      picker.addEventListener('input', () => applyColor(picker.value));
      hexInput.addEventListener('change', () => applyColor(hexInput.value));

      ctl.append(picker, hexInput);
      row.append(left, ctl);
      rgbCard.appendChild(row);
    };

    addColorRow('主色（Primary）', '角落霧氣／漸層起點', 'primaryColor');
    addColorRow('輔色（Secondary）', '霜蕨與微粒／漸層中段', 'secondaryColor');
    addColorRow('點綴高光（Accent）', '飄落粒子與雪脊高光／漸層終點', 'accentColor');

    if (config.colorMode === 'gradient') {
      const gradCard = makeCard(inner, '漸層效果參數');
      const typeRow = document.createElement('div');
      typeRow.className = 'ag-hf-row';
      const tl = document.createElement('div');
      const tTitle = document.createElement('div');
      tTitle.className = 'ag-hf-label';
      tTitle.textContent = '漸層模式';
      const tDesc = document.createElement('div');
      tDesc.className = 'ag-hf-desc';
      tDesc.textContent = '線性角度漸層、放射極光，或全色域流光彩虹循環。';
      tl.append(tTitle, tDesc);

      const typeSeg = document.createElement('div');
      typeSeg.className = 'ag-hf-seg';
      [
        ['linear', '線性'],
        ['radial', '放射'],
        ['rainbow', '彩虹流光']
      ].forEach(([val, txt]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        b.setAttribute('data-active', String(config.gradientType === val));
        b.addEventListener('click', () => {
          persistConfig({ customColorEnabled: true, colorMode: 'gradient', gradientType: val, nativeBehavior: 'replace' });
        });
        typeSeg.appendChild(b);
      });
      typeRow.append(tl, typeSeg);
      gradCard.appendChild(typeRow);

      addLiveRangeRow(gradCard, '漸層角度', '控制漸層方向（0° – 360°）。', 'gradientAngle', 0, 360, 5, (v) => `${Math.round(v)}°`, true);
      addLiveRangeRow(
        gradCard,
        '流光動態速度',
        '0.0x 為靜態漸層；調高則隨時間柔和流動變色。',
        'gradientShiftSpeed',
        0,
        2.0,
        0.05,
        (v) => (v === 0 ? '靜止' : `${v.toFixed(2)}x`),
        true
      );
    }
  }

  // --- Level 2B: Style, Speed & Physics ---
  function renderStyleSubpage(inner) {
    renderSubpageHeader(inner, '樣式、速度與物理', () => {
      persistConfig({
        cornerStyle: CORE.DEFAULT_CONFIG.cornerStyle,
        cornerLayout: CORE.DEFAULT_CONFIG.cornerLayout,
        particleShape: CORE.DEFAULT_CONFIG.particleShape,
        ridgeStyle: CORE.DEFAULT_CONFIG.ridgeStyle,
        fallSpeed: CORE.DEFAULT_CONFIG.fallSpeed,
        windSway: CORE.DEFAULT_CONFIG.windSway,
        particleScale: CORE.DEFAULT_CONFIG.particleScale,
        frostIntensity: CORE.DEFAULT_CONFIG.frostIntensity,
        snowDensity: CORE.DEFAULT_CONFIG.snowDensity,
        snowpackLevel: CORE.DEFAULT_CONFIG.snowpackLevel
      });
    });

    mountMiniPreviewStage(inner);

    // Corner Style
    const cornerCard = makeCard(inner, '角落特效樣式與佈局');
    const cGrid = document.createElement('div');
    cGrid.className = 'ag-hf-opt-grid';
    Object.entries(CORNER_STYLE_LABELS).forEach(([id, [title, desc]]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ag-hf-opt-btn';
      b.setAttribute('data-active', String(config.cornerStyle === id));
      b.innerHTML = `${title}<small>${desc}</small>`;
      b.addEventListener('click', () => {
        persistConfig({
          cornerStyle: id,
          nativeBehavior: id !== 'frost-ferns' ? 'replace' : config.nativeBehavior
        });
      });
      cGrid.appendChild(b);
    });
    cornerCard.appendChild(cGrid);

    const layoutRow = document.createElement('div');
    layoutRow.className = 'ag-hf-row';
    const ll = document.createElement('div');
    const lTitle = document.createElement('div');
    lTitle.className = 'ag-hf-label';
    lTitle.textContent = '角落佈局';
    const lDesc = document.createElement('div');
    lDesc.className = 'ag-hf-desc';
    lDesc.textContent = '選擇要渲染特效的輸入框角落位置。';
    ll.append(lTitle, lDesc);

    const layoutSel = document.createElement('select');
    Object.entries(CORNER_LAYOUT_LABELS).forEach(([val, txt]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      opt.selected = config.cornerLayout === val;
      layoutSel.appendChild(opt);
    });
    layoutSel.addEventListener('change', () => {
      persistConfig({
        cornerLayout: layoutSel.value,
        nativeBehavior: layoutSel.value !== 'diagonal' ? 'replace' : config.nativeBehavior
      });
    });
    layoutRow.append(ll, layoutSel);
    cornerCard.appendChild(layoutRow);

    // Particle Shape & Ridge Style
    const shapeCard = makeCard(inner, '飄落粒子樣式與頂部堆積');
    const sGrid = document.createElement('div');
    sGrid.className = 'ag-hf-opt-grid';
    Object.entries(PARTICLE_SHAPE_LABELS).forEach(([id, title]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ag-hf-opt-btn';
      b.setAttribute('data-active', String(config.particleShape === id));
      b.textContent = title;
      b.addEventListener('click', () => {
        persistConfig({
          particleShape: id,
          nativeBehavior: id !== 'auto' ? 'replace' : config.nativeBehavior
        });
      });
      sGrid.appendChild(b);
    });
    shapeCard.appendChild(sGrid);

    const ridgeRow = document.createElement('div');
    ridgeRow.className = 'ag-hf-row';
    const rl = document.createElement('div');
    const rTitle = document.createElement('div');
    rTitle.className = 'ag-hf-label';
    rTitle.textContent = '頂部堆積樣式';
    const rDesc = document.createElement('div');
    rDesc.className = 'ag-hf-desc';
    rDesc.textContent = '選擇立體積雪脊、柔和微光霧帶，或關閉堆積只保留飄落粒子。';
    rl.append(rTitle, rDesc);

    const ridgeSel = document.createElement('select');
    Object.entries(RIDGE_STYLE_LABELS).forEach(([val, txt]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      opt.selected = config.ridgeStyle === val;
      ridgeSel.appendChild(opt);
    });
    ridgeSel.addEventListener('change', () => {
      persistConfig({
        ridgeStyle: ridgeSel.value,
        nativeBehavior: ridgeSel.value !== 'snow-ridge' ? 'replace' : config.nativeBehavior
      });
    });
    ridgeRow.append(rl, ridgeSel);
    shapeCard.appendChild(ridgeRow);

    // Speed & Physics Sliders
    const physCard = makeCard(inner, '速度、風力與強度');
    addLiveRangeRow(physCard, '飄落速度', '控制雪花／花瓣的下落速度倍率（原版為 1.0x）。', 'fallSpeed', 0.2, 2.5, 0.1, (v) => `${v.toFixed(1)}x`, true);
    addLiveRangeRow(physCard, '風力搖擺幅度', '0.0x 垂直飄落；調高增加微風橫向擺盪。', 'windSway', 0, 2.5, 0.1, (v) => `${v.toFixed(1)}x`, true);
    addLiveRangeRow(physCard, '粒子大小倍率', '調整飄落粒子的視覺尺寸（原版為 1.0x）。', 'particleScale', 0.5, 2.0, 0.1, (v) => `${v.toFixed(1)}x`, true);
    addLiveRangeRow(physCard, '角落特效濃郁度', '調整冰霜／光暈的不透明度倍率。', 'frostIntensity', 0.2, 1.8, 0.05, (v) => `${Math.round(v * 100)}%`, true);
    addLiveRangeRow(physCard, '飄落密度', '控制同時飄落的粒子數量倍率。', 'snowDensity', 0.2, 2.0, 0.1, (v) => `${Math.round(v * 100)}%`, true);
    addLiveRangeRow(physCard, '基準堆積厚度', '未偵測到 Ctx % 或關閉上下文跟隨時的堆積高度。', 'snowpackLevel', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`, true);
  }

  // --- Level 2C: Interactions & Accessibility ---
  function renderInteractionsSubpage(inner) {
    renderSubpageHeader(inner, '互動手感與無障礙', () => {
      persistConfig({
        typingMelt: CORE.DEFAULT_CONFIG.typingMelt,
        meltCharCount: CORE.DEFAULT_CONFIG.meltCharCount,
        typingPuffs: CORE.DEFAULT_CONFIG.typingPuffs,
        submitBurst: CORE.DEFAULT_CONFIG.submitBurst,
        showDismissButton: CORE.DEFAULT_CONFIG.showDismissButton,
        respectReducedMotion: CORE.DEFAULT_CONFIG.respectReducedMotion,
        targetScope: CORE.DEFAULT_CONFIG.targetScope
      });
    });

    const card = makeCard(inner, '打字與訊息互動');
    addSwitchRow(card, '打字體溫融霜', '輸入文字時角落冰霜平滑融化，清空後重新凝結。', 'typingMelt');
    addLiveRangeRow(card, '融霜達滿字數', '輸入多少字時達到最大融化比例（原版為 24 字）。', 'meltCharCount', 6, 80, 2, (v) => `${Math.round(v)} 字`);
    addSwitchRow(card, '打字輕盈揚雪', '輸入節奏觸發頂部雪脊噴出細雪微粒。', 'typingPuffs');
    addSwitchRow(card, '送出訊息雪爆', '送出或清空輸入時爆出雪霧並震落表層積雪。', 'submitBurst');

    const uiCard = makeCard(inner, '顯示控制與無障礙');
    addSwitchRow(uiCard, '懸停顯示快速關閉鈕', '滑鼠移到雪脊上方時顯示迷你 × 關閉按鈕。', 'showDismissButton');
    addSwitchRow(uiCard, '尊重系統減少動態效果', '系統開啟 prefers-reduced-motion 時自動降級為靜態。', 'respectReducedMotion');

    const scopeRow = document.createElement('div');
    scopeRow.className = 'ag-hf-row';
    const sl = document.createElement('div');
    const st = document.createElement('div');
    st.className = 'ag-hf-label';
    st.textContent = '作用輸入框範圍';
    const sd = document.createElement('div');
    sd.className = 'ag-hf-desc';
    sd.textContent = '決定是否同時裝飾側邊分叉提問框與子代理輸入框。';
    sl.append(st, sd);

    const sel = document.createElement('select');
    [
      ['all', '全部聊天輸入框'],
      ['primary', '僅主對話輸入框']
    ].forEach(([val, txt]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      opt.selected = config.targetScope === val;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => persistConfig({ targetScope: sel.value }));
    scopeRow.append(sl, sel);
    uiCard.appendChild(scopeRow);
  }

  function renderSettingsPane() {
    const pane = document.getElementById(SETTINGS_PANE_ID);
    if (!pane) return;
    destroyPreviewController();
    pane.innerHTML = '';

    const inner = document.createElement('div');
    inner.className = 'ag-hf-inner';
    pane.appendChild(inner);

    if (activeSubpage === 'colors') {
      renderColorsSubpage(inner);
    } else if (activeSubpage === 'style') {
      renderStyleSubpage(inner);
    } else if (activeSubpage === 'interactions') {
      renderInteractionsSubpage(inner);
    } else {
      renderRootPage(inner);
    }
  }

  function syncSettingsNavItem() {
    if (disposed || !config.injectSettingsPanel) {
      cleanupSettingsUi();
      return;
    }

    const sidebar = document.querySelector('[data-testid="settings-sidebar"]');
    if (!sidebar) {
      if (settingsTabOpen || activeDlg) cleanupSettingsUi();
      return;
    }

    const dlg = sidebar.closest('[role="dialog"], .settings-modal-container') || sidebar.parentElement;
    const listRoot = sidebar.firstElementChild;
    const firstNavGroup =
      (listRoot &&
        (Array.from(listRoot.children).find((el) => el.querySelector?.('[data-testid^="settings-nav-item-"]')) ||
          listRoot.children[1])) ||
      sidebar;
    const splitRow =
      sidebar.closest('.relative.flex.w-full.h-full') ||
      dlg?.querySelector?.('.relative.flex.w-full.h-full') ||
      sidebar.parentElement;
    const rightPane = splitRow && splitRow.children && splitRow.children[1];
    if (!dlg || !firstNavGroup || !rightPane) return;

    activeDlg = dlg;
    rightPane.setAttribute('data-ag-hf-right-pane', '1');

    if (activeSidebar !== sidebar) {
      if (activeSidebar && boundSidebarClick) {
        try {
          activeSidebar.removeEventListener('click', boundSidebarClick, true);
        } catch {}
      }
      activeSidebar = sidebar;
      boundSidebarClick = (ev) => {
        const clickedBtn = ev.target?.closest?.('button');
        if (clickedBtn && clickedBtn.id !== SETTINGS_NAV_BTN_ID && settingsTabOpen) {
          setSettingsTabOpen(false);
        }
      };
      sidebar.addEventListener('click', boundSidebarClick, true);
    }

    let navWrap = document.getElementById(SETTINGS_NAV_WRAP_ID);
    if (!navWrap) {
      navWrap = document.createElement('div');
      navWrap.id = SETTINGS_NAV_WRAP_ID;
      navWrap.className = 'relative group/nav-item';
      const btn = document.createElement('button');
      btn.id = SETTINGS_NAV_BTN_ID;
      btn.type = 'button';
      btn.setAttribute('data-testid', SETTINGS_NAV_TESTID);
      const label = isChineseUi() ? '節慶點綴' : 'Seasonal Touches';
      btn.innerHTML =
        '<span class="ag-hf-nav-left">' +
        '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.85;flex-shrink:0" aria-hidden="true">' +
        '<path d="M8 1.5v13M2.4 4.75l11.2 6.5M13.6 4.75l-11.2 6.5M6.3 2.8L8 4.4l1.7-1.6M6.3 13.2L8 11.6l1.7 1.6"/>' +
        '</svg>' +
        `<span class="ag-hf-nav-label">${label}</span>` +
        '</span>' +
        `<span class="ag-hf-nav-ver">v${CORE.version}</span>`;

      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        activeSubpage = 'root';
        setSettingsTabOpen(true);
      });
      navWrap.appendChild(btn);
    }

    if (navWrap.parentElement !== firstNavGroup) {
      firstNavGroup.appendChild(navWrap);
    }

    let pane = document.getElementById(SETTINGS_PANE_ID);
    if (!pane) {
      pane = document.createElement('div');
      pane.id = SETTINGS_PANE_ID;
    }
    if (pane.parentElement !== rightPane) {
      rightPane.appendChild(pane);
    }

    if (settingsTabOpen) {
      activeDlg.setAttribute('data-ag-hf-settings-open', '1');
      if (!pane.firstChild) renderSettingsPane();
    }
  }

  function scheduleDomSync() {
    if (disposed || scanTimer !== null) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      if (disposed) return;
      syncComposers();
      syncSettingsNavItem();
    }, 180);
  }

  ensureStyleTag();
  syncComposers();
  syncSettingsNavItem();

  if (typeof MutationObserver === 'function' && document.body) {
    domObserver = new MutationObserver(scheduleDomSync);
    domObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'data-agy-theme', 'data-ag-codex-settings-open']
    });
  }

  contextTimer = window.setInterval(() => {
    if (disposed || document.hidden || !config.enabled || !config.snowEnabled || !config.followContextUsage) {
      return;
    }
    for (const [outerEl, entry] of attachedMap.entries()) {
      const frac = detectComposerContextFraction(outerEl);
      if (frac !== null) {
        entry.controller.setSnowpack(frac, { snap: false });
      }
    }
  }, 2500);

  globalScope[RUNTIME_KEY] = {
    version: CORE.version,
    updateConfig(nextConfig) {
      persistConfig(nextConfig, false);
    },
    getConfig() {
      return { ...config };
    },
    isSettingsTabOpen() {
      return settingsTabOpen;
    },
    getActiveSubpage() {
      return activeSubpage;
    },
    onHostActionResult(payload) {
      const reqId = payload?.reqId;
      if (!reqId || !pendingActions.has(reqId)) return;
      const entry = pendingActions.get(reqId);
      pendingActions.delete(reqId);
      window.clearTimeout(entry.timer);
      entry.resolve(payload.result || { ok: false });
    },
    triggerBurst(count = 22) {
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(count, false);
    },
    getStats() {
      return {
        attachedCount: attachedMap.size,
        theme: config.theme,
        enabled: config.enabled,
        nativeBehavior: config.nativeBehavior,
        customColorEnabled: config.customColorEnabled,
        colorMode: config.colorMode,
        cornerStyle: config.cornerStyle,
        particleShape: config.particleShape,
        fallSpeed: config.fallSpeed,
        detectedCtxPct: lastDetectedCtxPct,
        hotReloadCount: buildMeta.hotReloadCount || 0,
        commit: buildMeta.commit || null,
        activeSubpage,
        settingsMounted: Boolean(document.getElementById(SETTINGS_NAV_BTN_ID))
      };
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      for (const [, entry] of pendingActions.entries()) {
        window.clearTimeout(entry.timer);
        entry.resolve({ ok: false, message: 'Runtime reloaded' });
      }
      pendingActions.clear();
      if (scanTimer !== null) {
        window.clearTimeout(scanTimer);
        scanTimer = null;
      }
      if (contextTimer !== null) {
        window.clearInterval(contextTimer);
        contextTimer = null;
      }
      if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
      }
      closeQuickMenu();
      cleanupSettingsUi();
      for (const entry of attachedMap.values()) {
        entry.controller.destroy();
      }
      attachedMap.clear();
      document.getElementById(STYLE_ID)?.remove();
      delete globalScope[RUNTIME_KEY];
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
