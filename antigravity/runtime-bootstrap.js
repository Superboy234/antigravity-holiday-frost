/**
 * Antigravity Holiday Frost — Native Antigravity-Styled Renderer Runtime (antigravity/runtime-bootstrap.js)
 *
 * - Native Antigravity Settings aesthetic (Light & Dark dual tokens, pill controls, blue-glow cards)
 * - Persistent non-flickering live Antigravity composer preview
 * - Top section:    Official Seasonal Archive (2-column grid with future official holiday slot)
 * - Bottom section: Collapsible Custom Themes group (inline expandable Level-2 drawer under target)
 * - Footer:         Hardened JSON Preset Export / Import (anti-XSS/RCE/Prototype Pollution) & Live Hot-Reload Updater
 * - Performance:    Split top-level attribute observer (no subtree attr churn), Element-only childList filter, cached ridge gap, focus-aware polling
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
  const SAVE_INTERVAL_MS = 200;

  const INITIAL_BOOT_CONFIG = globalScope.__AG_HOLIDAY_FROST_BOOT_CONFIG__ || null;
  const INITIAL_META =
    globalScope.__AG_HOLIDAY_FROST_META__ && typeof globalScope.__AG_HOLIDAY_FROST_META__ === 'object'
      ? { ...globalScope.__AG_HOLIDAY_FROST_META__ }
      : { version: CORE.version, commit: null, hotReloadCount: 0 };

  const CORNER_STYLE_OPTIONS = Object.freeze([
    ['frost-ferns', '原版冰晶霜蕨'],
    ['soft-glow', '柔霧星塵'],
    ['sparkle-burst', '閃耀星芒'],
    ['minimal-rim', '極簡冰緣']
  ]);

  const CORNER_LAYOUT_OPTIONS = Object.freeze([
    ['diagonal', '原版對角（右上＋左下）'],
    ['top-corners', '頂部雙角'],
    ['all-corners', '四角全開']
  ]);

  const PARTICLE_SHAPE_OPTIONS = Object.freeze([
    ['auto', '跟隨目標預設'],
    ['flake', '原版圓晶雪花'],
    ['crystal', '六芒雪花 ❄'],
    ['petal', '旋轉花瓣'],
    ['sparkle', '四芒星芒'],
    ['heart', '愛心 ♥'],
    ['confetti', '節慶彩帶'],
    ['ember', '柔光星火']
  ]);

  const RIDGE_STYLE_OPTIONS = Object.freeze([
    ['snow-ridge', '原版立體積雪脊'],
    ['soft-mist', '柔和微光霧帶'],
    ['none', '僅飄落（無堆積）']
  ]);

  const HAT_POSITION_OPTIONS = Object.freeze([
    ['left', '原版左上角'],
    ['right', '右上角鏡像']
  ]);

  const HAT_COLOR_OPTIONS = Object.freeze([
    ['classic', '經典深紅毛呢'],
    ['theme', '跟隨主題 / 自訂漸層']
  ]);

  let prevUiState = null;
  if (globalScope[RUNTIME_KEY] && typeof globalScope[RUNTIME_KEY].destroy === 'function') {
    try {
      prevUiState = globalScope[RUNTIME_KEY].getUiState?.() || null;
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

  // On a hot reload the bundle may have been built before the previous runtime flushed its last change.
  let config = CORE.normalizeConfig({ ...loadStoredConfig(), ...prevUiState?.unsavedPatch });
  let buildMeta = { ...INITIAL_META };
  let initialReloadMsg = String(buildMeta.lastReloadNotice || '');
  if (!initialReloadMsg && buildMeta.lastReloadReason === 'git-update') {
    initialReloadMsg = `已更新至 v${buildMeta.version || CORE.version} (${buildMeta.commit || ''}) 並完成熱重載`;
  } else if (!initialReloadMsg && buildMeta.lastReloadReason === 'manual') {
    initialReloadMsg = `已完成熱重載 (#${buildMeta.hotReloadCount || 1})`;
  }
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
  let presetNotice = { tone: 'idle', text: '' }; // tone: 'idle' | 'ok' | 'err'

  let disposed = false;
  const attachedMap = new Map();
  const pendingActions = new Map();
  let actionSeq = 0;
  let scanTimer = null;
  let themeTimer = null;
  let themeSettleTimer = null;
  let contextTimer = null;
  let saveTimer = null;
  let unsavedPatch = null; // local changes the host has not been told about yet
  let removeQuickMenuListener = null;
  let domObserver = null;
  let attrObserver = null;
  let domReadyListener = null;
  let dlgAttrObserver = null;
  let ridgeGapCache = new WeakMap();
  const contextPctByOuter = new WeakMap(); // composer -> last percentage read, or null

  let settingsTabOpen = Boolean(prevUiState?.settingsTabOpen);
  let expandedTargetId = prevUiState?.expandedTargetId ?? null;
  let activeDrawerTab = prevUiState?.activeDrawerTab || 'color';
  let customSectionOpen =
    prevUiState?.customSectionOpen !== undefined
      ? Boolean(prevUiState.customSectionOpen)
      : CORE.THEMES[config.theme]?.source === 'custom';
  let previewSurfaceOverride = prevUiState?.previewSurfaceOverride || 'auto';

  let activeDlg = null;
  let boundSidebarClick = null;
  let previewController = null;
  let previewStatusTagEl = null;
  let controlsHostEl = null;

  function isChineseUi() {
    const lang = (document.documentElement?.lang || navigator.language || '').toLowerCase();
    if (lang.startsWith('zh')) return true;
    const sidebarText = document.querySelector('[data-testid="settings-sidebar"]')?.textContent || '';
    return /[\u4e00-\u9fff]/.test(sidebarText);
  }

  function createSvgElement(viewBox, width, height, paths) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < paths.length; i++) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', paths[i]);
      svg.appendChild(p);
    }
    return svg;
  }

  function invokeHostAction(action, extra = {}, timeoutMs = 20000) {
    return new Promise((resolve) => {
      if (typeof globalScope.__agHolidayFrostAction !== 'function') {
        resolve({ ok: false, message: '未偵測到背景守護程式連線' });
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
      // At document start (new-document script) there is no <head> or <html> yet; startDomWatch() calls
      // this again once the parser has produced them.
      const styleHost = document.head || document.documentElement;
      if (!styleHost) return;
      style = document.createElement('style');
      style.id = STYLE_ID;
      styleHost.appendChild(style);
    }

    const hideNative =
      config.enabled && config.nativeBehavior === 'replace'
        ? '[data-testid="holiday-hat-button"],[data-testid="holiday-frost-overlay"],[data-testid="holiday-snow-overlay"]{display:none !important;}'
        : '';

    const alignNativeSnowOnCodex =
      'html[data-ag-preset] body[data-agy-theme] [data-testid="holiday-snow-overlay"] > canvas,' +
      'html[data-ag-preset] body[data-agy-theme] [data-testid="holiday-snow-ridge-hit"]' +
      '{transform:translateY(5px);}';

    const selectArrowLight =
      'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 12 12%27 fill=%27none%27 stroke=%27%23475569%27 stroke-width=%271.6%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27%3E%3Cpath d=%27M3 4.5l3 3 3-3%27/%3E%3C/svg%3E")';
    const selectArrowDark =
      'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 12 12%27 fill=%27none%27 stroke=%27%23a1a1aa%27 stroke-width=%271.6%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27%3E%3Cpath d=%27M3 4.5l3 3 3-3%27/%3E%3C/svg%3E")';

    const cssText = `
${hideNative}
${alignNativeSnowOnCodex}

/* =====================================================================
 * Settings sidebar entry — pixel-aligned with native & Codex Theme
 * ===================================================================== */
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

/* =====================================================================
 * Native Antigravity Settings Right Pane Aesthetic (Light & Dark aware)
 * ===================================================================== */
#${SETTINGS_PANE_ID} {
  --hf-fg: var(--foreground, #0f172a);
  --hf-muted: var(--muted-foreground, #64748b);
  --hf-line: var(--border, rgba(15, 23, 42, 0.11));
  --hf-surface: rgba(15, 23, 42, 0.028);
  --hf-surface-hover: rgba(15, 23, 42, 0.06);
  --hf-pill-bg: var(--secondary, rgba(15, 23, 42, 0.055));
  --hf-pill-border: rgba(15, 23, 42, 0.13);
  --hf-pill-active: var(--card, #ffffff);
  --hf-pill-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
  --hf-swatch-border: rgba(15, 23, 42, 0.18);
  --hf-switch-off: rgba(15, 23, 42, 0.22);
  --hf-sel-border: rgba(37, 99, 235, 0.56);
  --hf-sel-bg: rgba(59, 130, 246, 0.08);
  --hf-option-bg: #ffffff;
  --hf-option-fg: #0f172a;
  --hf-ok: #059669;
  --hf-err: #dc2626;
  --hf-select-arrow: ${selectArrowLight};
  color-scheme: light;
  display: none;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  padding: 32px 44px 56px;
  color: var(--hf-fg);
  font-family: var(--font-sans, inherit);
  box-sizing: border-box;
}
:is(html.dark, body.dark, body.theme-dark, html[data-ag-theme-mode="dark"], body[data-theme="dark"]) #${SETTINGS_PANE_ID} {
  --hf-fg: var(--foreground, #f4f4f5);
  --hf-muted: var(--muted-foreground, #a1a1aa);
  --hf-line: var(--border, rgba(255, 255, 255, 0.095));
  --hf-surface: rgba(255, 255, 255, 0.03);
  --hf-surface-hover: rgba(255, 255, 255, 0.068);
  --hf-pill-bg: var(--secondary, rgba(255, 255, 255, 0.065));
  --hf-pill-border: rgba(255, 255, 255, 0.13);
  --hf-pill-active: rgba(255, 255, 255, 0.15);
  --hf-pill-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
  --hf-swatch-border: rgba(255, 255, 255, 0.2);
  --hf-switch-off: rgba(255, 255, 255, 0.22);
  --hf-sel-border: rgba(59, 130, 246, 0.56);
  --hf-sel-bg: rgba(59, 130, 246, 0.1);
  --hf-option-bg: #232326;
  --hf-option-fg: #f4f4f5;
  --hf-ok: #34d399;
  --hf-err: #f87171;
  --hf-select-arrow: ${selectArrowDark};
  color-scheme: dark;
}
[data-ag-hf-settings-open="1"] [data-ag-hf-right-pane="1"] > :not(#${SETTINGS_PANE_ID}) {
  display: none !important;
}
[data-ag-hf-settings-open="1"] #${SETTINGS_PANE_ID} {
  display: block !important;
}

#${SETTINGS_PANE_ID} .ag-hf-shell {
  max-width: 680px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 28px;
}

/* Page header */
#${SETTINGS_PANE_ID} .ag-hf-page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-page-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.015em;
  color: var(--hf-fg);
}
#${SETTINGS_PANE_ID} .ag-hf-page-desc {
  margin: 6px 0 0;
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--hf-muted);
}

