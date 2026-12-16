/**
 * Antigravity Holiday Frost — Native-Style Renderer Runtime (antigravity/runtime-bootstrap.js)
 *
 * - 1:1 preserves Antigravity's original "Seasonal Touches" past Jan 1 and future removals
 * - Pixel-aligned with both native Antigravity Settings sidebar and Codex Theme (zero sidebar drift & zero snow ridge gap)
 * - Live hot-reload & GitHub update controls inside the Settings tab via CDP bindings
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

  // Preserve open Settings tab across hot-reloads so clicking "Hot Reload" stays seamlessly in place
  let restoreSettingsTabAfterReload = false;
  if (globalScope[RUNTIME_KEY] && typeof globalScope[RUNTIME_KEY].destroy === 'function') {
    try {
      restoreSettingsTabAfterReload = Boolean(globalScope[RUNTIME_KEY].isSettingsTabOpen?.());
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
  const pendingActions = new Map(); // reqId -> { resolve, timer }
  let actionSeq = 0;
  let scanTimer = null;
  let contextTimer = null;
  let domObserver = null;
  let lastDetectedCtxPct = null;

  let settingsTabOpen = restoreSettingsTabAfterReload;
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

    // Align native snow ridge flush onto composer top when Codex Theme overrides .surface-composer padding to 1px
    const alignNativeSnowOnCodex =
      'html[data-ag-preset] body[data-agy-theme] [data-testid="holiday-snow-overlay"] > canvas,' +
      'html[data-ag-preset] body[data-agy-theme] [data-testid="holiday-snow-ridge-hit"]' +
      '{transform:translateY(5px);}';

    style.textContent = `
${hideNative}
${alignNativeSnowOnCodex}

/* Settings sidebar entry — pixel-aligned with native items & Codex Theme (#ag-settings-nav-wrap / #ag-settings-nav-btn) */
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

/* Right pane switching — cleanly isolated from Codex Theme & native panes */
#${SETTINGS_PANE_ID} {
  display: none;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  padding: 28px 32px 44px;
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
  gap: 18px;
}
#${SETTINGS_PANE_ID} .ag-hf-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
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
  margin: 6px 0 0;
  font-size: 13px;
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
  padding: 11px 16px;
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
  padding: 12px 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-row + .ag-hf-row {
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.12));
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

