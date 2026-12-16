/**
 * Antigravity Holiday Frost — Native-Style Renderer Runtime (antigravity/runtime-bootstrap.js)
 * Version 1.3.1
 *
 * Clean accordion 2-level menu layout:
 *   - Top section:    Official Seasonal Archive (click any archived official effect to expand its inline Level-2 customization menu)
 *   - Bottom section: Collapsible Custom Themes container (click any custom theme to apply & expand its inline Level-2 customization menu)
 *   - Footer:         Compact hot-reload & GitHub update controls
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

  // Preserve open UI state across hot-reloads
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
  const attachedMap = new Map();
  const pendingActions = new Map();
  let actionSeq = 0;
  let scanTimer = null;
  let contextTimer = null;
  let domObserver = null;
  let lastDetectedCtxPct = null;

  // Inline 2-level accordion UI state
  let settingsTabOpen = Boolean(prevUiState?.settingsTabOpen);
  let expandedTargetId = prevUiState?.expandedTargetId ?? null;
  let activeDrawerTab = prevUiState?.activeDrawerTab || 'color'; // 'color' | 'style' | 'interact'
  let customSectionOpen =
    prevUiState?.customSectionOpen !== undefined
      ? Boolean(prevUiState.customSectionOpen)
      : (CORE.THEMES[config.theme]?.source === 'custom');

  let activeDlg = null;
  let activeSidebar = null;
  let boundSidebarClick = null;

  function isChineseUi() {
    const lang = (document.documentElement?.lang || navigator.language || '').toLowerCase();
    if (lang.startsWith('zh')) return true;
    const sidebarText = document.querySelector('[data-testid="settings-sidebar"]')?.textContent || '';
    return /[\u4e00-\u9fff]/.test(sidebarText);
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

/* Right pane */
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
  max-width: 680px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
#${SETTINGS_PANE_ID} h2 {
  margin: 0;
  font-size: 19px;
  font-weight: 650;
  letter-spacing: -0.01em;
}
#${SETTINGS_PANE_ID} .ag-hf-sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.85));
}
#${SETTINGS_PANE_ID} .ag-hf-card {
  border: 1px solid var(--card-border, var(--border, rgba(148, 163, 184, 0.2)));
  border-radius: 12px;
  background: var(--card, rgba(128, 128, 128, 0.04));
  overflow: hidden;
}
#${SETTINGS_PANE_ID} .ag-hf-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.86));
  border-bottom: 1px solid var(--border, rgba(148, 163, 184, 0.14));
}
#${SETTINGS_PANE_ID} .ag-hf-collapse-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 11px 16px;
  border: none;
  background: transparent;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.88));
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: background-color 120ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-collapse-btn:hover {
  background: var(--muted, rgba(128, 128, 128, 0.06));
  color: var(--foreground, inherit);
}
#${SETTINGS_PANE_ID} .ag-hf-collapse-btn[data-open="true"] {
  border-bottom: 1px solid var(--border, rgba(148, 163, 184, 0.14));
}

/* Target item row + inline expandable Level-2 drawer */
#${SETTINGS_PANE_ID} .ag-hf-item + .ag-hf-item {
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.14));
}
#${SETTINGS_PANE_ID} .ag-hf-target-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 12px 16px;
  border: none;
  background: transparent;
  color: var(--foreground, inherit);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition: background-color 120ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-target-row:hover {
  background: var(--muted, rgba(128, 128, 128, 0.07));
}
#${SETTINGS_PANE_ID} .ag-hf-target-row[data-active="true"] {
  background: rgba(96, 165, 250, 0.08);
}
#${SETTINGS_PANE_ID} .ag-hf-target-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
#${SETTINGS_PANE_ID} .ag-hf-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}
#${SETTINGS_PANE_ID} .ag-hf-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.25);
}
#${SETTINGS_PANE_ID} .ag-hf-target-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  font-size: 12px;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.85));
}
#${SETTINGS_PANE_ID} .ag-hf-badge {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.24));
  background: var(--secondary, rgba(128, 128, 128, 0.1));
  color: var(--secondary-foreground, inherit);
}
#${SETTINGS_PANE_ID} .ag-hf-badge-active {
  border-color: rgba(96, 165, 250, 0.45);
  background: rgba(96, 165, 250, 0.14);
  color: var(--foreground, inherit);
}
#${SETTINGS_PANE_ID} .ag-hf-chev {
  display: inline-block;
  font-size: 12px;
  opacity: 0.72;
  transition: transform 140ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-chev[data-open="true"] {
  transform: rotate(90deg);
}

