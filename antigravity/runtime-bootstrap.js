/**
 * Antigravity Holiday Frost — Live Renderer Runtime Bootstrap (antigravity/runtime-bootstrap.js)
 * Coexists cleanly with Antigravity native UI, official Sidecars, and third-party theme plugins.
 */
(function initHolidayFrostRuntime(globalScope) {
  'use strict';

  const CORE = globalScope.__AG_HOLIDAY_FROST_CORE__;
  if (!CORE) return;

  const RUNTIME_KEY = '__AG_HOLIDAY_FROST_RUNTIME__';
  const STORAGE_KEY = 'ag_holiday_frost_config_v1';
  const STYLE_ID = 'ag-hf-runtime-style';
  const SETTINGS_NAV_TESTID = 'settings-nav-item-HolidayFrost';
  const SETTINGS_PANEL_ID = 'ag-hf-settings-panel';
  const POPOVER_ID = 'ag-hf-quick-menu';

  const INITIAL_BOOT_CONFIG = globalScope.__AG_HOLIDAY_FROST_BOOT_CONFIG__ || null;

  // Cleanly dispose any previous runtime instance on hot reload
  if (globalScope[RUNTIME_KEY] && typeof globalScope[RUNTIME_KEY].destroy === 'function') {
    try {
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
  let disposed = false;
  const attachedMap = new Map(); // outerEl -> { controller, cardEl, inputEl }
  let scanTimer = null;
  let contextTimer = null;
  let domObserver = null;
  let settingsPanelActive = false;
  let hiddenNativePanel = null;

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

    style.textContent = `
${hideNative}
#${POPOVER_ID} {
  position: fixed;
  z-index: 2147483640;
  min-width: 196px;
  padding: 6px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(20, 24, 32, 0.95);
  color: #e2e8f0;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.42);
  font-family: inherit;
  font-size: 12px;
  backdrop-filter: blur(12px);
}
#${POPOVER_ID} button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font-size: 12px;
}
#${POPOVER_ID} button:hover {
  background: rgba(148, 163, 184, 0.16);
}
#${POPOVER_ID} .ag-hf-sep {
  height: 1px;
  margin: 4px 2px;
  background: rgba(148, 163, 184, 0.18);
}
#${SETTINGS_PANEL_ID} {
  padding: 24px 28px;
  max-width: 720px;
  color: inherit;
  font-family: inherit;
}
#${SETTINGS_PANEL_ID} .ag-hf-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}
#${SETTINGS_PANEL_ID} h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
#${SETTINGS_PANEL_ID} .ag-hf-sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  opacity: 0.72;
}
#${SETTINGS_PANEL_ID} .ag-hf-card {
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 12px;
  padding: 14px 16px;
  margin-bottom: 14px;
  background: rgba(148, 163, 184, 0.05);
}
#${SETTINGS_PANEL_ID} .ag-hf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 0;
}
#${SETTINGS_PANEL_ID} .ag-hf-row + .ag-hf-row {
  border-top: 1px solid rgba(148, 163, 184, 0.12);
}
#${SETTINGS_PANEL_ID} .ag-hf-label {
  font-size: 13px;
  font-weight: 500;
}
#${SETTINGS_PANEL_ID} .ag-hf-desc {
  font-size: 11.5px;
  opacity: 0.68;
  margin-top: 2px;
}
#${SETTINGS_PANEL_ID} .ag-hf-themes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}
#${SETTINGS_PANEL_ID} .ag-hf-theme-btn {
  padding: 10px 8px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 12px;
  text-align: center;
  transition: border-color 140ms ease, background 140ms ease;
}
#${SETTINGS_PANEL_ID} .ag-hf-theme-btn[data-active="true"] {
  border-color: #60a5fa;
  background: rgba(96, 165, 250, 0.14);
  font-weight: 600;
}
#${SETTINGS_PANEL_ID} .ag-hf-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
#${SETTINGS_PANEL_ID} .ag-hf-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(148, 163, 184, 0.1);
  color: inherit;
  cursor: pointer;
  font-size: 12px;
}
#${SETTINGS_PANEL_ID} .ag-hf-btn:hover {
  background: rgba(148, 163, 184, 0.2);
}
#${SETTINGS_PANEL_ID} input[type="range"] {
  width: 148px;
  accent-color: #60a5fa;
}
#${SETTINGS_PANEL_ID} select {
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.2);
  color: inherit;
  font-size: 12px;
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
    if (settingsPanelActive) {
      renderSettingsPanelBody();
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
    // Look for context percentage indicators near the composer (e.g. "Ctx 88%" or "Context 42%").
    const scopes = [outerEl, outerEl?.parentElement, outerEl?.parentElement?.parentElement].filter(Boolean);
    for (const scope of scopes) {
      const text = scope.textContent || '';
      const m = text.match(/(?:\bCtx|\bContext)\s*[:·]?\s*(\d{1,3})\s*%/i);
      if (m) {
        const pct = Number(m[1]);
        if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
          return pct / 100;
        }
      }
    }
    return null;
  }

  function getRidgeTopGap() {
    // Respect Antigravity custom theme offset if active
    return document.body && document.body.hasAttribute('data-agy-theme') ? 5 : 0;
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
    const y = Math.min(window.innerHeight - 230, Math.max(8, evt.clientY - 12));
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

    Object.values(CORE.THEMES).forEach((t) => {
      addItem(`${t.labelZh} (${t.label})`, config.theme === t.id ? '✓' : '', () => {
        persistConfig({ theme: t.id, enabled: true });
      });
    });

    const sep = document.createElement('div');
    sep.className = 'ag-hf-sep';
    menu.appendChild(sep);

    addItem('觸發雪爆測試', '❄', () => {
      for (const entry of attachedMap.values()) {
        entry.controller.triggerBurst(26, false);
      }
    });
    addItem(config.enabled ? '暫時隱藏節日特效' : '重新開啟節日特效', '', () => {
      persistConfig({ enabled: !config.enabled });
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
      const input =
        card.querySelector('[contenteditable="true"]') ||
        card.querySelector('textarea') ||
        null;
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

    // Detach stale targets
    for (const [outerEl, entry] of attachedMap.entries()) {
      if (!activeOuters.has(outerEl) || !outerEl.isConnected || !entry.cardEl.isConnected) {
        entry.controller.destroy();
        attachedMap.delete(outerEl);
      }
    }

    // Attach new targets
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
        ridgeTopGap: getRidgeTopGap,
        getContextFraction: () => detectComposerContextFraction(outer),
        onDismiss: () => persistConfig({ enabled: false }),
        onOpenSettings: (evt) => openQuickMenu(evt)
      });
      attachedMap.set(outer, { controller, cardEl: card, inputEl: input });
    }
  }

  // ============================================================================
  // Native Settings Sidebar Integration (coexists peacefully with codex-theme)
  // ============================================================================
  function hideSettingsPanel() {
    settingsPanelActive = false;
    const panel = document.getElementById(SETTINGS_PANEL_ID);
    if (panel) panel.remove();
    if (hiddenNativePanel && hiddenNativePanel.isConnected) {
      hiddenNativePanel.style.display = '';
    }
    hiddenNativePanel = null;
    const navBtn = document.querySelector(`[data-testid="${SETTINGS_NAV_TESTID}"]`);
    if (navBtn) {
      navBtn.style.background = '';
      navBtn.removeAttribute('data-active');
    }
  }

  function renderSettingsPanelBody() {
    const panel = document.getElementById(SETTINGS_PANEL_ID);
    if (!panel) return;
    panel.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'ag-hf-header';
    const titleBox = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Seasonal Frost · 節日特效';
    const sub = document.createElement('p');
    sub.className = 'ag-hf-sub';
    sub.textContent = '獨立清潔室雙層 Canvas 結霜與飄雪引擎，無日期限制，與原生介面及其他外觀插件零衝突共存。';
    titleBox.append(h2, sub);

    const actions = document.createElement('div');
    actions.className = 'ag-hf-actions';
    const burstBtn = document.createElement('button');
    burstBtn.type = 'button';
    burstBtn.className = 'ag-hf-btn';
    burstBtn.textContent = '觸發雪爆 ❄';
    burstBtn.addEventListener('click', () => {
      for (const entry of attachedMap.values()) {
        entry.controller.triggerBurst(26, false);
      }
    });
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ag-hf-btn';
    resetBtn.textContent = '還原預設';
    resetBtn.addEventListener('click', () => {
      persistConfig({ ...CORE.DEFAULT_CONFIG });
    });
    actions.append(burstBtn, resetBtn);
    header.append(titleBox, actions);
    panel.appendChild(header);

    const makeCard = () => {
      const card = document.createElement('div');
      card.className = 'ag-hf-card';
      panel.appendChild(card);
      return card;
    };

    const addToggle = (card, label, desc, key) => {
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

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(config[key]);
      input.addEventListener('change', () => persistConfig({ [key]: input.checked }));
      row.append(left, input);
      card.appendChild(row);
    };

    const addRange = (card, label, desc, key, min, max, step, fmt) => {
      const row = document.createElement('div');
      row.className = 'ag-hf-row';
      const left = document.createElement('div');
      const l = document.createElement('div');
      l.className = 'ag-hf-label';
      l.textContent = `${label} (${fmt(config[key])})`;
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
        l.textContent = `${label} (${fmt(val)})`;
        persistConfig({ [key]: val });
      });
      row.append(left, input);
      card.appendChild(row);
    };

    // Theme Picker Card
    const themeCard = makeCard();
    const themeLabel = document.createElement('div');
    themeLabel.className = 'ag-hf-label';
    themeLabel.textContent = '季節主題 (Seasonal Theme)';
    const themeGrid = document.createElement('div');
    themeGrid.className = 'ag-hf-themes';
    Object.values(CORE.THEMES).forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-hf-theme-btn';
      btn.setAttribute('data-active', String(config.theme === t.id));
      btn.textContent = `${t.labelZh}\n${t.label}`;
      btn.style.whiteSpace = 'pre-line';
      btn.addEventListener('click', () => persistConfig({ theme: t.id, enabled: true }));
      themeGrid.appendChild(btn);
    });
    themeCard.append(themeLabel, themeGrid);

    // Core Switches Card
    const switchCard = makeCard();
    addToggle(switchCard, '啟用節日特效', '全年可用，不受 12 月至 1 月 1 日的原生日期限制。', 'enabled');
    addToggle(switchCard, '角落冰晶結霜 (Frost Layer)', '在輸入框右上角與左下角繪製寒霜霧氣、微粒與分枝霜蕨。', 'frostEnabled');
    addToggle(switchCard, '飄雪與立體積雪脊 (Snow Layer)', '輸入框頂部飄落雪花/花瓣並沿圓角弧度堆積。', 'snowEnabled');
    addToggle(switchCard, '跟隨上下文濃度調整積雪', '自動讀取輸入框附近 Ctx % 決定雪量與積雪厚度。', 'followContextUsage');

    // Tuning Card
    const tuneCard = makeCard();
    addRange(tuneCard, '冰霜濃郁度', '調整冰晶與霜蕨的不透明度倍率。', 'frostIntensity', 0.2, 1.8, 0.05, (v) => `${Math.round(v * 100)}%`);
    addRange(tuneCard, '飄雪密度', '控制同時飄落的粒子數量倍率。', 'snowDensity', 0.2, 2.0, 0.1, (v) => `${Math.round(v * 100)}%`);
    addRange(tuneCard, '預設積雪厚度', '未偵測到上下文百分比或關閉跟隨時的基準積雪高度。', 'snowpackLevel', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);

    // Interaction Card
    const interactCard = makeCard();
    addToggle(interactCard, '打字體溫融霜', '輸入文字時冰霜平滑融化，清空後重新凝結。', 'typingMelt');
    addToggle(interactCard, '打字輕盈揚雪', '輸入節奏觸發雪脊表面彈起細雪微粒。', 'typingPuffs');
    addToggle(interactCard, '送出訊息雪爆', '送出或清空輸入時觸發雪霧爆發與積雪震落。', 'submitBurst');
    addToggle(interactCard, '懸停顯示快速關閉鈕', '滑鼠移到雪脊上方時顯示迷你關閉按鈕。', 'showDismissButton');
  }

  function openSettingsPanel(sidebarEl) {
    const dialogRoot = sidebarEl.parentElement;
    if (!dialogRoot) return;
    const contentSibling = Array.from(dialogRoot.children).find(
      (el) => el !== sidebarEl && el.id !== SETTINGS_PANEL_ID
    );
    if (!contentSibling) return;

    if (!settingsPanelActive) {
      hiddenNativePanel = contentSibling;
      hiddenNativePanel.style.display = 'none';
    }

    let panel = document.getElementById(SETTINGS_PANEL_ID);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = SETTINGS_PANEL_ID;
      panel.style.cssText = 'flex:1 1 auto;min-width:0;overflow-y:auto;';
      dialogRoot.appendChild(panel);
    }

    settingsPanelActive = true;
    renderSettingsPanelBody();
  }

  function syncSettingsNavItem() {
    if (disposed || !config.injectSettingsPanel) {
      const stale = document.querySelector(`[data-testid="${SETTINGS_NAV_TESTID}"]`);
      if (stale) stale.remove();
      hideSettingsPanel();
      return;
    }

    const sidebar = document.querySelector('[data-testid="settings-sidebar"]');
    if (!sidebar) {
      if (settingsPanelActive) hideSettingsPanel();
      return;
    }

    if (sidebar.querySelector(`[data-testid="${SETTINGS_NAV_TESTID}"]`)) return;

    // Bind click on other native nav items to cleanly restore the native panel
    if (!sidebar.dataset.agHfListenerBound) {
      sidebar.dataset.agHfListenerBound = '1';
      sidebar.addEventListener(
        'click',
        (evt) => {
          const item = evt.target?.closest?.('[data-testid^="settings-nav-item-"]');
          if (item && item.getAttribute('data-testid') !== SETTINGS_NAV_TESTID) {
            hideSettingsPanel();
          }
        },
        true
      );
    }

    const templateBtn = sidebar.querySelector('[data-testid^="settings-nav-item-"]');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-testid', SETTINGS_NAV_TESTID);
    btn.style.cssText =
      'display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;border:none;border-radius:6px;background:transparent;color:inherit;cursor:pointer;font-size:13px;text-align:left;opacity:0.9;';
    btn.innerHTML =
      '<span aria-hidden="true" style="font-size:14px;line-height:1">❄</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Seasonal Frost</span><span style="font-size:10px;opacity:0.55">v1.0</span>';

    btn.addEventListener('click', (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      btn.style.background = 'rgba(148, 163, 184, 0.16)';
      btn.setAttribute('data-active', 'true');
      openSettingsPanel(sidebar);
    });

    if (templateBtn && templateBtn.parentElement) {
      templateBtn.parentElement.appendChild(btn);
    } else {
      sidebar.appendChild(btn);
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
      attributeFilter: ['class', 'data-theme', 'data-agy-theme']
    });
  }

  // Light periodic context percentage check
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
    triggerBurst(count = 24) {
      for (const entry of attachedMap.values()) {
        entry.controller.triggerBurst(count, false);
      }
    },
    getStats() {
      return {
        attachedCount: attachedMap.size,
        theme: config.theme,
        enabled: config.enabled
      };
    },
    destroy() {
      if (disposed) return;
      disposed = true;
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
      hideSettingsPanel();
      const nav = document.querySelector(`[data-testid="${SETTINGS_NAV_TESTID}"]`);
      if (nav) nav.remove();
      for (const entry of attachedMap.values()) {
        entry.controller.destroy();
      }
      attachedMap.clear();
      const style = document.getElementById(STYLE_ID);
      if (style) style.remove();
      delete globalScope[RUNTIME_KEY];
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