/* Live Preview Stage */
#${SETTINGS_PANE_ID} .ag-hf-preview-stage {
  --hf-pv-fg: var(--hf-fg);
  --hf-pv-muted: var(--hf-muted);
  --hf-pv-btn-bg: var(--hf-pill-bg);
  --hf-pv-btn-hover: var(--hf-surface-hover);
  --hf-pv-btn-border: var(--hf-pill-border);
  position: relative;
  border-radius: 14px;
  border: 1px solid var(--hf-line);
  padding: 84px 40px 20px;
  background: radial-gradient(circle at 50% 0%, rgba(59, 130, 246, 0.06), transparent 65%), var(--hf-surface);
  color: var(--hf-pv-fg);
  transition: background-color 180ms ease, color 180ms ease, border-color 180ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-stage[data-preview-surface="dark"] {
  --hf-pv-fg: #f4f4f5;
  --hf-pv-muted: #a1a1aa;
  --hf-pv-btn-bg: rgba(255, 255, 255, 0.08);
  --hf-pv-btn-hover: rgba(255, 255, 255, 0.15);
  --hf-pv-btn-border: rgba(255, 255, 255, 0.18);
  background: radial-gradient(circle at 50% 0%, rgba(96, 165, 250, 0.08), transparent 65%), #141416;
  color: #f4f4f5;
  border-color: rgba(255, 255, 255, 0.1);
}
#${SETTINGS_PANE_ID} .ag-hf-preview-stage[data-preview-surface="light"] {
  --hf-pv-fg: #0f172a;
  --hf-pv-muted: #475569;
  --hf-pv-btn-bg: rgba(15, 23, 42, 0.06);
  --hf-pv-btn-hover: rgba(15, 23, 42, 0.12);
  --hf-pv-btn-border: rgba(15, 23, 42, 0.18);
  background: radial-gradient(circle at 50% 0%, rgba(59, 130, 246, 0.07), transparent 65%), #f3f5f8;
  color: #0f172a;
  border-color: rgba(15, 23, 42, 0.12);
}
#${SETTINGS_PANE_ID} .ag-hf-preview-toolbar {
  position: absolute;
  top: 10px;
  left: 14px;
  right: 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  z-index: 4;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-toolbar .ag-hf-pill-btn {
  color: var(--hf-pv-fg) !important;
  background: var(--hf-pv-btn-bg) !important;
  border-color: var(--hf-pv-btn-border) !important;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-toolbar .ag-hf-pill-btn:hover {
  background: var(--hf-pv-btn-hover) !important;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-tag {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--hf-pv-muted);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-outer {
  position: relative;
  border-radius: 21px;
  padding: 1px;
  background: rgba(15, 23, 42, 0.14);
}
:is(html.dark, body.dark, body.theme-dark, html[data-ag-theme-mode="dark"], body[data-theme="dark"]) #${SETTINGS_PANE_ID} .ag-hf-preview-outer {
  background: #262626;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-stage[data-preview-surface="dark"] .ag-hf-preview-outer {
  background: #262626;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-stage[data-preview-surface="light"] .ag-hf-preview-outer {
  background: rgba(15, 23, 42, 0.14);
}
#${SETTINGS_PANE_ID} .ag-hf-preview-card {
  position: relative;
  z-index: 1;
  border-radius: 20px;
  background: var(--card, #ffffff);
  color: var(--hf-fg);
  border: 1px solid rgba(15, 23, 42, 0.08);
  padding: 12px 15px 10px;
  box-shadow: 0 3px 12px rgba(15, 23, 42, 0.07);
  transition: background-color 180ms ease, color 180ms ease;
}
:is(html.dark, body.dark, body.theme-dark, html[data-ag-theme-mode="dark"], body[data-theme="dark"]) #${SETTINGS_PANE_ID} .ag-hf-preview-card {
  background: #363636;
  color: #f4f4f5;
  border-color: rgba(255, 255, 255, 0.07);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.22);
}
#${SETTINGS_PANE_ID} .ag-hf-preview-stage[data-preview-surface="dark"] .ag-hf-preview-card {
  background: #363636;
  color: #f4f4f5;
  border: 1px solid rgba(255, 255, 255, 0.07);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.22);
}
#${SETTINGS_PANE_ID} .ag-hf-preview-stage[data-preview-surface="light"] .ag-hf-preview-card {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 3px 12px rgba(15, 23, 42, 0.06);
}
#${SETTINGS_PANE_ID} .ag-hf-preview-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.45;
  padding: 0;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-input::placeholder {
  color: inherit;
  opacity: 0.48;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
  font-size: 11.5px;
  opacity: 0.7;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-send {
  width: 24px;
  height: 24px;
  border-radius: 9999px;
  border: none;
  background: var(--primary, #3b82f6);
  color: #ffffff;
  font-size: 13px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 120ms ease, opacity 120ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-preview-send:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Native Airy Sections */
#${SETTINGS_PANE_ID} .ag-hf-controls-host {
  display: flex;
  flex-direction: column;
  gap: 28px;
}
#${SETTINGS_PANE_ID} .ag-hf-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
#${SETTINGS_PANE_ID} .ag-hf-sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
#${SETTINGS_PANE_ID} .ag-hf-sec-title {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--hf-fg);
}
#${SETTINGS_PANE_ID} .ag-hf-sec-sub {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--hf-muted);
}

/* Official & Custom 2-Column Grid (future-ready for multiple official seasonal drops) */
#${SETTINGS_PANE_ID} .ag-hf-card-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
#${SETTINGS_PANE_ID} .ag-hf-target-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 13px 15px;
  border-radius: 12px;
  border: 1px solid var(--hf-line);
  background: var(--hf-surface);
  color: var(--hf-fg);
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  transition: border-color 140ms ease, background-color 140ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-target-card:hover {
  background: var(--hf-surface-hover);
  border-color: rgba(148, 163, 184, 0.3);
}
#${SETTINGS_PANE_ID} .ag-hf-target-card[data-active="true"] {
  border-color: var(--hf-sel-border);
  background: var(--hf-sel-bg);
}
#${SETTINGS_PANE_ID} .ag-hf-archive-slot {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 13px 15px;
  border-radius: 12px;
  border: 1px dashed var(--hf-line);
  background: transparent;
  color: var(--hf-muted);
  user-select: none;
}
#${SETTINGS_PANE_ID} .ag-hf-archive-slot.ag-hf-slot-full {
  grid-column: 1 / -1;
  padding: 10px 15px;
}
#${SETTINGS_PANE_ID} .ag-hf-slot-icon {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  border: 1px dashed var(--hf-line);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  opacity: 0.72;
}
#${SETTINGS_PANE_ID} .ag-hf-target-left {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
#${SETTINGS_PANE_ID} .ag-hf-swatch-ring {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  border: 1px solid var(--hf-swatch-border);
  flex-shrink: 0;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
}
#${SETTINGS_PANE_ID} .ag-hf-target-title {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--hf-fg);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
#${SETTINGS_PANE_ID} .ag-hf-target-desc {
  font-size: 11.5px;
  color: var(--hf-muted);
  margin-top: 2px;
}
#${SETTINGS_PANE_ID} .ag-hf-target-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  color: var(--hf-muted);
}
#${SETTINGS_PANE_ID} .ag-hf-chev {
  display: inline-block;
  font-size: 12px;
  transition: transform 150ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-chev[data-open="true"] {
  transform: rotate(90deg);
}

/* Native disclosure toggle */
#${SETTINGS_PANE_ID} .ag-hf-disclosure {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--hf-fg);
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-disclosure:hover {
  opacity: 0.85;
}
#${SETTINGS_PANE_ID} .ag-hf-count-pill {
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 9999px;
  background: var(--hf-pill-bg);
  color: var(--hf-muted);
  font-weight: 500;
}

/* Inline Level-2 Drawer */
#${SETTINGS_PANE_ID} .ag-hf-drawer {
  border-radius: 12px;
  border: 1px solid var(--hf-line);
  background: var(--hf-surface);
  padding: 15px 20px 6px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
#${SETTINGS_PANE_ID} .ag-hf-drawer-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--hf-line);
}
#${SETTINGS_PANE_ID} .ag-hf-drawer-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--hf-muted);
}

/* Pill Segmented Control */
#${SETTINGS_PANE_ID} .ag-hf-seg {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 9999px;
  background: var(--hf-pill-bg);
  border: 1px solid var(--hf-line);
  gap: 2px;
}
#${SETTINGS_PANE_ID} .ag-hf-seg button {
  padding: 4px 12px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: var(--hf-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-seg button[data-active="true"] {
  background: var(--hf-pill-active);
  color: var(--hf-fg);
  box-shadow: var(--hf-pill-shadow);
}

/* Native Hairline List Rows */
#${SETTINGS_PANE_ID} .ag-hf-list {
  display: flex;
  flex-direction: column;
}
#${SETTINGS_PANE_ID} .ag-hf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 12px 0;
}
#${SETTINGS_PANE_ID} .ag-hf-row + .ag-hf-row {
  border-top: 1px solid var(--hf-line);
}
#${SETTINGS_PANE_ID} .ag-hf-label {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--hf-fg);
}
#${SETTINGS_PANE_ID} .ag-hf-desc {
  font-size: 12px;
  color: var(--hf-muted);
  margin-top: 2px;
  line-height: 1.4;
}
#${SETTINGS_PANE_ID} .ag-hf-desc[data-tone="ok"] {
  color: var(--hf-ok);
}
#${SETTINGS_PANE_ID} .ag-hf-desc[data-tone="err"] {
  color: var(--hf-err);
}
#${SETTINGS_PANE_ID} .ag-hf-mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11.5px;
}

/* Aligned slider + fixed-width readout pill */
#${SETTINGS_PANE_ID} .ag-hf-range-ctl {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
#${SETTINGS_PANE_ID} .ag-hf-val-pill {
  min-width: 52px;
  padding: 3px 8px;
  border-radius: 9999px;
  border: 1px solid var(--hf-line);
  background: var(--hf-pill-bg);
  color: var(--hf-fg);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-variant-numeric: tabular-nums;
  font-size: 11.5px;
  text-align: center;
}
#${SETTINGS_PANE_ID} input[type="range"] {
  width: 138px;
  accent-color: var(--primary, #3b82f6);
  cursor: pointer;
}

/* Pill buttons & Styled Select */
#${SETTINGS_PANE_ID} .ag-hf-pill-btn {
  padding: 5px 13px;
  border-radius: 9999px;
  border: 1px solid var(--hf-pill-border);
  background: var(--hf-pill-bg);
  color: var(--hf-fg);
  cursor: pointer;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-pill-btn:hover:not(:disabled) {
  background: var(--hf-surface-hover);
  border-color: rgba(148, 163, 184, 0.38);
}
#${SETTINGS_PANE_ID} .ag-hf-pill-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
#${SETTINGS_PANE_ID} .ag-hf-pill-btn-primary {
  border-color: var(--hf-sel-border);
  background: var(--hf-sel-bg);
}
#${SETTINGS_PANE_ID} .ag-hf-pill-btn-sm {
  padding: 3px 10px;
  font-size: 11.5px;
}
#${SETTINGS_PANE_ID} select {
  appearance: none;
  -webkit-appearance: none;
  padding: 5px 28px 5px 12px;
  border-radius: 9999px;
  border: 1px solid var(--hf-pill-border);
  background-color: var(--hf-pill-bg);
  background-image: var(--hf-select-arrow);
  background-repeat: no-repeat;
  background-position: right 10px center;
  color: var(--hf-fg);
  font-family: inherit;
  font-size: 12px;
  outline: none;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} select option {
  background-color: var(--hf-option-bg);
  color: var(--hf-option-fg);
}
#${SETTINGS_PANE_ID} select:hover {
  border-color: rgba(148, 163, 184, 0.38);
}