/* Inline Level-2 menu drawer directly under clicked target */
#${SETTINGS_PANE_ID} .ag-hf-drawer {
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.14));
  background: var(--background, rgba(0, 0, 0, 0.12));
  padding: 12px 16px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
#${SETTINGS_PANE_ID} .ag-hf-drawer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
#${SETTINGS_PANE_ID} .ag-hf-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: var(--secondary, rgba(128, 128, 128, 0.12));
  border: 1px solid var(--border, rgba(148, 163, 184, 0.18));
  gap: 2px;
}
#${SETTINGS_PANE_ID} .ag-hf-seg button {
  padding: 4px 10px;
  border: none;
  border-radius: 6px;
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

#${SETTINGS_PANE_ID} .ag-hf-drawer-body {
  border: 1px solid var(--border, rgba(148, 163, 184, 0.14));
  border-radius: 10px;
  background: var(--card, rgba(128, 128, 128, 0.04));
  overflow: hidden;
}
#${SETTINGS_PANE_ID} .ag-hf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 14px;
}
#${SETTINGS_PANE_ID} .ag-hf-row + .ag-hf-row {
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.11));
}
#${SETTINGS_PANE_ID} .ag-hf-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--foreground, inherit);
}
#${SETTINGS_PANE_ID} .ag-hf-desc {
  font-size: 11.5px;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.82));
  margin-top: 2px;
}
#${SETTINGS_PANE_ID} .ag-hf-mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11.5px;
}
#${SETTINGS_PANE_ID} .ag-hf-color-ctl {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
#${SETTINGS_PANE_ID} input[type="color"] {
  width: 28px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.3));
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
}
#${SETTINGS_PANE_ID} .ag-hf-hex-input {
  width: 74px;
  padding: 3px 6px;
  border-radius: 6px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.28));
  background: var(--secondary, rgba(128, 128, 128, 0.1));
  color: var(--foreground, inherit);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11.5px;
  text-transform: uppercase;
}
#${SETTINGS_PANE_ID} input[type="range"] {
  width: 144px;
  accent-color: var(--primary, #60a5fa);
}
#${SETTINGS_PANE_ID} select {
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.28));
  background: var(--secondary, rgba(128, 128, 128, 0.12));
  color: var(--foreground, inherit);
  font-size: 12px;
  outline: none;
}

/* Native-style toggle switch */
#${SETTINGS_PANE_ID} .ag-hf-switch {
  position: relative;
  display: inline-flex;
  width: 34px;
  height: 19px;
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
  width: 15px;
  height: 15px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 150ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-switch input:checked + .ag-hf-track {
  background: var(--primary, #3b82f6);
}
#${SETTINGS_PANE_ID} .ag-hf-switch input:checked + .ag-hf-track::after {
  transform: translateX(15px);
}

#${SETTINGS_PANE_ID} .ag-hf-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
#${SETTINGS_PANE_ID} .ag-hf-btn {
  padding: 5px 10px;
  border-radius: 7px;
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

