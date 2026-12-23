/**
 * Runs userscript/holiday-frost.user.js inside the fake DOM from fake-dom.mjs the way a userscript manager
 * does once its @require has loaded: the engine global is already on `window`, then the script body is
 * evaluated as a classic script in the page realm. Call installFakeDom() first.
 *
 * Lives outside test/ because `node --test` treats every module under a test/ directory as a test file.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const USERSCRIPT_PATH = fileURLToPath(new URL('../userscript/holiday-frost.user.js', import.meta.url));
export const USERSCRIPT_SOURCE = fs.readFileSync(USERSCRIPT_PATH, 'utf8');
/** The `// ==UserScript==` metadata block, without the closing marker. */
export const USERSCRIPT_HEADER = USERSCRIPT_SOURCE.slice(0, USERSCRIPT_SOURCE.indexOf('// ==/UserScript=='));
export const STORAGE_KEY = 'ag_holiday_frost_userscript_v1';
/** Longer than the userscript's 350 ms rescan debounce: one `env.settle(SYNC_SETTLE_MS)` lets a rescan land. */
export const SYNC_SETTLE_MS = 400;

const NATIVE_FROST = '[data-testid="holiday-frost-overlay"]';
const NATIVE_SNOW = '[data-testid="holiday-snow-overlay"]';
/** First entry of the userscript's candidate list: it is queried exactly once per rescan. */
const FIRST_CANDIDATE_SELECTOR = '.surface-composer-card';

let compiled = null;

/** Evaluate the userscript once. `core` defaults to the real engine (import '../src/engine-core.js' first). */
export function runUserscript(env, { core = globalThis.__AG_HOLIDAY_FROST_CORE__ } = {}) {
  env.window.__AG_HOLIDAY_FROST_CORE__ = core;
  compiled ??= new vm.Script(USERSCRIPT_SOURCE, { filename: USERSCRIPT_PATH });
  compiled.runInThisContext();
}

/** Wrap the engine so a test can see every attach call, its config updates and whether it was destroyed. */
export function spyOnAttach(core = globalThis.__AG_HOLIDAY_FROST_CORE__) {
  const calls = [];
  const spied = {
    ...core,
    attachHolidayFrost(options) {
      const ctrl = core.attachHolidayFrost(options);
      const call = { options, updates: [], destroyed: 0 };
      calls.push(call);
      return {
        ...ctrl,
        updateConfig(next) {
          call.updates.push(next);
          ctrl.updateConfig(next);
        },
        destroy() {
          call.destroyed++;
          ctrl.destroy();
        }
      };
    }
  };
  return { core: spied, calls };
}

/** The userscript's fixed-position theme button(s) currently in <body>. */
export function floatingButtons(env) {
  return env.document.body.children.filter((el) => el.tagName === 'BUTTON' && el.style.position === 'fixed');
}

/** How many plugin layers one composer carries, and whether the user would see them. */
export function layerState({ outer, card }) {
  const snow = outer.querySelectorAll('[data-ag-hf-role="snow"]');
  const frost = card.querySelectorAll('[data-ag-hf-role="frost"]');
  return {
    snowLayers: snow.length,
    frostLayers: frost.length,
    snowVisible: snow.some((el) => el.style.display !== 'none'),
    frostVisible: frost.some((el) => el.style.display !== 'none')
  };
}

/** Count document-wide composer scans from now on (one per rescan the userscript performs). */
export function countRescans(env) {
  const counter = { passes: 0 };
  const original = env.document.querySelectorAll;
  env.document.querySelectorAll = (selector) => {
    if (selector === FIRST_CANDIDATE_SELECTOR) counter.passes++;
    return original(selector);
  };
  return counter;
}

/** Mount / unmount the two overlay nodes the host app renders for its own Seasonal Touches. */
export function setNativeOverlay(env, { outer, card }, mounted) {
  for (const node of [...outer.querySelectorAll(NATIVE_SNOW), ...card.querySelectorAll(NATIVE_FROST)]) node.remove();
  if (!mounted) return [];
  const frost = env.document.createElement('div');
  frost.setAttribute('data-testid', 'holiday-frost-overlay');
  const snow = env.document.createElement('div');
  snow.setAttribute('data-testid', 'holiday-snow-overlay');
  card.appendChild(frost);
  outer.appendChild(snow);
  return [frost, snow];
}

/** Replace the editor node inside a persisting card, as an SPA does when it re-mounts its editor. */
export function remountEditor(env, composer) {
  let next;
  if (composer.newEditor) {
    next = composer.newEditor();
  } else {
    next = env.document.createElement('div');
    next.setAttribute('contenteditable', 'true');
  }
  composer.input.remove();
  (composer.editorParent || composer.card).appendChild(next);
  return next;
}

/**
 * Composer subtrees for the userscript's other candidates ('chatgpt', 'claude', 'gemini'), attached to <body>.
 * They are built from the selectors in the script's candidate list, not captured from the live sites, so they
 * only prove that each candidate path still works end to end. `root` is the node to remove to unmount it.
 */
export function createSiteComposer(env, site) {
  const make = (tag, attrs = {}, children = []) => {
    const node = env.document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
      if (name === 'class') node.className = value;
      else if (name === 'id') node.id = value;
      else node.setAttribute(name, value);
    }
    node.clientWidth = 600;
    node.clientHeight = 110;
    for (const child of children) node.appendChild(child);
    return node;
  };

  let composer;
  if (site === 'chatgpt') {
    const newEditor = () => make('div', { id: 'prompt-textarea', class: 'ProseMirror', contenteditable: 'true' });
    const input = newEditor();
    const card = make('div', { 'data-type': 'unified-composer' }, [input]);
    composer = { outer: card, card, input, root: make('form', {}, [card]), newEditor };
  } else if (site === 'claude') {
    const newEditor = () => make('div', { class: 'ProseMirror', contenteditable: 'true' });
    const input = newEditor();
    const card = make('fieldset', {}, [input]);
    composer = { outer: card, card, input, root: card, newEditor };
  } else if (site === 'gemini') {
    const newEditor = () => make('div', { contenteditable: 'true' });
    const input = newEditor();
    const editorParent = make('rich-textarea', {}, [input]);
    const card = make('div', { class: 'input-area-container' }, [editorParent]);
    composer = { outer: card, card, input, root: card, newEditor, editorParent };
  } else {
    throw new Error(`createSiteComposer: unknown site "${site}"`);
  }
  env.document.body.appendChild(composer.root);
  return composer;
}

/**
 * Antigravity's collapsed floating composer pill, attached to <body>: a `.surface-composer` whose card only
 * holds the button that expands it (shape taken from audit finding engine-lifecycle-5, app 2.43.0).
 */
export function createCollapsedPill(env) {
  const outer = env.document.createElement('div');
  outer.className = 'agy-floating-composer-pill surface-composer';
  outer.setAttribute('data-testid', 'aux-pane-floating-composer');
  outer.setAttribute('data-mode', 'collapsed');
  const card = env.document.createElement('div');
  card.className = 'surface-composer-card';
  card.appendChild(env.document.createElement('button'));
  outer.appendChild(card);
  env.document.body.appendChild(outer);
  return { outer, card };
}