/* Color controls */
#${SETTINGS_PANE_ID} .ag-hf-color-ctl {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
#${SETTINGS_PANE_ID} input[type="color"] {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--hf-swatch-border);
  border-radius: 9999px;
  background: transparent;
  cursor: pointer;
  overflow: hidden;
}
#${SETTINGS_PANE_ID} input[type="color"]::-webkit-color-swatch-wrapper {
  padding: 0;
}
#${SETTINGS_PANE_ID} input[type="color"]::-webkit-color-swatch {
  border: none;
  border-radius: 9999px;
}
#${SETTINGS_PANE_ID} .ag-hf-hex-input {
  width: 78px;
  padding: 4px 10px;
  border-radius: 9999px;
  border: 1px solid var(--hf-pill-border);
  background: var(--hf-pill-bg);
  color: var(--hf-fg);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11.5px;
  text-align: center;
  text-transform: uppercase;
  outline: none;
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
  border-radius: 9999px;
  background: var(--hf-switch-off);
  transition: background-color 150ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-track::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 9999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 150ms ease;
}
/* The checkbox has no box of its own, so the app's focus ring cannot show on it. */
#${SETTINGS_PANE_ID} .ag-hf-switch input:focus-visible + .ag-hf-track {
  outline: 2px solid var(--nux-focus-ring, var(--primary, #60a5fa));
  outline-offset: 2px;
}
#${SETTINGS_PANE_ID} .ag-hf-switch input:checked + .ag-hf-track {
  background: var(--primary, #3b82f6);
}
#${SETTINGS_PANE_ID} .ag-hf-switch input:checked + .ag-hf-track::after {
  transform: translateX(16px);
}