/* Snow ridge right-click quick menu */
#${POPOVER_ID} {
  position: fixed;
  z-index: 2147483640;
  min-width: 186px;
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
    const sep = document.createElement('div');
    sep.className = 'ag-hf-sep';
    menu.appendChild(sep);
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
  // Inline 2-Level Accordion Settings UI
  // ============================================================================
  function setSettingsTabOpen(open) {
    settingsTabOpen = Boolean(open);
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

  function addSwitchRow(container, label, desc, key, extraOnTrue = null) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const left = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'ag-hf-label';
    l.textContent = label;
    left.appendChild(l);
    if (desc) {
      const d = document.createElement('div');
      d.className = 'ag-hf-desc';
      d.textContent = desc;
      left.appendChild(d);
    }
    row.append(
      left,
      makeToggleSwitch(config[key], (val) => {
        persistConfig({ [key]: val, ...(val && extraOnTrue ? extraOnTrue : {}) }, true, true);
      })
    );
    container.appendChild(row);
  }

  function addLiveRangeRow(container, label, desc, key, min, max, step, fmt, autoReplace = true) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const left = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'ag-hf-label';
    l.textContent = `${label} · ${fmt(config[key])}`;
    left.appendChild(l);
    if (desc) {
      const d = document.createElement('div');
      d.className = 'ag-hf-desc';
      d.textContent = desc;
      left.appendChild(d);
    }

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
      persistConfig(patch, true, false);
    });
    row.append(left, input);
    container.appendChild(row);
  }

  function addSelectRow(container, label, desc, key, options, onAfter = null) {
    const row = document.createElement('div');
    row.className = 'ag-hf-row';
    const left = document.createElement('div');
    const l = document.createElement('div');
    l.className = 'ag-hf-label';
    l.textContent = label;
    left.appendChild(l);
    if (desc) {
      const d = document.createElement('div');
      d.className = 'ag-hf-desc';
      d.textContent = desc;
      left.appendChild(d);
    }

    const sel = document.createElement('select');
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
    container.appendChild(row);
  }

  function addColorRow(container, label, desc, key) {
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
    container.appendChild(row);
  }

  function renderInlineLevel2Drawer(themeObj) {
    const drawer = document.createElement('div');
    drawer.className = 'ag-hf-drawer';

    // Drawer sub-tabs (Color & Gradient / Style & Speed / Interaction & Coexist) + Reset target
    const bar = document.createElement('div');
    bar.className = 'ag-hf-drawer-bar';

    const seg = document.createElement('div');
    seg.className = 'ag-hf-seg';
    [
      ['color', 'RGB / 漸層'],
      ['style', '樣式 / 速度'],
      ['interact', '互動 / 共存']
    ].forEach(([tabId, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('data-active', String(activeDrawerTab === tabId));
      b.addEventListener('click', () => {
        activeDrawerTab = tabId;
        renderSettingsPane();
      });
      seg.appendChild(b);
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ag-hf-btn';
    resetBtn.textContent = themeObj.source === 'official' ? '還原官方原版 1:1' : '還原此主題預設';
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

    bar.append(seg, resetBtn);
    drawer.appendChild(bar);

    const body = document.createElement('div');
    body.className = 'ag-hf-drawer-body';
    drawer.appendChild(body);

    if (activeDrawerTab === 'color') {
      addSwitchRow(
        body,
        '啟用自訂 RGB / 漸層覆寫',
        '開啟後覆蓋預設配色，並自動切為插件接管以即時生效。',
        'customColorEnabled',
        { nativeBehavior: 'replace', enabled: true }
      );

      const modeRow = document.createElement('div');
      modeRow.className = 'ag-hf-row';
      const ml = document.createElement('div');
      const mTitle = document.createElement('div');
      mTitle.className = 'ag-hf-label';
      mTitle.textContent = '色彩模式';
      const mDesc = document.createElement('div');
      mDesc.className = 'ag-hf-desc';
      mDesc.textContent = '自選單色 RGB，或多色漸層（線性／放射／彩虹流光）。';
      ml.append(mTitle, mDesc);

      const modeSeg = document.createElement('div');
      modeSeg.className = 'ag-hf-seg';
      [
        ['solid', '單色 RGB'],
        ['gradient', '漸層 Gradient']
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
        modeSeg.appendChild(b);
      });
      modeRow.append(ml, modeSeg);
      body.appendChild(modeRow);

      addColorRow(body, '主色（Primary）', '角落霧氣／漸層起點', 'primaryColor');
      addColorRow(body, '輔色（Secondary）', '霜蕨與微粒／漸層中段', 'secondaryColor');
      addColorRow(body, '點綴色（Accent）', '粒子與積雪高光／漸層終點', 'accentColor');

      if (config.colorMode === 'gradient') {
        addSelectRow(
          body,
          '漸層效果類型',
          '線性角度、放射極光或全色域流光彩虹循環。',
          'gradientType',
          [
            ['linear', '線性漸層 (Linear)'],
            ['radial', '放射漸層 (Radial)'],
            ['rainbow', '流光彩虹 (Rainbow)']
          ],
          () => ({ customColorEnabled: true, colorMode: 'gradient', nativeBehavior: 'replace' })
        );
        addLiveRangeRow(body, '漸層角度', null, 'gradientAngle', 0, 360, 5, (v) => `${Math.round(v)}°`);
        addLiveRangeRow(
          body,
          '漸層流動速度',
          '0.0x 為靜止漸層；調高則隨時間流動變色。',
          'gradientShiftSpeed',
          0,
          2.0,
          0.05,
          (v) => (v === 0 ? '靜止' : `${v.toFixed(2)}x`)
        );
      }
    } else if (activeDrawerTab === 'style') {
      addSelectRow(body, '角落樣式', null, 'cornerStyle', CORNER_STYLE_OPTIONS, (v) =>
        v !== 'frost-ferns' ? { nativeBehavior: 'replace' } : {}
      );
      addSelectRow(body, '角落佈局', null, 'cornerLayout', CORNER_LAYOUT_OPTIONS, (v) =>
        v !== 'diagonal' ? { nativeBehavior: 'replace' } : {}
      );
      addSelectRow(body, '飄落粒子樣式', null, 'particleShape', PARTICLE_SHAPE_OPTIONS, (v) =>
        v !== 'auto' ? { nativeBehavior: 'replace' } : {}
      );
      addSelectRow(body, '頂部堆積樣式', null, 'ridgeStyle', RIDGE_STYLE_OPTIONS, (v) =>
        v !== 'snow-ridge' ? { nativeBehavior: 'replace' } : {}
      );
      addLiveRangeRow(body, '飄落速度', null, 'fallSpeed', 0.2, 2.5, 0.1, (v) => `${v.toFixed(1)}x`);
      addLiveRangeRow(body, '風力搖擺', null, 'windSway', 0, 2.5, 0.1, (v) => `${v.toFixed(1)}x`);
      addLiveRangeRow(body, '粒子大小', null, 'particleScale', 0.5, 2.0, 0.1, (v) => `${v.toFixed(1)}x`);
      addLiveRangeRow(body, '角落濃郁度', null, 'frostIntensity', 0.2, 1.8, 0.05, (v) => `${Math.round(v * 100)}%`);
      addLiveRangeRow(body, '粒子密度', null, 'snowDensity', 0.2, 2.0, 0.1, (v) => `${Math.round(v * 100)}%`);
      addLiveRangeRow(body, '基準堆積厚度', null, 'snowpackLevel', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);
    } else {
      addSwitchRow(body, '角落特效層', null, 'frostEnabled');
      addSwitchRow(body, '頂部飄落與堆積層', null, 'snowEnabled');
      addSwitchRow(
        body,
        '跟隨對話上下文 (Ctx %)',
        lastDetectedCtxPct !== null ? `目前偵測 Ctx ${lastDetectedCtxPct}%` : '未偵測到時使用基準厚度',
        'followContextUsage'
      );
      addSelectRow(body, '官方原生共存策略', '官方開啟時「自動退讓」並校正 Codex 5px 對齊；1/1 後無縫接手。', 'nativeBehavior', [
        ['yield', '自動退讓（1/1 後接手）'],
        ['replace', '一律由插件接管'],
        ['coexist', '並存顯示']
      ]);
      addSwitchRow(body, '打字體溫融霜', null, 'typingMelt');
      addLiveRangeRow(body, '融霜達滿字數', null, 'meltCharCount', 6, 80, 2, (v) => `${Math.round(v)} 字`, false);
      addSwitchRow(body, '打字揚雪與送出雪爆', null, 'typingPuffs');
      addSwitchRow(body, '懸停顯示快速關閉鈕', null, 'showDismissButton');
      addSelectRow(body, '作用輸入框範圍', null, 'targetScope', [
        ['all', '全部聊天輸入框'],
        ['primary', '僅主對話輸入框']
      ]);
    }

    return drawer;
  }

  function renderTargetItem(container, themeObj) {
    const isActive = config.theme === themeObj.id;
    const isExpanded = expandedTargetId === themeObj.id;

    const item = document.createElement('div');
    item.className = 'ag-hf-item';

    const rowBtn = document.createElement('button');
    rowBtn.type = 'button';
    rowBtn.className = 'ag-hf-target-row';
    rowBtn.setAttribute('data-active', String(isActive));
    rowBtn.setAttribute('aria-expanded', String(isExpanded));

    const left = document.createElement('div');
    left.className = 'ag-hf-target-left';

    const dots = document.createElement('span');
    dots.className = 'ag-hf-dots';
    const previewHexes =
      isActive && config.customColorEnabled
        ? [config.primaryColor, config.secondaryColor, config.accentColor]
        : themeObj.previewColors || ['#C4E0FF', '#E6F2FF', '#FFFFFF'];
    previewHexes.forEach((hex) => {
      const d = document.createElement('span');
      d.className = 'ag-hf-dot';
      d.style.background = hex;
      dots.appendChild(d);
    });

    const textBox = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'ag-hf-label';
    title.textContent = themeObj.labelZh;
    const sub = document.createElement('div');
    sub.className = 'ag-hf-desc';
    sub.textContent =
      themeObj.source === 'official'
        ? `${themeObj.archiveTag || 'Official Archive'} · 點擊展開自訂義`
        : `${themeObj.label} · 點擊套用並展開自訂義`;
    textBox.append(title, sub);
    left.append(dots, textBox);

    const right = document.createElement('div');
    right.className = 'ag-hf-target-right';
    if (isActive) {
      const badge = document.createElement('span');
      badge.className = 'ag-hf-badge ag-hf-badge-active';
      badge.textContent = config.customColorEnabled ? '使用中 · 已自訂' : '使用中';
      right.appendChild(badge);
    }
    const chev = document.createElement('span');
    chev.className = 'ag-hf-chev';
    chev.setAttribute('data-open', String(isExpanded));
    chev.textContent = '▸';
    right.appendChild(chev);

    rowBtn.append(left, right);
    rowBtn.addEventListener('click', () => {
      if (isActive && isExpanded) {
        expandedTargetId = null;
        renderSettingsPane();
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
          enabled: true,
          nativeBehavior: isOfficial ? 'yield' : 'replace'
        });
      } else {
        renderSettingsPane();
      }
    });

    item.appendChild(rowBtn);
    if (isExpanded) {
      item.appendChild(renderInlineLevel2Drawer(themeObj));
    }
    container.appendChild(item);
  }

  async function runCheckUpdate() {
    updateState = { ...updateState, checking: true, message: '正在檢查更新…' };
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
    updateState = { ...updateState, applying: true, message: '正在拉取更新並熱重載…' };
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
    updateState = { ...updateState, reloading: true, message: '熱重載中…' };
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

  function renderSettingsPane() {
    const pane = document.getElementById(SETTINGS_PANE_ID);
    if (!pane) return;
    pane.innerHTML = '';

    const inner = document.createElement('div');
    inner.className = 'ag-hf-inner';
    pane.appendChild(inner);

    // Header: Title + Master Toggle + Quick Burst
    const head = document.createElement('div');
    head.className = 'ag-hf-head';
    const headLeft = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = '節慶點綴';
    const sub = document.createElement('p');
    sub.className = 'ag-hf-sub';
    sub.textContent = '永久存檔官方節日裝飾（突破 1/1 移除），點擊任一項目展開二級自訂義菜單。';
    headLeft.append(h2, sub);

    const headRight = document.createElement('div');
    headRight.className = 'ag-hf-actions';
    const burstBtn = document.createElement('button');
    burstBtn.type = 'button';
    burstBtn.className = 'ag-hf-btn';
    burstBtn.textContent = '雪爆 ❄';
    burstBtn.addEventListener('click', () => {
      for (const entry of attachedMap.values()) entry.controller.triggerBurst(22, false);
    });
    headRight.append(burstBtn, makeToggleSwitch(config.enabled, (val) => persistConfig({ enabled: val })));
    head.append(headLeft, headRight);
    inner.appendChild(head);

    const allThemes = Object.values(CORE.THEMES);
    const officialThemes = allThemes.filter((t) => t.source === 'official');
    const customThemes = allThemes.filter((t) => t.source !== 'official');

    // Top Section: Official Seasonal Archive
    const officialCard = document.createElement('div');
    officialCard.className = 'ag-hf-card';
    const offHead = document.createElement('div');
    offHead.className = 'ag-hf-card-head';
    const offTitle = document.createElement('span');
    offTitle.textContent = '官方裝飾存檔';
    const offCount = document.createElement('span');
    offCount.className = 'ag-hf-mono';
    offCount.textContent = `${officialThemes.length} 項 · 持續收錄未來官方節日`;
    offHead.append(offTitle, offCount);
    officialCard.appendChild(offHead);
    officialThemes.forEach((t) => renderTargetItem(officialCard, t));
    inner.appendChild(officialCard);

    // Bottom Section: Collapsible Custom Themes Container
    const customCard = document.createElement('div');
    customCard.className = 'ag-hf-card';
    const colBtn = document.createElement('button');
    colBtn.type = 'button';
    colBtn.className = 'ag-hf-collapse-btn';
    colBtn.setAttribute('data-open', String(customSectionOpen));
    colBtn.setAttribute('aria-expanded', String(customSectionOpen));

    const activeCustom = customThemes.find((t) => t.id === config.theme);
    const colLeft = document.createElement('span');
    colLeft.textContent = activeCustom ? `自創主題 · 目前：${activeCustom.labelZh}` : '自創主題';
    const colRight = document.createElement('span');
    colRight.style.cssText = 'display:inline-flex;align-items:center;gap:8px;';
    const colCount = document.createElement('span');
    colCount.className = 'ag-hf-mono';
    colCount.textContent = `${customThemes.length} 項`;
    const colChev = document.createElement('span');
    colChev.className = 'ag-hf-chev';
    colChev.setAttribute('data-open', String(customSectionOpen));
    colChev.textContent = '▸';
    colRight.append(colCount, colChev);

    colBtn.append(colLeft, colRight);
    colBtn.addEventListener('click', () => {
      customSectionOpen = !customSectionOpen;
      renderSettingsPane();
    });
    customCard.appendChild(colBtn);

    if (customSectionOpen) {
      customThemes.forEach((t) => renderTargetItem(customCard, t));
    }
    inner.appendChild(customCard);

    // Footer: Compact Hot Reload & Update Bar
    const updCard = document.createElement('div');
    updCard.className = 'ag-hf-card';
    const updRow = document.createElement('div');
    updRow.className = 'ag-hf-row';
    const updLeft = document.createElement('div');
    const ul = document.createElement('div');
    ul.className = 'ag-hf-label';
    ul.textContent = `熱重載與更新 · v${buildMeta.version || CORE.version}${buildMeta.commit ? ` (${buildMeta.commit})` : ''}`;
    const ud = document.createElement('div');
    ud.className = 'ag-hf-desc';
    const reloadTag = buildMeta.hotReloadCount > 0 ? `已熱重載 ${buildMeta.hotReloadCount} 次 · ` : '';
    ud.textContent = updateState.message || `${reloadTag}檔案變動自動熱重載，無需重啟 Antigravity。`;
    updLeft.append(ul, ud);

    const updActions = document.createElement('div');
    updActions.className = 'ag-hf-actions';

    const hotBtn = document.createElement('button');
    hotBtn.type = 'button';
    hotBtn.className = 'ag-hf-btn';
    hotBtn.disabled = updateState.reloading || updateState.applying;
    hotBtn.textContent = updateState.reloading ? '熱重載中…' : '熱重載';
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
        ? `更新 (+${updateState.behindCount})`
        : '更新';
    applyBtn.addEventListener('click', () => void runApplyUpdate());

    updActions.append(hotBtn, chkBtn, applyBtn);
    updRow.append(updLeft, updActions);
    updCard.appendChild(updRow);
    inner.appendChild(updCard);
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
    getUiState() {
      return {
        settingsTabOpen,
        expandedTargetId,
        activeDrawerTab,
        customSectionOpen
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
        expandedTargetId,
        customSectionOpen,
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
