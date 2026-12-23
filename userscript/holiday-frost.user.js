// ==UserScript==
// @name         Antigravity Holiday Frost (Universal Web Composer)
// @namespace    https://github.com/Superboy234/antigravity-holiday-frost
// @version      1.0.0
// @description  Bring clean-room seasonal frost crystals and interactive falling snow ridges to AI chat composers.
// @author       Superboy234
// @license      MIT
// @match        https://chatgpt.com/*
// @match        https://claude.ai/*
// @match        https://gemini.google.com/*
// @match        http://127.0.0.1:*/*
// @match        http://localhost:*/*
// @noframes
// @require      https://raw.githubusercontent.com/Superboy234/antigravity-holiday-frost/main/src/engine-core.js
// @grant        none
// ==/UserScript==

(function initHolidayFrostUserscript() {
  'use strict';

  const CORE = window.__AG_HOLIDAY_FROST_CORE__;
  if (!CORE) return;

  const STORAGE_KEY = 'ag_holiday_frost_userscript_v1';
  const INSTANCE_KEY = '__AG_HOLIDAY_FROST_USERSCRIPT__';
  const THEMES = Object.keys(CORE.THEMES);

  // A second copy of this script in the same page (installed twice, re-injected by the manager, pasted into
  // the console) would put a second button and a second pair of layers on every composer. The newest copy
  // takes over instead: it first asks the one that is running to clean up after itself.
  const previous = window[INSTANCE_KEY];
  if (previous && typeof previous.destroy === 'function') {
    try {
      previous.destroy();
    } catch {}
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return CORE.normalizeConfig(JSON.parse(raw));
    } catch {}
    return CORE.normalizeConfig(CORE.DEFAULT_CONFIG);
  }

  let cfg = loadConfig();
  // card element -> { ctrl, outer, input }: the controller plus the nodes it was attached to
  const attached = new Map();

  function saveConfig(partial) {
    cfg = CORE.normalizeConfig({ ...cfg, ...(partial || {}) });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {}
    for (const entry of attached.values()) {
      entry.ctrl.updateConfig(cfg);
    }
  }

  // Antigravity's collapsed floating pill reuses the composer classes for a button that opens the composer.
  // It has no editor of its own and the official effect never decorates it (same rule as the in-app runtime).
  const NON_COMPOSER_SELECTOR =
    '.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]';

  function findWebComposers() {
    const candidates = [
      // Antigravity Web / Electron
      { card: '.surface-composer-card', outer: '.surface-composer', input: '[contenteditable="true"], textarea' },
      // ChatGPT
      { card: 'form [data-type="unified-composer"]', outer: 'form [data-type="unified-composer"]', input: '#prompt-textarea' },
      // Claude
      { card: 'fieldset [data-testid="chat-input-ssr"], fieldset', outer: 'fieldset', input: '.ProseMirror[contenteditable="true"]' },
      // Gemini Web
      { card: '.input-area-container', outer: '.input-area-container', input: 'rich-textarea [contenteditable="true"]' }
    ];

    const found = [];
    for (const spec of candidates) {
      const cards = document.querySelectorAll(spec.card);
      for (const card of cards) {
        if (card.closest(NON_COMPOSER_SELECTOR)) continue;
        // The editor has to be inside the card: a selector such as `fieldset` also matches unrelated page
        // elements, and those must not be decorated on the strength of an editor somewhere else.
        const input = card.querySelector(spec.input);
        if (!input) continue;
        const outer = card.closest(spec.outer) || card.parentElement || card;
        if (!found.some((x) => x.card === card)) {
          found.push({ outer, card, input });
        }
      }
      if (found.length > 0) break;
    }
    return found;
  }

  // nativeBehavior 'yield' (the default): a composer that is currently showing Antigravity's own Seasonal
  // Touches overlays is left to them, untouched, so the two effects never stack. This is re-evaluated on
  // every rescan: once the native effect is gone (its official window ended, or it was switched off) the
  // composer is decorated here, and it is released again if the native effect comes back.
  const NATIVE_OVERLAY_SELECTOR = '[data-testid="holiday-frost-overlay"],[data-testid="holiday-snow-overlay"]';

  function yieldsToNative(outer) {
    if (cfg.nativeBehavior !== 'yield') return false;
    const overlays = outer.querySelectorAll(NATIVE_OVERLAY_SELECTOR);
    for (let i = 0; i < overlays.length; i++) {
      const style = window.getComputedStyle(overlays[i]);
      if (style.display !== 'none' && style.visibility !== 'hidden') return true;
    }
    return false;
  }

  function sync() {
    const targets = findWebComposers().filter((t) => !yieldsToNative(t.outer));
    const activeCards = new Set(targets.map((t) => t.card));

    for (const [card, entry] of attached.entries()) {
      if (!activeCards.has(card) || !card.isConnected) {
        entry.ctrl.destroy();
        attached.delete(card);
      }
    }

    for (const { outer, card, input } of targets) {
      const entry = attached.get(card);
      if (entry) {
        if (entry.input === input && entry.outer === outer) continue;
        // The page re-mounted the editor inside a card that stayed (or moved the card): the engine is still
        // listening for typing on the detached editor and drawing into the old container. Start over.
        entry.ctrl.destroy();
        attached.delete(card);
      }
      const ctrl = CORE.attachHolidayFrost({
        outerEl: outer,
        cardEl: card,
        inputEl: input,
        config: cfg,
        onDismiss: () => saveConfig({ enabled: false }),
        onOpenSettings: () => {
          const nextIdx = (THEMES.indexOf(cfg.theme) + 1) % THEMES.length;
          saveConfig({ theme: THEMES[nextIdx], enabled: true });
        }
      });
      attached.set(card, { ctrl, outer, input });
    }

    syncFab();
  }

  // Minimal floating button to cycle seasonal themes / toggle on web pages.
  // It is only in the page while at least one composer is decorated: the @match list also covers every
  // localhost page, and most of those have nothing to decorate. A disabled effect keeps its controller
  // attached, so the button stays around for Shift+Click to switch the effect back on.
  let fab = null;

  const onFabEnter = () => {
    fab.style.opacity = '1';
  };
  const onFabLeave = () => {
    fab.style.opacity = '0.55';
  };
  const onFabClick = (evt) => {
    if (evt.shiftKey) {
      saveConfig({ enabled: !cfg.enabled });
      return;
    }
    const nextIdx = (THEMES.indexOf(cfg.theme) + 1) % THEMES.length;
    saveConfig({ theme: THEMES[nextIdx], enabled: true });
  };

  function createFab() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '❄';
    btn.title = 'Holiday Frost: Click to cycle theme · Shift+Click to toggle';
    btn.style.cssText = [
      'position:fixed',
      'right:14px',
      'bottom:14px',
      'z-index:2147483000',
      'width:30px',
      'height:30px',
      'border-radius:999px',
      'border:1px solid rgba(148,163,184,0.35)',
      'background:rgba(15,23,42,0.75)',
      'color:#e0f2fe',
      'cursor:pointer',
      'font-size:14px',
      'backdrop-filter:blur(8px)',
      'opacity:0.55',
      'transition:opacity 150ms ease'
    ].join(';');
    btn.addEventListener('mouseenter', onFabEnter);
    btn.addEventListener('mouseleave', onFabLeave);
    btn.addEventListener('click', onFabClick);
    return btn;
  }

  function syncFab() {
    if (attached.size === 0) {
      if (fab) fab.remove();
      return;
    }
    if (!fab) fab = createFab();
    const body = document.body;
    if (body && fab.parentNode !== body) body.appendChild(fab);
  }

  function destroyFab() {
    if (!fab) return;
    fab.removeEventListener('mouseenter', onFabEnter);
    fab.removeEventListener('mouseleave', onFabLeave);
    fab.removeEventListener('click', onFabClick);
    fab.remove();
    fab = null;
  }

  // A chat page mutates its DOM many times per second while an answer streams in, mostly with text nodes.
  // A composer can only appear, disappear or change when elements are added or removed, so only those
  // batches schedule a rescan, and a burst of them is coalesced into one (same policy as the in-app runtime).
  const SYNC_DEBOUNCE_MS = 350;
  let syncTimer = null;

  function hasElementMutation(mutations) {
    for (let i = 0; i < mutations.length; i++) {
      const added = mutations[i].addedNodes;
      for (let j = 0; j < added.length; j++) {
        if (added[j].nodeType === 1) return true;
      }
      const removed = mutations[i].removedNodes;
      for (let j = 0; j < removed.length; j++) {
        if (removed[j].nodeType === 1) return true;
      }
    }
    return false;
  }

  function scheduleSync(mutations) {
    if (disposed || syncTimer !== null || !hasElementMutation(mutations)) return;
    syncTimer = window.setTimeout(() => {
      syncTimer = null;
      sync();
    }, SYNC_DEBOUNCE_MS);
  }

  let observer = null;
  let disposed = false;

  const instance = {
    destroy() {
      if (disposed) return;
      disposed = true;
      if (observer) observer.disconnect();
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
        syncTimer = null;
      }
      for (const entry of attached.values()) {
        entry.ctrl.destroy();
      }
      attached.clear();
      destroyFab();
      if (window[INSTANCE_KEY] === instance) delete window[INSTANCE_KEY];
    }
  };
  window[INSTANCE_KEY] = instance;

  sync();
  observer = new MutationObserver(scheduleSync);
  observer.observe(document.body, { childList: true, subtree: true });
})();