#${SETTINGS_PANE_ID} .ag-hf-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* Snow ridge right-click quick menu (Light & Dark aware) */
#${POPOVER_ID} {
  position: fixed;
  z-index: 2147483640;
  min-width: 186px;
  padding: 6px;
  border-radius: 10px;
  border: 1px solid var(--border, rgba(15, 23, 42, 0.14));
  background: var(--popover, var(--card, rgba(255, 255, 255, 0.96)));
  color: var(--popover-foreground, var(--foreground, #0f172a));
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16);
  font-family: inherit;
  font-size: 12.5px;
  backdrop-filter: blur(12px);
}
:is(html.dark, body.dark, body.theme-dark, html[data-ag-theme-mode="dark"], body[data-theme="dark"]) #${POPOVER_ID} {
  border-color: var(--border, rgba(255, 255, 255, 0.14));
  background: var(--popover, var(--card, rgba(24, 24, 27, 0.96)));
  color: var(--popover-foreground, var(--foreground, #f4f4f5));
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.42);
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
    // Assigning identical text still makes the browser drop and re-parse the whole sheet and restyle.
    if (style.textContent !== cssText) style.textContent = cssText;
  }

  function destroyPreviewController() {
    if (previewController) {
      try {
        previewController.destroy();
      } catch {}
      previewController = null;
    }
    previewStatusTagEl = null;
    controlsHostEl = null;
  }

  function syncPreviewController() {
    if (previewStatusTagEl) {
      previewStatusTagEl.textContent = config.enabled
        ? '即時預覽 · 可直接輸入測試融霜與雪爆'
        : '即時預覽 · 目前已停用總開關';
    }
    if (!previewController) return;
    previewController.updateConfig({
      ...config,
      followContextUsage: false,
      showDismissButton: false
    });
    previewController.setSnowpack(config.snowpackLevel, { snap: false });
    previewController.refreshTheme();
  }

  function writeSave() {
    unsavedPatch = null;
    const json = JSON.stringify(config);
    try {
      globalScope.localStorage?.setItem(STORAGE_KEY, json);
    } catch {}
    if (typeof globalScope.__agHolidayFrostSaveConfig === 'function') {
      try {
        globalScope.__agHolidayFrostSaveConfig(json);
      } catch {}
    }
  }

  function flushPendingSave() {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (unsavedPatch) writeSave();
  }

  /**
   * Save now, then at most once per SAVE_INTERVAL_MS while changes keep coming. Dragging a slider or a
   * colour picker fires an input event per pointer move, and every save is a CDP round trip plus a file
   * write on the host. The last value is always sent.
   */
  function saveLocalChange(patch) {
    unsavedPatch = { ...unsavedPatch, ...patch };
    if (saveTimer !== null) return;
    writeSave();
    const onSlot = () => {
      saveTimer = null;
      if (!unsavedPatch) return;
      writeSave();
      saveTimer = window.setTimeout(onSlot, SAVE_INTERVAL_MS);
    };
    saveTimer = window.setTimeout(onSlot, SAVE_INTERVAL_MS);
  }

  // A reload or a closed window would otherwise drop a change that is still waiting for its slot
  window.addEventListener('pagehide', flushPendingSave);

  function persistConfig(nextPartial, pushToHost = true, rerenderControls = true) {
    // A push from the host may predate a local change that is still waiting for its save slot; the local
    // change is newer, so it stays on top.
    const patch = pushToHost ? nextPartial : { ...nextPartial, ...unsavedPatch };
    config = CORE.normalizeConfig({ ...config, ...(patch || {}) });
    if (pushToHost) {
      saveLocalChange(nextPartial);
    } else {
      try {
        globalScope.localStorage?.setItem(STORAGE_KEY, JSON.stringify(config));
      } catch {}
    }

    ensureStyleTag();
    applyConfigToAll();
    syncPreviewController();
    if (settingsTabOpen && rerenderControls) {
      renderControlsSection();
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

  function hasVisibleNativeHolidayHat(outerEl) {
    if (!outerEl) return false;
    const scopes = [outerEl, outerEl.parentElement].filter(Boolean);
    for (let i = 0; i < scopes.length; i++) {
      const buttons = scopes[i].querySelectorAll('[data-testid="holiday-hat-button"]');
      for (let j = 0; j < buttons.length; j++) {
        const btn = buttons[j];
        if (btn.hasAttribute('data-ag-hf-role')) continue;
        const cs = window.getComputedStyle(btn);
        const opacity = Number.parseFloat(cs.opacity);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && (!Number.isFinite(opacity) || opacity > 0.05)) {
          return true;
        }
      }
    }
    return false;
  }

  function parsePercent(text) {
    const m = String(text || '').match(/(\d{1,3})\s*%/);
    if (!m) return null;
    const pct = Number(m[1]);
    return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : null;
  }

  /**
   * Percentage shown by the host's context-usage control inside `scope`, or null.
   * The usage ring is matched by its test id (its label is localized: "Context window 42% full",
   * "脈絡窗口已使用 42%"); other context-labelled controls are only a fallback for other host builds. Every
   * candidate is inspected, because the composer footer starts with the "Add Context" button, which
   * matches the generic selector but carries no percentage. Text is only trusted on small, label-like
   * elements that are not part of the editor, so neither the user's draft nor chat content can match.
   * When `scope` is an ancestor of the composer, controls that belong to a different composer are skipped.
   */
  function readContextPercent(scope, outerEl) {
    const candidates = [
      ...scope.querySelectorAll('[data-testid="context-usage-indicator"]'),
      ...scope.querySelectorAll('[aria-label*="context" i], [data-testid*="context" i]')
    ];
    for (const el of candidates) {
      if (el.closest('[contenteditable], textarea, [data-ag-hf-role]')) continue;
      if (scope !== outerEl) {
        const owner = el.closest('.surface-composer');
        if (owner && owner !== outerEl) continue;
      }
      const fromLabel = parsePercent(el.getAttribute('aria-label'));
      if (fromLabel !== null) return fromLabel;
      const text = el.textContent || '';
      if (text.length <= 48) {
        const fromText = parsePercent(text);
        if (fromText !== null) return fromText;
      }
    }
    return null;
  }

  function detectComposerContextFraction(outerEl) {
    const pills = document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill');
    for (const pill of pills) {
      const m = (pill.textContent || '').match(/\bCtx\s*[:·]?\s*(\d{1,3})\s*%/i);
      if (m) {
        const pct = Number(m[1]);
        if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
          contextPctByOuter.set(outerEl, pct);
          return pct / 100;
        }
      }
    }

    // The composer itself first, so an indicator elsewhere on the page can never win over its own.
    const scopes = [outerEl, outerEl?.parentElement, outerEl?.parentElement?.parentElement].filter(Boolean);
    for (const scope of scopes) {
      const pct = readContextPercent(scope, outerEl);
      if (pct !== null) {
        contextPctByOuter.set(outerEl, pct);
        return pct / 100;
      }
    }
    contextPctByOuter.set(outerEl, null);
    return null;
  }

  /** The percentage to report: the first composer that shows one. */
  function detectedContextPct() {
    for (const outerEl of attachedMap.keys()) {
      const pct = contextPctByOuter.get(outerEl) ?? null;
      if (pct !== null) return pct;
    }
    return null;
  }

  // A non-inset box-shadow with zero offset, zero blur and a spread of 3px or more (computed values
  // serialise as "<color> <x> <y> <blur> <spread> [inset]"). 3px rather than 4px so a measurement taken
  // while the host's 200 ms box-shadow transition is still running does not miss the frame.
  const FRAME_RING_SHADOW_RE = /(?:^|\s)0px 0px 0px (?:[3-9]|\d{2,})(?:\.\d+)?px(?!\s+inset)/;

  function getRidgeTopGap(outerEl) {
    if (!document.body || !document.body.hasAttribute('data-agy-theme')) return 0;
    if (document.documentElement?.hasAttribute('data-ag-preset')) return 0;
    if (outerEl) {
      if (ridgeGapCache.has(outerEl)) {
        return ridgeGapCache.get(outerEl);
      }
      let gap = 5;
      try {
        const cs = window.getComputedStyle(outerEl);
        const padTop = Number.parseFloat(cs.paddingTop) || 0;
        const beforeContent = window.getComputedStyle(outerEl, '::before')?.content;
        // The stock theme draws its 5px frame as box-shadow spread rings around the composer
        // ("<color> 0px 0px 0px 4px, <color> 0px 0px 0px 5px"), with no padding and no ::before.
        const hasFrameRing = FRAME_RING_SHADOW_RE.test(String(cs.boxShadow || ''));
        if (!hasFrameRing && padTop <= 2 && (!beforeContent || beforeContent === 'none')) gap = 0;
      } catch {}
      ridgeGapCache.set(outerEl, gap);
      return gap;
    }
    return 5;
  }

  function closeQuickMenu() {
    removeQuickMenuListener?.();
    removeQuickMenuListener = null;
    document.getElementById(POPOVER_ID)?.remove();
  }

  function openQuickMenu(evt) {
    closeQuickMenu();
    const menu = document.createElement('div');
    menu.id = POPOVER_ID;
    const x = Math.min(window.innerWidth - 210, Math.max(8, evt.clientX));
    const y = Math.min(window.innerHeight - 160, Math.max(8, evt.clientY - 12));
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
    addItem(config.hatEnabled ? '隱藏聖誕帽' : '戴上聖誕帽', '🎅', () => {
      persistConfig({ hatEnabled: !config.hatEnabled, enabled: true });
    });
    addItem(config.hatCardEnabled ? '停用點擊展開卡片' : '啟用點擊展開卡片', '🎁', () => {
      persistConfig({ hatCardEnabled: !config.hatCardEnabled, hatEnabled: true, enabled: true });
    });
    const sep = document.createElement('div');
    sep.className = 'ag-hf-sep';
    menu.appendChild(sep);
    addItem('聖誕帽派對煙火', '🎉', () => {
      for (const entry of attachedMap.values()) entry.controller.triggerHatParty();
    });
    addItem('觸發雪爆測試', '❄', () => {
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(22, false);
    });
    addItem('立即熱重載', '↻', () => void invokeHostAction('hotReload'));

    document.body.appendChild(menu);
    const onOutside = (e) => {
      if (!menu.contains(e.target)) closeQuickMenu();
    };
    window.addEventListener('pointerdown', onOutside, true);
    removeQuickMenuListener = () => window.removeEventListener('pointerdown', onOutside, true);
  }

  // The collapsed floating pill reuses .surface-composer for a 42px trigger button. The official effect
  // only decorates real composers, so the pill is skipped.
  const NON_COMPOSER_SELECTOR =
    '.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]';

  /** True for the plugin's own layers and for the official overlay nodes: never a composer card. */
  function isOverlayLayer(el) {
    return el.hasAttribute('data-ag-hf-role') || /^holiday-/.test(el.getAttribute('data-testid') || '');
  }

  function resolveComposerCard(outer) {
    const byClass = outer.querySelector('.surface-composer-card');
    if (byClass) return byClass;
    // Fallback for hosts without the card class. outer.firstElementChild is not usable: the engine
    // inserts its snow wrapper as the first child, and the official overlay is rendered before the card.
    const children = Array.from(outer.children).filter((el) => !isOverlayLayer(el));
    return children.find((el) => el.querySelector('[contenteditable="true"], textarea')) || children[0] || null;
  }

  function findComposerTargets() {
    const outers = Array.from(document.querySelectorAll('.surface-composer'));
    const fallbackById = document.getElementById('antigravity.agentSidePanelInputBox');
    if (fallbackById && !outers.includes(fallbackById)) outers.push(fallbackById);

    const targets = [];
    for (const outer of outers) {
      if (!outer.isConnected) continue;
      if (typeof outer.matches === 'function' && outer.matches(NON_COMPOSER_SELECTOR)) continue;
      if (config.targetScope === 'primary') {
        const isPrimary =
          outer.id === 'antigravity.agentSidePanelInputBox' ||
          !outer.closest('[data-testid="side-question-tab-composer"],[data-testid="subagent-tab-composer"]');
        if (!isPrimary) continue;
      }
      const card = resolveComposerCard(outer);
      if (!card || card === outer) continue;
      const input = card.querySelector('[contenteditable="true"]') || card.querySelector('textarea') || null;
      targets.push({ outer, card, input });
    }
    return targets;
  }

  function effectiveConfigForOuter(outerEl) {
    if (config.nativeBehavior !== 'yield') return config;
    const nativeFrostSnow = hasVisibleNativeHolidayOverlay(outerEl);
    const nativeHat = hasVisibleNativeHolidayHat(outerEl);
    if (!nativeFrostSnow && !nativeHat) return config;
    return {
      ...config,
      frostEnabled: nativeFrostSnow ? false : config.frostEnabled,
      snowEnabled: nativeFrostSnow ? false : config.snowEnabled,
      hatEnabled: nativeHat ? false : config.hatEnabled
    };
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

  function syncComposers(forceThemeRefresh = false) {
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
          // The native overlay can mount or unmount long after this composer was attached (the official
          // date gate closes on Jan 2 while the window stays open, the user toggles the native switch,
          // a feature flag resolves late). Re-evaluate the yield decision on every DOM sync instead of
          // freezing the one taken at attach time.
          const effective = effectiveConfigForOuter(outer);
          const prev = existing.controller.getConfig();
          if (
            prev.enabled !== effective.enabled ||
            prev.frostEnabled !== effective.frostEnabled ||
            prev.snowEnabled !== effective.snowEnabled ||
            prev.hatEnabled !== effective.hatEnabled
          ) {
            existing.controller.updateConfig(effective);
          }
          if (forceThemeRefresh) {
            existing.controller.refreshTheme();
          }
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
        onHideHat: () => persistConfig({ hatEnabled: false }),
        onOpenSettings: (evt) => openQuickMenu(evt)
      });
      attachedMap.set(outer, { controller, cardEl: card, inputEl: input });
    }
  }

  // ============================================================================
  // Hardened Preset Export / Import Actions
  // ============================================================================
  function handleExportPreset() {
    try {
      const jsonText = CORE.exportPresetJson(config, { name: CORE.THEMES[config.theme]?.label || config.theme });
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const safeTheme = String(config.theme || 'custom').replace(/[^a-z0-9-]/gi, '');
      const a = document.createElement('a');
      a.href = url;
      a.download = `holiday-frost-preset-${safeTheme}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      presetNotice = { tone: 'ok', text: `已導出 ${a.download}（純資料白名單格式）` };
    } catch (err) {
      presetNotice = { tone: 'err', text: `導出失敗：${err?.message || '未知錯誤'}` };
    }
    renderControlsSection();
  }

  async function handleCopyPreset() {
    try {
      const jsonText = CORE.exportPresetJson(config, { name: CORE.THEMES[config.theme]?.label || config.theme });
      await navigator.clipboard.writeText(jsonText);
      presetNotice = { tone: 'ok', text: '已複製安全設定 JSON 至剪貼簿' };
    } catch {
      presetNotice = { tone: 'err', text: '無法寫入剪貼簿，請改用「導出 JSON」' };
    }
    renderControlsSection();
  }

  function handleImportFileSelected(file) {
    if (!file) return;
    if (file.size > CORE.MAX_PRESET_BYTES) {
      presetNotice = {
        tone: 'err',
        text: `檔案過大（${file.size} bytes，安全上限 ${CORE.MAX_PRESET_BYTES} bytes），已拒絕導入`
      };
      renderControlsSection();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const result = CORE.importPresetJson(raw, config);
      if (!result.ok) {
        presetNotice = { tone: 'err', text: `已攔截導入：${result.error}` };
        renderControlsSection();
        return;
      }
      const nextThemeObj = CORE.THEMES[result.config.theme];
      if (nextThemeObj?.source === 'custom') customSectionOpen = true;
      expandedTargetId = result.config.theme;
      const ignoredNote =
        result.ignoredKeys.length > 0 ? `（已自動忽略 ${result.ignoredKeys.length} 個非白名單欄位）` : '';
      presetNotice = {
        tone: 'ok',
        text: `已安全導入 ${result.acceptedCount} 項設定${result.meta.name ? ` · ${result.meta.name}` : ''}${ignoredNote}`
      };
      persistConfig(result.config, true, true);
    };
    reader.onerror = () => {
      presetNotice = { tone: 'err', text: '讀取設定檔失敗' };
      renderControlsSection();
    };
    reader.readAsText(file, 'utf-8');
  }

  // ============================================================================
  // Native Antigravity-Styled Settings UI
  // ============================================================================
  function syncNavEntryState() {
    const btn = document.getElementById(SETTINGS_NAV_BTN_ID);
    if (settingsTabOpen) btn?.setAttribute('aria-current', 'page');
    else btn?.removeAttribute('aria-current');
  }

  function setSettingsTabOpen(open) {
    settingsTabOpen = Boolean(open);
    syncNavEntryState();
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
      ensureSettingsPaneShell();
      renderControlsSection();
    }
  }

  function cleanupSettingsUi() {
    settingsTabOpen = false;
    destroyPreviewController();
    if (activeDlg && boundSidebarClick) {
      activeDlg.removeEventListener('click', boundSidebarClick, true);
      activeDlg.removeEventListener('keydown', boundSidebarClick, true);
    }
    boundSidebarClick = null;
    if (dlgAttrObserver) {
      dlgAttrObserver.disconnect();
      dlgAttrObserver = null;
    }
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

  // Every change rebuilds the controls. The key says which new control stands for the one that had focus.
  const CONTROL_KEY_ATTR = 'data-ag-hf-key';
  let focusKeyToRestore = null;

  function setControlKey(el, key) {
    el.setAttribute(CONTROL_KEY_ATTR, key);
  }

  function rememberControlFocus() {
    const active = document.activeElement;
    if (controlsHostEl.contains(active)) {
      focusKeyToRestore = active.getAttribute(CONTROL_KEY_ATTR);
    } else if (active && active !== document.body && active !== activeDlg) {
      focusKeyToRestore = null; // the user is somewhere else, for example in the composer
    }
  }

  function restoreControlFocus() {
    if (!focusKeyToRestore) return;
    const target = Array.from(controlsHostEl.querySelectorAll(`[${CONTROL_KEY_ATTR}]`)).find(
      (el) => el.getAttribute(CONTROL_KEY_ATTR) === focusKeyToRestore
    );
    // A button that is disabled while its action runs gets focus back with the render that enables it.
    if (target?.disabled) return;
    focusKeyToRestore = null;
    target?.focus({ preventScroll: true });
  }

  function makeToggleSwitch(checked, onChange, key, name, descId = null) {
    const label = document.createElement('label');
    label.className = 'ag-hf-switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    nameControl(input, name, descId);
    input.checked = Boolean(checked);
    setControlKey(input, key);
    input.addEventListener('change', () => onChange(input.checked));
    const track = document.createElement('span');
    track.className = 'ag-hf-track';
    label.append(input, track);
    return label;
  }

  function ensureSettingsPaneShell() {
    const pane = document.getElementById(SETTINGS_PANE_ID);
    if (!pane) return;
    if (controlsHostEl && pane.contains(controlsHostEl) && previewController) {
      syncPreviewController();
      return;
    }

    destroyPreviewController();
    pane.textContent = '';

    const shell = document.createElement('div');
    shell.className = 'ag-hf-shell';
    pane.appendChild(shell);

    // 1. Page Header
    const head = document.createElement('div');
    head.className = 'ag-hf-page-head';
    const headLeft = document.createElement('div');
    const h1 = document.createElement('h2');
    h1.className = 'ag-hf-page-title';
    h1.textContent = '節慶點綴';
    const desc = document.createElement('p');
    desc.className = 'ag-hf-page-desc';
    desc.textContent = '永久存檔官方節日裝飾（突破 1 月 1 日限制），並可點選目標展開自訂配色、漸層、速度與樣式。';
    headLeft.append(h1, desc);

    const masterSwitch = makeToggleSwitch(
      config.enabled,
      (val) => {
        persistConfig({ enabled: val }, true, true);
      },
      'enabled',
      '啟用節慶點綴'
    );
    masterSwitch.setAttribute('data-ag-hf-master-switch', '1');
    head.append(headLeft, masterSwitch);
    shell.appendChild(head);

    // 2. Persistent Live Antigravity Composer Preview
    const stage = document.createElement('div');
    stage.className = 'ag-hf-preview-stage';
    if (previewSurfaceOverride !== 'auto') {
      stage.setAttribute('data-preview-surface', previewSurfaceOverride);
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'ag-hf-preview-toolbar';
    const tag = document.createElement('span');
    tag.className = 'ag-hf-preview-tag';
    tag.textContent = config.enabled ? '即時預覽 · 可直接輸入測試融霜與雪爆' : '即時預覽 · 目前已停用總開關';
    previewStatusTagEl = tag;

    const toolBtns = document.createElement('div');
    toolBtns.className = 'ag-hf-actions';

    const surfaceBtn = document.createElement('button');
    surfaceBtn.type = 'button';
    surfaceBtn.className = 'ag-hf-pill-btn ag-hf-pill-btn-sm';
    const syncSurfaceLabel = () => {
      surfaceBtn.textContent =
        previewSurfaceOverride === 'auto'
          ? '背景：跟隨介面'
          : previewSurfaceOverride === 'dark'
            ? '背景：深色'
            : '背景：淺色';
    };
    syncSurfaceLabel();
    surfaceBtn.addEventListener('click', () => {
      previewSurfaceOverride =
        previewSurfaceOverride === 'auto' ? 'dark' : previewSurfaceOverride === 'dark' ? 'light' : 'auto';
      if (previewSurfaceOverride === 'auto') {
        stage.removeAttribute('data-preview-surface');
      } else {
        stage.setAttribute('data-preview-surface', previewSurfaceOverride);
      }
      syncSurfaceLabel();
      previewController?.refreshTheme();
    });

    const partyBtn = document.createElement('button');
    partyBtn.type = 'button';
    partyBtn.className = 'ag-hf-pill-btn ag-hf-pill-btn-sm';
    partyBtn.textContent = '派對';
    partyBtn.addEventListener('click', () => {
      previewController?.triggerHatParty();
      for (const entry of attachedMap.values()) entry.controller.triggerHatParty();
    });

    const avalancheBtn = document.createElement('button');
    avalancheBtn.type = 'button';
    avalancheBtn.className = 'ag-hf-pill-btn ag-hf-pill-btn-sm';
    avalancheBtn.textContent = '雪崩';
    avalancheBtn.addEventListener('click', () => {
      previewController?.triggerBurst(28, true);
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(28, true);
    });

    toolBtns.append(surfaceBtn, partyBtn, avalancheBtn);
    toolbar.append(tag, toolBtns);
    stage.appendChild(toolbar);

    const outer = document.createElement('div');
    outer.className = 'ag-hf-preview-outer';
    const card = document.createElement('div');
    card.className = 'ag-hf-preview-card';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ag-hf-preview-input';
    nameControl(input, '預覽輸入框');
    input.placeholder = '向智能體提問，輸入文字試看角落體溫融霜，按 Enter 體驗雪爆…';

    const bar = document.createElement('div');
    bar.className = 'ag-hf-preview-bar';
    const barLeft = document.createElement('span');
    barLeft.textContent = '+   Seasonal Preview · Ctx 35%';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'ag-hf-preview-send';
    sendBtn.title = '送出測試雪爆';
    nameControl(sendBtn, sendBtn.title);
    sendBtn.textContent = '↑';

    const fireSend = () => {
      if (input.value.trim().length < 2) {
        previewController?.triggerBurst(22, false);
      } else {
        input.value = '';
        previewController?.setTextLength(0);
      }
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(22, false);
    };
    sendBtn.addEventListener('click', fireSend);
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return; // this Enter confirms an input method candidate
      if (e.key === 'Enter') {
        e.preventDefault();
        fireSend();
      }
    });

    bar.append(barLeft, sendBtn);
    card.append(input, bar);
    outer.appendChild(card);
    stage.appendChild(outer);
    shell.appendChild(stage);

    previewController = CORE.attachHolidayFrost({
      outerEl: outer,
      cardEl: card,
      inputEl: input,
      config: { ...config, followContextUsage: false, showDismissButton: false },
      ridgeTopGap: 0,
      onHideHat: () => persistConfig({ hatEnabled: false }),
      getSurfaceMode: () => (previewSurfaceOverride === 'auto' ? null : previewSurfaceOverride)
    });

    // 3. Controls Host
    controlsHostEl = document.createElement('div');
    controlsHostEl.className = 'ag-hf-controls-host';
    shell.appendChild(controlsHostEl);
  }

  /** Label and optional description of a row; the control refers to them through nameControl(). */
  function makeRowText(label, desc, key) {
    const left = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'ag-hf-label';
    l.textContent = label;
    left.appendChild(l);
    let descId = null;
    if (desc) {
      const d = document.createElement('div');
      d.className = 'ag-hf-desc';
      d.id = descId = `ag-hf-desc-${key}`;
      d.textContent = desc;
      left.appendChild(d);
    }
    return { left, descId };
  }

  function nameControl(control, label, descId = null) {
    control.setAttribute('aria-label', label);
    if (descId) control.setAttribute('aria-describedby', descId);
  }

  function addSwitchRow(listEl, label, desc, key, extraOnTrue = null) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const { left, descId } = makeRowText(label, desc, key);
    const toggle = makeToggleSwitch(
      config[key],
      (val) => {
        persistConfig({ [key]: val, ...(val && extraOnTrue ? extraOnTrue : {}) }, true, true);
      },
      key,
      label,
      descId
    );
    row.append(left, toggle);
    listEl.appendChild(row);
  }

  function addLiveRangeRow(listEl, label, desc, key, min, max, step, fmt, autoReplace = true) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const { left, descId } = makeRowText(label, desc, key);

    const ctl = document.createElement('div');
    ctl.className = 'ag-hf-range-ctl';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(config[key]);
    setControlKey(input, key);

    const valPill = document.createElement('span');
    valPill.className = 'ag-hf-val-pill';
    valPill.textContent = fmt(config[key]);
    nameControl(input, label, descId);
    input.setAttribute('aria-valuetext', valPill.textContent);

    input.addEventListener('input', () => {
      const val = Number(input.value);
      valPill.textContent = fmt(val);
      input.setAttribute('aria-valuetext', valPill.textContent);
      const patch = { [key]: val };
      if (autoReplace && config.nativeBehavior === 'yield') patch.nativeBehavior = 'replace';
      persistConfig(patch, true, false);
    });
    ctl.append(input, valPill);
    row.append(left, ctl);
    listEl.appendChild(row);
  }

  function addSelectRow(listEl, label, desc, key, options, onAfter = null) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const { left, descId } = makeRowText(label, desc, key);

    const sel = document.createElement('select');
    setControlKey(sel, key);
    nameControl(sel, label, descId);
    options.forEach(([val, txt]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      opt.selected = config[key] === val;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => {
      const extra = onAfter ? onAfter(sel.value) : {};
      persistConfig({ [key]: sel.value, ...extra }, true, true);
    });
    row.append(left, sel);
    listEl.appendChild(row);
  }

  /**
   * A colour change also turns the effect and the custom colours on. The controls cannot be rebuilt for it:
   * that would destroy the <input type="color"> whose native picker is open.
   */
  function syncControlsInPlace() {
    document.querySelectorAll(`#${SETTINGS_PANE_ID} .ag-hf-switch input`).forEach((input) => {
      input.checked = Boolean(config[input.getAttribute(CONTROL_KEY_ATTR)]);
    });
    paintActiveCard?.();
  }

  function addColorRow(listEl, label, desc, key) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const left = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'ag-hf-label';
    l.textContent = label;
    const d = document.createElement('div');
    d.className = 'ag-hf-desc ag-hf-mono';
    d.id = `ag-hf-desc-${key}`;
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
    setControlKey(picker, `${key}:picker`);
    nameControl(picker, label, d.id);

    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 'ag-hf-hex-input';
    hexInput.value = config[key];
    hexInput.maxLength = 7;
    setControlKey(hexInput, `${key}:hex`);
    nameControl(hexInput, `${label} HEX`, d.id);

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
      syncControlsInPlace();
    };

    picker.addEventListener('input', () => applyColor(picker.value));
    hexInput.addEventListener('change', () => applyColor(hexInput.value));

    ctl.append(picker, hexInput);
    row.append(left, ctl);
    listEl.appendChild(row);
  }

  function buildInlineLevel2Drawer(themeObj) {
    const drawer = document.createElement('div');
    drawer.className = 'ag-hf-drawer';

    const top = document.createElement('div');
    top.className = 'ag-hf-drawer-top';

    const seg = document.createElement('div');
    seg.className = 'ag-hf-seg';
    seg.setAttribute('role', 'group');
    nameControl(seg, '自訂項目');
    [
      ['color', 'RGB / 漸層'],
      ['style', '樣式 / 速度'],
      ['interact', '互動 / 共存']
    ].forEach(([tabId, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('data-active', String(activeDrawerTab === tabId));
      b.setAttribute('aria-pressed', String(activeDrawerTab === tabId));
      setControlKey(b, `tab:${tabId}`);
      b.addEventListener('click', () => {
        activeDrawerTab = tabId;
        renderControlsSection();
      });
      seg.appendChild(b);
    });

    const rightBox = document.createElement('div');
    rightBox.className = 'ag-hf-actions';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'ag-hf-drawer-title';
    titleSpan.textContent = themeObj.labelZh;

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ag-hf-pill-btn ag-hf-pill-btn-sm';
    setControlKey(resetBtn, 'reset');
    resetBtn.textContent = themeObj.source === 'official' ? '還原官方 1:1' : '還原預設';
    resetBtn.addEventListener('click', () => {
      const isOfficial = themeObj.source === 'official';
      persistConfig({
        ...CORE.DEFAULT_CONFIG,
        theme: themeObj.id,
        cornerStyle: themeObj.cornerStyle || 'frost-ferns',
        particleShape: 'auto',
        nativeBehavior: isOfficial ? 'yield' : 'replace'
      });
    });

    rightBox.append(titleSpan, resetBtn);
    top.append(seg, rightBox);
    drawer.appendChild(top);

    const list = document.createElement('div');
    list.className = 'ag-hf-list';
    drawer.appendChild(list);

    if (activeDrawerTab === 'color') {
      addSwitchRow(
        list,
        '啟用自訂 RGB / 漸層覆寫',
        '開啟後覆蓋預設配色，立即呈現自選單色或多色漸層效果。',
        'customColorEnabled',
        { nativeBehavior: 'replace', enabled: true }
      );

      const modeRow = document.createElement('div');
      modeRow.className = 'ag-hf-row';
      const ml = document.createElement('div');
      const mt = document.createElement('div');
      mt.className = 'ag-hf-label';
      mt.textContent = '色彩模式';
      const md = document.createElement('div');
      md.className = 'ag-hf-desc';
      md.textContent = '單色 RGB 三通道，或多色漸層（線性／放射／彩虹流光）。';
      ml.append(mt, md);

      const modeSeg = document.createElement('div');
      modeSeg.className = 'ag-hf-seg';
      modeSeg.setAttribute('role', 'group');
      nameControl(modeSeg, '色彩模式');
      [
        ['solid', '單色 RGB'],
        ['gradient', '漸層 Gradient']
      ].forEach(([val, txt]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        b.setAttribute('data-active', String(config.colorMode === val));
        b.setAttribute('aria-pressed', String(config.colorMode === val));
        setControlKey(b, `mode:${val}`);
        b.addEventListener('click', () => {
          persistConfig({
            customColorEnabled: true,
            colorMode: val,
            nativeBehavior: 'replace',
            enabled: true
          });
        });
        modeSeg.appendChild(b);
      });
      modeRow.append(ml, modeSeg);
      list.appendChild(modeRow);

      addColorRow(list, '主色（Primary）', '角落霧氣／漸層起點', 'primaryColor');
      addColorRow(list, '輔色（Secondary）', '霜蕨與微粒／漸層中段', 'secondaryColor');
      addColorRow(list, '點綴色（Accent）', '粒子與積雪高光／漸層終點', 'accentColor');

      if (config.colorMode === 'gradient') {
        addSelectRow(
          list,
          '漸層類型',
          '線性角度、放射極光或全色域流光彩虹循環。',
          'gradientType',
          [
            ['linear', '線性漸層'],
            ['radial', '放射漸層'],
            ['rainbow', '流光彩虹']
          ],
          () => ({ customColorEnabled: true, colorMode: 'gradient', nativeBehavior: 'replace' })
        );
        addLiveRangeRow(list, '漸層角度', null, 'gradientAngle', 0, 360, 5, (v) => `${Math.round(v)}°`);
        addLiveRangeRow(
          list,
          '漸層流動速度',
          '0.0x 為靜止漸層；調高則隨時間柔和流光變色。',
          'gradientShiftSpeed',
          0,
          2.0,
          0.05,
          (v) => (v === 0 ? '靜止' : `${v.toFixed(2)}x`)
        );
      }
    } else if (activeDrawerTab === 'style') {
      addSelectRow(list, '角落樣式', null, 'cornerStyle', CORNER_STYLE_OPTIONS, (v) =>
        v !== 'frost-ferns' ? { nativeBehavior: 'replace' } : {}
      );
      addSelectRow(list, '角落佈局', null, 'cornerLayout', CORNER_LAYOUT_OPTIONS, (v) =>
        v !== 'diagonal' ? { nativeBehavior: 'replace' } : {}
      );
      addSelectRow(list, '飄落粒子樣式', null, 'particleShape', PARTICLE_SHAPE_OPTIONS, (v) =>
        v !== 'auto' ? { nativeBehavior: 'replace' } : {}
      );
      addSelectRow(list, '頂部堆積樣式', null, 'ridgeStyle', RIDGE_STYLE_OPTIONS, (v) =>
        v !== 'snow-ridge' ? { nativeBehavior: 'replace' } : {}
      );
      addSelectRow(list, '聖誕帽位置', '戴在輸入框左上角（原版）或右上角鏡像。', 'hatPosition', HAT_POSITION_OPTIONS, (v) => ({
        hatEnabled: true,
        enabled: true,
        ...(v !== 'left' ? { nativeBehavior: 'replace' } : {})
      }));
      addSelectRow(
        list,
        '聖誕帽配色',
        '保留經典深紅毛呢，或跟隨主題與自訂漸層動態染色。',
        'hatColorMode',
        HAT_COLOR_OPTIONS,
        (v) => ({
          hatEnabled: true,
          enabled: true,
          ...(v !== 'classic' ? { nativeBehavior: 'replace' } : {})
        })
      );
      addLiveRangeRow(list, '聖誕帽大小', null, 'hatScale', 0.6, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`, false);
      addLiveRangeRow(list, '飄落速度', null, 'fallSpeed', 0.2, 2.5, 0.1, (v) => `${v.toFixed(1)}x`);
      addLiveRangeRow(list, '風力搖擺', null, 'windSway', 0, 2.5, 0.1, (v) => `${v.toFixed(1)}x`);
      addLiveRangeRow(list, '粒子大小', null, 'particleScale', 0.5, 2.0, 0.1, (v) => `${v.toFixed(1)}x`);
      addLiveRangeRow(list, '角落濃郁度', null, 'frostIntensity', 0.2, 1.8, 0.05, (v) => `${Math.round(v * 100)}%`);
      addLiveRangeRow(list, '粒子密度', null, 'snowDensity', 0.2, 2.0, 0.1, (v) => `${Math.round(v * 100)}%`);
      addLiveRangeRow(list, '基準堆積厚度', null, 'snowpackLevel', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);
    } else {
      addSwitchRow(list, '角落特效層', null, 'frostEnabled');
      addSwitchRow(list, '頂部飄落與堆積層', null, 'snowEnabled');
      addSwitchRow(list, '聖誕帽彩蛋層', '在輸入框角上戴上立體毛絨聖誕帽，懸停搖擺、點擊彈跳。', 'hatEnabled');
      addSwitchRow(
        list,
        '點擊聖誕帽展開彩蛋卡',
        '保留原版點擊帽子滑出驚喜卡片（關閉後點擊僅原地彈跳放煙火）。',
        'hatCardEnabled'
      );
      addSwitchRow(list, '點擊聖誕帽派對煙火', '點擊帽子噴出 🎁🎄🎉❄️✨ 派對特效（可重複遊玩不消失）。', 'hatPartyBurst');
      addSwitchRow(
        list,
        '跟隨對話上下文 (Ctx %)',
        detectedContextPct() !== null ? `目前偵測 Ctx ${detectedContextPct()}%` : '未偵測到時使用基準厚度',
        'followContextUsage'
      );
      addSelectRow(
        list,
        '官方原生共存策略',
        '官方開啟時「自動退讓」並校正 Codex 5px 對齊；1/1 後無縫接手。',
        'nativeBehavior',
        [
          ['yield', '自動退讓（1/1 後接手）'],
          ['replace', '一律由插件接管'],
          ['coexist', '並存顯示']
        ]
      );
      addSwitchRow(list, '打字體溫融霜', null, 'typingMelt');
      addLiveRangeRow(list, '融霜達滿字數', null, 'meltCharCount', 6, 80, 2, (v) => `${Math.round(v)} 字`, false);
      addSwitchRow(list, '打字揚雪', null, 'typingPuffs');
      addSwitchRow(list, '送出雪爆', null, 'submitBurst');
      addSwitchRow(list, '懸停顯示快速關閉鈕', null, 'showDismissButton');
      addSelectRow(list, '作用輸入框範圍', null, 'targetScope', [
        ['all', '全部聊天輸入框'],
        ['primary', '僅主對話輸入框']
      ]);
    }

    return drawer;
  }

  let paintActiveCard = null; // re-applies the config's colours to the card of the active theme

  function makeTargetCard(themeObj) {
    const isActive = config.theme === themeObj.id;
    const isExpanded = expandedTargetId === themeObj.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ag-hf-target-card';
    setControlKey(btn, `theme:${themeObj.id}`);
    btn.setAttribute('data-active', String(isActive));
    btn.setAttribute('aria-pressed', String(isActive));
    btn.setAttribute('aria-expanded', String(isExpanded));

    const left = document.createElement('div');
    left.className = 'ag-hf-target-left';

    const ring = document.createElement('span');
    ring.className = 'ag-hf-swatch-ring';
    const textBox = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'ag-hf-target-title';
    const paint = () => {
      const customized = isActive && config.customColorEnabled;
      const colors = customized
        ? [config.primaryColor, config.secondaryColor, config.accentColor]
        : themeObj.previewColors || ['#C4E0FF', '#E6F2FF', '#FFFFFF'];
      ring.style.background = `linear-gradient(135deg, ${colors[0]}, ${colors[1] || colors[0]}, ${colors[2] || colors[1] || colors[0]})`;
      if (customized && !title.querySelector('.ag-hf-count-pill')) {
        const pill = document.createElement('span');
        pill.className = 'ag-hf-count-pill';
        pill.textContent = config.colorMode === 'gradient' ? '漸層已自訂' : 'RGB 已自訂';
        title.appendChild(pill);
      }
    };
    title.textContent = themeObj.labelZh;
    paint();
    if (isActive) paintActiveCard = paint;
    const sub = document.createElement('div');
    sub.className = 'ag-hf-target-desc';
    sub.textContent =
      themeObj.source === 'official'
        ? `${themeObj.archiveTag || 'Official Archive'} · 點擊展開`
        : `${themeObj.label} · 點擊套用並展開`;
    textBox.append(title, sub);
    left.append(ring, textBox);

    const right = document.createElement('div');
    right.className = 'ag-hf-target-right';
    const chev = document.createElement('span');
    chev.className = 'ag-hf-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.setAttribute('data-open', String(isExpanded));
    chev.textContent = '›';
    right.appendChild(chev);

    btn.append(left, right);
    btn.addEventListener('click', () => {
      if (isActive && isExpanded) {
        expandedTargetId = null;
        renderControlsSection();
        return;
      }
      expandedTargetId = themeObj.id;
      if (themeObj.source === 'custom') customSectionOpen = true;
      if (!isActive) {
        const isOfficial = themeObj.source === 'official';
        persistConfig({
          theme: themeObj.id,
          customColorEnabled: false,
          cornerStyle: themeObj.cornerStyle || 'frost-ferns',
          particleShape: 'auto',
          ridgeStyle: 'snow-ridge',
          ...(themeObj.id === 'santa-hat' ? { hatEnabled: true, hatPartyBurst: true } : {}),
          enabled: true,
          nativeBehavior: isOfficial ? 'yield' : 'replace'
        });
      } else {
        renderControlsSection();
      }
    });

    return btn;
  }

  function makeFutureOfficialSlot() {
    const slot = document.createElement('div');
    slot.className = 'ag-hf-archive-slot';
    const iconBox = document.createElement('span');
    iconBox.className = 'ag-hf-slot-icon';
    iconBox.appendChild(
      createSvgElement('0 0 16 16', 14, 14, ['M8 3.2v9.6', 'M3.2 8h9.6'])
    );
    const textBox = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'ag-hf-label';
    title.style.opacity = '0.72';
    title.textContent = '預留官方節日槽位';
    const sub = document.createElement('div');
    sub.className = 'ag-hf-target-desc';
    sub.textContent = '新的官方節日裝飾將隨外掛更新收錄於此';
    textBox.append(title, sub);
    slot.append(iconBox, textBox);
    return slot;
  }

  async function runCheckUpdate() {
    updateState = { ...updateState, checking: true, message: '正在檢查更新…' };
    renderControlsSection();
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
    if (settingsTabOpen) renderControlsSection();
  }

  async function runApplyUpdate() {
    updateState = { ...updateState, applying: true, message: '正在拉取更新並熱重載…' };
    renderControlsSection();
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
    if (settingsTabOpen) renderControlsSection();
  }

  async function runHotReload() {
    updateState = { ...updateState, reloading: true, message: '熱重載中…' };
    renderControlsSection();
    const res = await invokeHostAction('hotReload');
    updateState = {
      ...updateState,
      reloading: false,
      message: res.message || (res.ok ? '熱重載完成' : '熱重載失敗')
    };
    if (res.meta) buildMeta = { ...buildMeta, ...res.meta };
    if (settingsTabOpen) renderControlsSection();
  }

  function formatMetaTime(iso) {
    const date = iso ? new Date(iso) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('zh-TW', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  }

  /** When the running code was hot-reloaded or, if it never was, loaded. */
  function describeLoadedBuild() {
    const { hotReloadCount, hotReloadedAt, injectedAt } = buildMeta;
    if (!(hotReloadCount > 0)) {
      const loaded = formatMetaTime(injectedAt);
      return loaded ? `於 ${loaded} 載入 · ` : '';
    }
    // Daemons that do not send injectedAt also set hotReloadedAt at start-up and on every info request,
    // so theirs is not the time of a reload.
    const reloaded = injectedAt ? formatMetaTime(hotReloadedAt) : '';
    return `已熱重載 ${hotReloadCount} 次${reloaded ? `（最近 ${reloaded}）` : ''} · `;
  }

  function renderControlsSection() {
    ensureSettingsPaneShell();
    if (!controlsHostEl) return;
    rememberControlFocus();
    paintActiveCard = null;
    controlsHostEl.textContent = '';

    const masterInput = document.querySelector(`#${SETTINGS_PANE_ID} [data-ag-hf-master-switch="1"] input`);
    if (masterInput) masterInput.checked = Boolean(config.enabled);

    const allThemes = Object.values(CORE.THEMES);
    const officialThemes = allThemes.filter((t) => t.source === 'official');
    const customThemes = allThemes.filter((t) => t.source !== 'official');

    // Section 1: Official Seasonal Archive (2-column grid with future-ready reserved slot)
    const offSec = document.createElement('section');
    offSec.className = 'ag-hf-section';
    const offHead = document.createElement('div');
    const offTitle = document.createElement('h3');
    offTitle.className = 'ag-hf-sec-title';
    offTitle.textContent = '官方裝飾存檔';
    const offSub = document.createElement('p');
    offSub.className = 'ag-hf-sec-sub';
    offSub.textContent = '保留官方推出過的季節裝飾（已預留未來更多官方節日格位）。點選卡片展開自訂二級菜單。';
    offHead.append(offTitle, offSub);
    offSec.appendChild(offHead);

    const offGrid = document.createElement('div');
    offGrid.className = 'ag-hf-card-grid';
    officialThemes.forEach((t) => offGrid.appendChild(makeTargetCard(t)));
    const futureSlot = makeFutureOfficialSlot();
    if (officialThemes.length % 2 === 0) {
      futureSlot.classList.add('ag-hf-slot-full');
    }
    offGrid.appendChild(futureSlot);
    offSec.appendChild(offGrid);

    const expandedOfficial = officialThemes.find((t) => t.id === expandedTargetId);
    if (expandedOfficial) {
      offSec.appendChild(buildInlineLevel2Drawer(expandedOfficial));
    }
    controlsHostEl.appendChild(offSec);

    // Section 2: Collapsible Custom Themes Group
    const custSec = document.createElement('section');
    custSec.className = 'ag-hf-section';
    const custHead = document.createElement('div');
    custHead.className = 'ag-hf-sec-head';

    const discBtn = document.createElement('button');
    discBtn.type = 'button';
    discBtn.className = 'ag-hf-disclosure';
    setControlKey(discBtn, 'custom-section');
    discBtn.setAttribute('aria-expanded', String(customSectionOpen));
    const activeCustom = customThemes.find((t) => t.id === config.theme);
    const discLabel = document.createElement('span');
    discLabel.textContent = activeCustom ? `自創主題 · ${activeCustom.labelZh}` : '自創主題';
    const countPill = document.createElement('span');
    countPill.className = 'ag-hf-count-pill';
    countPill.textContent = `${customThemes.length}`;
    const discChev = document.createElement('span');
    discChev.className = 'ag-hf-chev';
    discChev.setAttribute('aria-hidden', 'true');
    discChev.setAttribute('data-open', String(customSectionOpen));
    discChev.textContent = '›';
    discBtn.append(discLabel, countPill, discChev);
    discBtn.addEventListener('click', () => {
      customSectionOpen = !customSectionOpen;
      renderControlsSection();
    });
    custHead.appendChild(discBtn);
    custSec.appendChild(custHead);

    if (customSectionOpen) {
      const custGrid = document.createElement('div');
      custGrid.className = 'ag-hf-card-grid';
      customThemes.forEach((t) => custGrid.appendChild(makeTargetCard(t)));
      custSec.appendChild(custGrid);

      const expandedCustom = customThemes.find((t) => t.id === expandedTargetId);
      if (expandedCustom) {
        custSec.appendChild(buildInlineLevel2Drawer(expandedCustom));
      }
    }
    controlsHostEl.appendChild(custSec);

    // Section 3: Hardened Preset Export/Import + Maintenance & Live Updates
    const maintSec = document.createElement('section');
    maintSec.className = 'ag-hf-section';
    const maintTitle = document.createElement('h3');
    maintTitle.className = 'ag-hf-sec-title';
    maintTitle.textContent = '設定檔與更新';
    maintSec.appendChild(maintTitle);

    const maintList = document.createElement('div');
    maintList.className = 'ag-hf-list';
    maintList.style.borderTop = '1px solid var(--hf-line)';

    // Row 1: Safe Export / Import JSON
    const ioRow = document.createElement('div');
    ioRow.className = 'ag-hf-row';
    const ioLeft = document.createElement('div');
    const ioLabel = document.createElement('div');
    ioLabel.className = 'ag-hf-label';
    ioLabel.textContent = '導出與導入自訂設定檔';
    const ioDesc = document.createElement('div');
    ioDesc.className = 'ag-hf-desc';
    if (presetNotice.tone !== 'idle') {
      ioDesc.setAttribute('data-tone', presetNotice.tone);
      ioDesc.textContent = presetNotice.text;
    } else {
      ioDesc.textContent = '純資料 JSON 嚴格白名單校驗（上限 16 KB，封鎖原型污染、腳本與 CSS 注入）。';
    }
    ioLeft.append(ioLabel, ioDesc);

    const ioActions = document.createElement('div');
    ioActions.className = 'ag-hf-actions';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (f) handleImportFileSelected(f);
    });

    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'ag-hf-pill-btn';
    setControlKey(expBtn, 'export');
    expBtn.textContent = '導出 JSON';
    expBtn.addEventListener('click', handleExportPreset);

    const impBtn = document.createElement('button');
    impBtn.type = 'button';
    impBtn.className = 'ag-hf-pill-btn';
    setControlKey(impBtn, 'import');
    impBtn.textContent = '導入 JSON';
    impBtn.addEventListener('click', () => fileInput.click());

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ag-hf-pill-btn';
    setControlKey(copyBtn, 'copy');
    copyBtn.textContent = '複製';
    copyBtn.addEventListener('click', () => void handleCopyPreset());

    ioActions.append(fileInput, expBtn, impBtn, copyBtn);
    ioRow.append(ioLeft, ioActions);
    maintList.appendChild(ioRow);

    // Row 2: Hot Reload & GitHub Update
    const updRow = document.createElement('div');
    updRow.className = 'ag-hf-row';
    const updLeft = document.createElement('div');
    const ul = document.createElement('div');
    ul.className = 'ag-hf-label';
    ul.textContent = `版本 v${buildMeta.version || CORE.version}${buildMeta.commit ? ` (${buildMeta.commit})` : ''}`;
    const ud = document.createElement('div');
    ud.className = 'ag-hf-desc';
    ud.textContent = updateState.message || `${describeLoadedBuild()}修改程式碼時背景守護程式會自動熱重載。`;
    updLeft.append(ul, ud);

    const updActions = document.createElement('div');
    updActions.className = 'ag-hf-actions';

    const hotBtn = document.createElement('button');
    hotBtn.type = 'button';
    hotBtn.className = 'ag-hf-pill-btn';
    setControlKey(hotBtn, 'hot-reload');
    hotBtn.disabled = updateState.reloading || updateState.applying;
    hotBtn.textContent = updateState.reloading ? '重載中…' : '熱重載';
    hotBtn.addEventListener('click', () => void runHotReload());

    const chkBtn = document.createElement('button');
    chkBtn.type = 'button';
    chkBtn.className = 'ag-hf-pill-btn';
    setControlKey(chkBtn, 'check-update');
    chkBtn.disabled = updateState.checking || updateState.applying;
    chkBtn.textContent = updateState.checking ? '檢查中…' : '檢查更新';
    chkBtn.addEventListener('click', () => void runCheckUpdate());

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = `ag-hf-pill-btn${updateState.canAutoUpdate ? ' ag-hf-pill-btn-primary' : ''}`;
    setControlKey(applyBtn, 'apply-update');
    applyBtn.disabled = !updateState.canAutoUpdate || updateState.applying || updateState.checking;
    applyBtn.textContent = updateState.applying
      ? '更新中…'
      : updateState.behindCount > 0
        ? `更新 (+${updateState.behindCount})`
        : '更新';
    applyBtn.addEventListener('click', () => void runApplyUpdate());

    updActions.append(hotBtn, chkBtn, applyBtn);
    updRow.append(updLeft, updActions);
    maintList.appendChild(updRow);

    maintSec.appendChild(maintList);
    controlsHostEl.appendChild(maintSec);
    restoreControlFocus();
  }

  const SETTINGS_SIDEBAR_SELECTOR = '[data-testid="settings-sidebar"]';
  const SETTINGS_SCROLLER_SELECTOR = '[data-testid="settings-main-scroller"]';
  const SETTINGS_DIALOG_SELECTOR = '[role="dialog"], .settings-modal-container';

  /**
   * The element whose children are the native settings page; the panel is mounted beside them.
   *
   * Wide windows render split root > [sidebar pane, optional sash, content pane]. Below 640 CSS px the
   * sidebar sits in a drawer outside the split root and is only mounted while that drawer is open, so the
   * position relative to the sidebar says nothing; the content is found through its own hooks first.
   */
  function resolveContentPane(dlg, sidebar) {
    const scroller = dlg.querySelector(SETTINGS_SCROLLER_SELECTOR);
    const splitRoot = scroller
      ? scroller.closest('[data-split-root="true"]')
      : dlg.querySelector('[data-split-root="true"]');
    let pane = null;
    if (splitRoot && dlg.contains(splitRoot)) {
      const panes = Array.from(splitRoot.children);
      pane = scroller ? panes.find((el) => el.contains(scroller)) : panes[panes.length - 1];
    } else if (sidebar) {
      // No split root: climb from the sidebar to the first level that also holds the content.
      for (let node = sidebar; !pane && node && node !== dlg; node = node.parentElement) {
        const siblings = Array.from(node.parentElement?.children || []);
        pane = scroller
          ? siblings.find((el) => el !== node && el.contains(scroller))
          : siblings
              .slice(siblings.indexOf(node) + 1)
              .filter((el) => el.tagName === 'DIV')
              .pop();
      }
    } else {
      pane = dlg.querySelector('[data-ag-hf-right-pane]');
    }
    return pane && pane.tagName === 'DIV' && !(sidebar && pane.contains(sidebar)) ? pane : null;
  }

  const NAV_ITEM_TEST_ID = 'settings-nav-item-';

  /** Does this sidebar event make the app show another page? Search results are <li role="option">. */
  function isSidebarNavigation(ev, sidebar) {
    const searchInput = sidebar.querySelector('input[data-settings-search]');
    if (ev.type === 'keydown') {
      return (
        ev.key === 'Enter' &&
        !ev.isComposing &&
        ev.target === searchInput &&
        Boolean(sidebar.querySelector('[role="option"]'))
      );
    }
    const item = ev.target.closest('button, a, [role="option"]');
    if (!item) return false;
    const testId = item.getAttribute('data-testid') || '';
    if (testId && !testId.startsWith(NAV_ITEM_TEST_ID)) return false; // e.g. "upload debug bundle"
    // "Show more" / "Show less" sits directly in the group; native and plugin entries are wrapped.
    const isBare = !testId && !item.id && item.tagName === 'BUTTON';
    if (isBare && [...item.parentElement.children].some((n) => n !== item && n.querySelector(`[data-testid^="${NAV_ITEM_TEST_ID}"]`))) {
      return false;
    }
    // The button next to the search input only clears the query.
    return item.id !== SETTINGS_NAV_BTN_ID && !searchInput?.parentElement.contains(item);
  }

  function bindSettingsDialog(dlg) {
    if (activeDlg === dlg) return;
    // Another dialog than the one the panel was opened in: settings were closed and opened again.
    if (activeDlg) cleanupSettingsUi();
    activeDlg = dlg;
    // Bound to the dialog rather than to the sidebar, which is re-mounted each time the drawer opens.
    boundSidebarClick = (ev) => {
      const sidebar = settingsTabOpen && ev.target?.closest?.(SETTINGS_SIDEBAR_SELECTOR);
      if (sidebar && isSidebarNavigation(ev, sidebar)) setSettingsTabOpen(false);
    };
    dlg.addEventListener('click', boundSidebarClick, true);
    dlg.addEventListener('keydown', boundSidebarClick, true);
    if (typeof MutationObserver === 'function') {
      dlgAttrObserver = new MutationObserver(() => {
        if (
          settingsTabOpen &&
          (dlg.hasAttribute('data-ag-codex-settings-open') || dlg.hasAttribute('data-ag-usage-analytics-open'))
        ) {
          setSettingsTabOpen(false);
        }
      });
      dlgAttrObserver.observe(dlg, {
        attributes: true,
        attributeFilter: ['data-ag-codex-settings-open', 'data-ag-usage-analytics-open']
      });
    }
  }

  /** The first group of native nav items, or null while a search query replaces the navigation by results. */
  function findFirstNavGroup(sidebar) {
    // "Provide Feedback" stays below the results; without this check it would be taken for a group.
    if (sidebar.querySelector('input[data-settings-search]')?.value.trim()) return null;
    return (
      Array.from(sidebar.firstElementChild?.children || []).find((el) =>
        Array.from(el.querySelectorAll('[data-testid^="settings-nav-item-"]')).some(
          (item) => item.id !== SETTINGS_NAV_BTN_ID
        )
      ) || null
    );
  }

  function mountNavItem(sidebar) {
    let navWrap = document.getElementById(SETTINGS_NAV_WRAP_ID);
    const firstNavGroup = findFirstNavGroup(sidebar);
    if (!firstNavGroup) {
      navWrap?.remove();
      return;
    }
    if (!navWrap) {
      navWrap = document.createElement('div');
      navWrap.id = SETTINGS_NAV_WRAP_ID;
      navWrap.className = 'relative group/nav-item';
      const btn = document.createElement('button');
      btn.id = SETTINGS_NAV_BTN_ID;
      btn.type = 'button';
      btn.setAttribute('data-testid', SETTINGS_NAV_TESTID);

      const navLeft = document.createElement('span');
      navLeft.className = 'ag-hf-nav-left';
      const icon = createSvgElement('0 0 16 16', 13, 13, [
        'M8 1.5v13',
        'M2.4 4.75l11.2 6.5',
        'M13.6 4.75l-11.2 6.5',
        'M6.3 2.8L8 4.4l1.7-1.6',
        'M6.3 13.2L8 11.6l1.7 1.6'
      ]);
      icon.style.opacity = '0.85';
      icon.style.flexShrink = '0';

      const navLabel = document.createElement('span');
      navLabel.className = 'ag-hf-nav-label';
      navLabel.textContent = isChineseUi() ? '節慶點綴' : 'Seasonal Touches';
      navLeft.append(icon, navLabel);

      const navVer = document.createElement('span');
      navVer.className = 'ag-hf-nav-ver';
      navVer.textContent = `v${CORE.version}`;

      btn.append(navLeft, navVer);
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        setSettingsTabOpen(true);
      });
      navWrap.appendChild(btn);
    }

    if (navWrap.parentElement !== firstNavGroup) {
      firstNavGroup.appendChild(navWrap);
      syncNavEntryState();
    }
  }

  function syncSettingsNavItem() {
    if (disposed || !config.injectSettingsPanel) {
      cleanupSettingsUi();
      return;
    }

    const sidebar = document.querySelector(SETTINGS_SIDEBAR_SELECTOR);
    let dlg = null;
    if (sidebar) {
      dlg = sidebar.closest(SETTINGS_DIALOG_SELECTOR) || sidebar.parentElement;
    } else if (settingsTabOpen) {
      // Narrow window with the drawer closed: the open panel outlives the sidebar it was opened from.
      dlg = activeDlg?.isConnected
        ? activeDlg
        : document.querySelector(SETTINGS_SCROLLER_SELECTOR)?.closest(SETTINGS_DIALOG_SELECTOR);
    }
    if (!dlg) {
      if (settingsTabOpen || activeDlg) cleanupSettingsUi();
      return;
    }

    const rightPane = resolveContentPane(dlg, sidebar);
    if (!rightPane) return;
    bindSettingsDialog(dlg);
    document.querySelectorAll('[data-ag-hf-right-pane]').forEach((el) => {
      if (el !== rightPane) el.removeAttribute('data-ag-hf-right-pane');
    });
    rightPane.setAttribute('data-ag-hf-right-pane', '1');
    if (sidebar) mountNavItem(sidebar);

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
      if (!pane.firstChild) {
        ensureSettingsPaneShell();
        renderControlsSection();
      }
    }
  }

  function hasElementMutation(mutations) {
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      const added = m.addedNodes;
      for (let j = 0; j < added.length; j++) {
        if (added[j].nodeType === 1) return true;
      }
      const removed = m.removedNodes;
      for (let j = 0; j < removed.length; j++) {
        if (removed[j].nodeType === 1) return true;
      }
    }
    return false;
  }

  function scheduleDomSync(mutations) {
    if (disposed || scanTimer !== null) return;
    if (Array.isArray(mutations) && !hasElementMutation(mutations)) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      if (disposed) return;
      syncComposers(false);
      syncSettingsNavItem();
    }, 350);
  }

  function refreshThemeNow() {
    if (disposed) return;
    ridgeGapCache = new WeakMap();
    for (const entry of attachedMap.values()) {
      entry.controller.refreshTheme();
    }
    previewController?.refreshTheme();
  }

  function scheduleThemeRefresh() {
    if (disposed) return;
    if (themeTimer === null) {
      themeTimer = window.setTimeout(() => {
        themeTimer = null;
        refreshThemeNow();
      }, 120);
    }
    // The host fades the composer frame over 200 ms, so its size is only final after that.
    if (themeSettleTimer !== null) window.clearTimeout(themeSettleTimer);
    themeSettleTimer = window.setTimeout(() => {
      themeSettleTimer = null;
      refreshThemeNow();
    }, 400);
  }

  function startDomWatch() {
    if (disposed) return;
    ensureStyleTag();
    syncComposers(true);
    syncSettingsNavItem();

    if (domObserver || typeof MutationObserver !== 'function' || !document.body) return;

    // 1. Structural childList observer (attributes OFF -> zero overhead during AI text/class streaming)
    domObserver = new MutationObserver(scheduleDomSync);
    domObserver.observe(document.body, {
      childList: true,
      subtree: true
    });

    // 2. Top-level theme/preset attribute observer (subtree OFF -> only 2 root elements)
    attrObserver = new MutationObserver(scheduleThemeRefresh);
    if (document.documentElement) {
      attrObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-theme', 'data-ag-preset', 'data-ag-theme-mode']
      });
    }
    attrObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'data-agy-theme', 'data-ag-preset']
    });
  }

  if (document.body || document.readyState !== 'loading') {
    startDomWatch();
  } else {
    // Injected at document start (Page.addScriptToEvaluateOnNewDocument after a window reload, or an
    // evaluate that lands while the page is still loading): there is no <html>, <head> or <body> yet.
    // Booting now would throw or leave the runtime without observers, so wait for the parser.
    domReadyListener = () => {
      document.removeEventListener('DOMContentLoaded', domReadyListener);
      domReadyListener = null;
      startDomWatch();
    };
    document.addEventListener('DOMContentLoaded', domReadyListener);
  }

  contextTimer = window.setInterval(() => {
    if (
      disposed ||
      document.hidden ||
      (typeof document.hasFocus === 'function' && !document.hasFocus()) ||
      !config.enabled ||
      !config.snowEnabled ||
      !config.followContextUsage
    ) {
      return;
    }
    for (const [outerEl, entry] of attachedMap.entries()) {
      // No indicator (for example a brand-new conversation) means the configured base level, the same
      // fallback the engine uses when it is attached; keeping the last detected value would be stale.
      const frac = detectComposerContextFraction(outerEl);
      entry.controller.setSnowpack(frac !== null ? frac : config.snowpackLevel, { snap: false });
    }
  }, 4000);

  globalScope[RUNTIME_KEY] = {
    version: CORE.version,
    updateConfig(nextConfig) {
      persistConfig(nextConfig, false);
    },
    getConfig() {
      return { ...config };
    },
    getUiState() {
      return {
        settingsTabOpen,
        expandedTargetId,
        activeDrawerTab,
        customSectionOpen,
        previewSurfaceOverride,
        unsavedPatch
      };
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
      previewController?.triggerBurst(count, false);
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(count, false);
    },
    triggerHatParty() {
      previewController?.triggerHatParty();
      for (const entry of attachedMap.values()) entry.controller.triggerHatParty();
    },
    getStats() {
      return {
        attachedCount: attachedMap.size,
        theme: config.theme,
        enabled: config.enabled,
        hatEnabled: config.hatEnabled,
        hatCardEnabled: config.hatCardEnabled,
        hatPosition: config.hatPosition,
        hatColorMode: config.hatColorMode,
        nativeBehavior: config.nativeBehavior,
        customColorEnabled: config.customColorEnabled,
        colorMode: config.colorMode,
        cornerStyle: config.cornerStyle,
        particleShape: config.particleShape,
        fallSpeed: config.fallSpeed,
        detectedCtxPct: detectedContextPct(),
        hotReloadCount: buildMeta.hotReloadCount || 0,
        commit: buildMeta.commit || null,
        expandedTargetId,
        customSectionOpen,
        settingsMounted: Boolean(document.getElementById(SETTINGS_NAV_BTN_ID))
      };
    },
    destroy() {
      if (disposed) return;
      flushPendingSave();
      window.removeEventListener('pagehide', flushPendingSave);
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
      if (themeTimer !== null) {
        window.clearTimeout(themeTimer);
        themeTimer = null;
      }
      if (themeSettleTimer !== null) {
        window.clearTimeout(themeSettleTimer);
        themeSettleTimer = null;
      }
      if (contextTimer !== null) {
        window.clearInterval(contextTimer);
        contextTimer = null;
      }
      if (domReadyListener) {
        document.removeEventListener('DOMContentLoaded', domReadyListener);
        domReadyListener = null;
      }
      if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
      }
      if (attrObserver) {
        attrObserver.disconnect();
        attrObserver = null;
      }
      if (dlgAttrObserver) {
        dlgAttrObserver.disconnect();
        dlgAttrObserver = null;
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