#${SETTINGS_PANE_ID} .ag-hf-themes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  padding: 12px 16px;
}
#${SETTINGS_PANE_ID} .ag-hf-theme-btn {
  padding: 10px 8px;
  border-radius: 10px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.24));
  background: transparent;
  color: var(--foreground, inherit);
  cursor: pointer;
  font-size: 12px;
  text-align: center;
  line-height: 1.4;
  transition: border-color 130ms ease, background-color 130ms ease;
}
#${SETTINGS_PANE_ID} .ag-hf-theme-btn:hover {
  background: var(--muted, rgba(128, 128, 128, 0.08));
}
#${SETTINGS_PANE_ID} .ag-hf-theme-btn[data-active="true"] {
  border-color: var(--primary, #60a5fa);
  background: rgba(96, 165, 250, 0.14);
  font-weight: 600;
}
#${SETTINGS_PANE_ID} .ag-hf-theme-btn small {
  display: block;
  font-size: 10.5px;
  font-weight: 400;
  color: var(--muted-foreground, rgba(161, 161, 170, 0.8));
  margin-top: 2px;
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

  function persistConfig(nextPartial, pushToHost = true) {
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
    if (settingsTabOpen) {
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

  /**
   * Measure real outer composer frame gap so snow sits flush (0px gap) under Codex Theme
   * while still honoring native Antigravity 5px halo frame when Codex Theme is absent.
   */
  function getRidgeTopGap(outerEl) {
    if (!document.body || !document.body.hasAttribute('data-agy-theme')) return 0;
    if (document.documentElement?.hasAttribute('data-ag-preset')) return 0;
    if (outerEl) {
      try {
        const cs = window.getComputedStyle(outerEl);
        const padTop = Number.parseFloat(cs.paddingTop) || 0;
        const beforeContent = window.getComputedStyle(outerEl, '::before')?.content;
        if (padTop <= 2 && (!beforeContent || beforeContent === 'none')) {
          return 0;
        }
      } catch {}
    }
    return 5;
  }

  function closeQuickMenu() {
    const existing = document.getElementById(POPOVER_ID);
    if (existing) existing.remove();
  }

  function openQuickMenu(evt) {
    closeQuickMenu();
    const menu = document.createElement('div');
    menu.id = POPOVER_ID;
    const x = Math.min(window.innerWidth - 220, Math.max(8, evt.clientX));
    const y = Math.min(window.innerHeight - 260, Math.max(8, evt.clientY - 12));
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
      addItem(t.labelZh, config.theme === t.id ? '✓' : '', () => {
        const nextNative =
          t.id !== 'winter-frost' && config.nativeBehavior === 'yield' ? 'replace' : config.nativeBehavior;
        persistConfig({ theme: t.id, enabled: true, nativeBehavior: nextNative });
      });
    });

    const sep2 = document.createElement('div');
    sep2.className = 'ag-hf-sep';
    menu.appendChild(sep2);

    addItem('觸發雪爆測試', '❄', () => {
      for (const entry of attachedMap.values()) {
        entry.controller.triggerBurst(22, false);
      }
    });

    addItem('立即熱重載', '↻', () => {
      void invokeHostAction('hotReload');
    });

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
    if (fallbackById && !outers.includes(fallbackById)) {
      outers.push(fallbackById);
    }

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
  // Native Settings Sidebar Tab (pixel-aligned with Codex Theme & Usage Analytics)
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

  function renderSettingsPane() {
    const pane = document.getElementById(SETTINGS_PANE_ID);
    if (!pane) return;
    pane.innerHTML = '';

    const inner = document.createElement('div');
    inner.className = 'ag-hf-inner';
    pane.appendChild(inner);

    // Header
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
      '1:1 保留 Antigravity 原版節日結霜與頂部飄雪特效，不受 1 月 1 日到期與未來版本移除影響，支援背景熱重載與一鍵更新。';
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
    burstBtn.textContent = '測試雪爆 ❄';
    burstBtn.addEventListener('click', () => {
      for (const entry of attachedMap.values()) {
        entry.controller.triggerBurst(22, false);
      }
    });

    const avalancheBtn = document.createElement('button');
    avalancheBtn.type = 'button';
    avalancheBtn.className = 'ag-hf-btn';
    avalancheBtn.textContent = '測試雪崩';
    avalancheBtn.addEventListener('click', () => {
      for (const entry of attachedMap.values()) {
        entry.controller.triggerBurst(28, true);
      }
    });

    actions.append(restoreBtn, burstBtn, avalancheBtn);
    head.append(headLeft, actions);
    inner.appendChild(head);

    const makeCard = (title, rightBadge = '') => {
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
      inner.appendChild(card);
      return card;
    };

    const addSwitchRow = (card, label, desc, key) => {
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
      row.append(left, makeToggleSwitch(config[key], (val) => persistConfig({ [key]: val })));
      card.appendChild(row);
    };

    const addRangeRow = (card, label, desc, key, min, max, step, fmt) => {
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
        persistConfig({ [key]: val });
      });
      row.append(left, input);
      card.appendChild(row);
    };

    // Card 1: Core Original Seasonal Touches Switches
    const ctxText = lastDetectedCtxPct !== null ? `Ctx ${lastDetectedCtxPct}%` : '基準積雪模式';
    const coreCard = makeCard('原版節慶點綴', ctxText);
    addSwitchRow(coreCard, '啟用節慶點綴', '在輸入框顯示冰晶結霜與頂部飄雪，1 月 1 日後持續保留。', 'enabled');
    addSwitchRow(coreCard, '角落冰晶結霜 (Frost)', '輸入框右上角與左下角的寒霜微粒、霜蕨與圓角冰緣光暈。', 'frostEnabled');
    addSwitchRow(coreCard, '頂部飄雪與積雪脊 (Snow)', '飄落雪花於輸入框頂部沿圓角弧度堆積，落地形成微雪丘。', 'snowEnabled');
    addSwitchRow(coreCard, '跟隨對話上下文調整積雪', '隨 Ctx % 自動增加積雪與雪花量，壓縮時觸發雪崩。', 'followContextUsage');

    const nativeRow = document.createElement('div');
    nativeRow.className = 'ag-hf-row';
    const nativeLeft = document.createElement('div');
    const nl = document.createElement('div');
    nl.className = 'ag-hf-label';
    nl.textContent = '原生節日特效共存策略';
    const nd = document.createElement('div');
    nd.className = 'ag-hf-desc';
    nd.textContent = '預設「自動退讓」：官方開啟時優先用原生（並自動校正 Codex 主題 5px 貼合），1/1 後無縫接手。';
    nativeLeft.append(nl, nd);

    const nativeSel = document.createElement('select');
    [
      ['yield', '自動退讓（1/1 後無縫接手）'],
      ['replace', '一律由插件接管（啟用自訂主題）'],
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

    // Card 2: Interactions
    const interactCard = makeCard('打字互動與無障礙');
    addSwitchRow(interactCard, '打字體溫融霜', '輸入 0 → 24 字時冰霜平滑融化，清空後重新凝結。', 'typingMelt');
    addSwitchRow(interactCard, '打字揚雪與送出雪爆', '打字輕揚細雪，送出或清空訊息時爆出雪霧並震落積雪。', 'typingPuffs');
    addSwitchRow(interactCard, '懸停顯示快速關閉鈕', '滑鼠移到雪脊上方時顯示迷你 × 關閉按鈕。', 'showDismissButton');

    // Card 3: Optional Theme & Tuning
    const customCard = makeCard('外觀風格與強度微調（選用）');
    const themeGrid = document.createElement('div');
    themeGrid.className = 'ag-hf-themes';
    Object.values(CORE.THEMES).forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-hf-theme-btn';
      btn.setAttribute('data-active', String(config.theme === t.id));
      btn.innerHTML = `${t.labelZh}<small>${t.label}</small>`;
      btn.addEventListener('click', () => {
        const nextNative =
          t.id !== 'winter-frost' && config.nativeBehavior === 'yield' ? 'replace' : config.nativeBehavior;
        persistConfig({ theme: t.id, enabled: true, nativeBehavior: nextNative });
      });
      themeGrid.appendChild(btn);
    });
    customCard.appendChild(themeGrid);

    addRangeRow(customCard, '冰霜濃郁度', '原版預設為 100%。', 'frostIntensity', 0.2, 1.8, 0.05, (v) => `${Math.round(v * 100)}%`);
    addRangeRow(customCard, '飄雪密度', '原版預設為 100%（20–44 顆動態雪花）。', 'snowDensity', 0.2, 2.0, 0.1, (v) => `${Math.round(v * 100)}%`);
    addRangeRow(customCard, '基準積雪厚度', '未偵測到上下文百分比或關閉跟隨時的積雪高度。', 'snowpackLevel', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);

    // Card 4: Hot Reload & GitHub Live Updates
    const verBadge = `v${buildMeta.version || CORE.version}${buildMeta.commit ? ` · ${buildMeta.commit}` : ''}`;
    const updateCard = makeCard('熱重載與線上更新', verBadge);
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

    // Keep navWrap right after Codex Theme / Usage Analytics inside firstNavGroup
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
    onHostActionResult(payload) {
      const reqId = payload?.reqId;
      if (!reqId || !pendingActions.has(reqId)) return;
      const entry = pendingActions.get(reqId);
      pendingActions.delete(reqId);
      window.clearTimeout(entry.timer);
      entry.resolve(payload.result || { ok: false });
    },
    triggerBurst(count = 22) {
      for (const entry of attachedMap.values()) {
        entry.controller.triggerBurst(count, false);
      }
    },
    getStats() {
      return {
        attachedCount: attachedMap.size,
        theme: config.theme,
        enabled: config.enabled,
        nativeBehavior: config.nativeBehavior,
        detectedCtxPct: lastDetectedCtxPct,
        hotReloadCount: buildMeta.hotReloadCount || 0,
        commit: buildMeta.commit || null,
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
