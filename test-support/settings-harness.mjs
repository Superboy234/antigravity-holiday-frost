/**
 * Test harness for the injected "Seasonal Touches" settings tab (antigravity/runtime-bootstrap.js).
 *
 * It builds the settings dialog the way Antigravity 2.43.0 renders it (structure transcribed from the
 * renderer bundle: layout root > split root > [sidebar pane, content pane], and below 640 CSS px the
 * sidebar inside a drawer next to a hamburger button), and adds the few browser behaviours the shared
 * fake DOM does not model: a focus model in which a removed element loses focus, and keyboard activation.
 *
 * This file lives outside test/ on purpose: `node --test` treats every module under test/ as a test file.
 */
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.mjs';
import { injectRuntime, resetRuntime } from './runtime-loader.mjs';

const NAV_SECTIONS = [
  ['Preferences', ['General', 'Appearance']],
  ['Agent', ['Models']],
  ['System', ['Shortcuts']]
];

export const DOM_SYNC_DEBOUNCE_MS = 400; // the runtime debounces DOM rescans by 350 ms

export const NAV_BUTTON_ID = 'ag-hf-settings-nav-btn';
export const PANE_ID = 'ag-hf-settings-pane';

export function el(doc, tag, attrs = {}, ...kids) {
  const node = doc.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'class') node.className = value;
    else if (name === 'text') node.textContent = value;
    else node.setAttribute(name, value);
  }
  for (const kid of kids) {
    if (kid) node.appendChild(kid);
  }
  return node;
}

/**
 * Browsers move focus to <body> when the focused element leaves the document; the shared fake DOM keeps
 * `document.activeElement` as a plain property that still points at the removed node. Model the real
 * behaviour so focus-loss bugs are observable.
 */
function installFocusModel(env) {
  const doc = env.document;
  let focused = null;
  Object.defineProperty(doc, 'activeElement', {
    configurable: true,
    get() {
      return focused && focused.isConnected ? focused : doc.body;
    },
    set(node) {
      focused = node || null;
    }
  });
}

/** Install the fake DOM (with automatic mutation records) and tear the runtime down after the test. */
export function setupSettingsDom(t, options = {}) {
  const env = installFakeDom({ autoMutationRecords: true, ...options });
  installFocusModel(env);
  t.after(() => {
    resetRuntime();
    env.uninstall();
  });
  return env;
}

/**
 * Mount the settings dialog.
 *
 *  - `narrow`: the < 640 px layout (settingsNavigation.modalFullScreen). The sidebar is not the first split
 *    pane any more; it is rendered inside a drawer that only exists while the drawer is open.
 *  - `drawerOpen`: initial drawer state of the narrow layout.
 *  - `heading`: render the optional <h1> above the first section.
 *  - `search`: render the sidebar search box (feature settingsSearch).
 *  - `sash`: render the resize sash between the two split panes.
 *  - `splitRootHook` / `scrollerHook`: drop the stable data attributes, as an older build without them.
 *
 * The returned handle exposes the interesting nodes plus `openDrawer()` / `closeDrawer()`, `typeSearch()`
 * and `currentScreen()`. Native navigation is simulated the way the app does it: the chosen nav button gets
 * aria-current="page", the search query is cleared, and in the narrow layout the drawer closes. While a query
 * is present the nav sections are not rendered at all; "Provide Feedback" at the bottom always is.
 */
export function mountSettingsDialog(
  env,
  { narrow = false, drawerOpen = true, heading = null, search = false, sash = false, splitRootHook = true, scrollerHook = true } = {}
) {
  const doc = env.document;
  const ui = { narrow, nav: {}, sidebar: null, searchInput: null, searchClear: null, searchResult: null, navGroup: null, feedback: null };
  let screen = 'General';
  let drawerNodes = null;

  const navigate = (name) => {
    const changed = screen !== name;
    screen = name;
    for (const [key, button] of Object.entries(ui.nav)) {
      if (key === name) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    ui.typeSearch('');
    // The drawer's open state is keyed by the navigation state, so it closes when the screen changes.
    if (narrow && changed) ui.closeDrawer();
  };

  const navItem = (name) => {
    const button = el(doc, 'button', { type: 'button', 'data-testid': `settings-nav-item-${name}`, text: name });
    if (name === screen) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => navigate(name));
    ui.nav[name] = button;
    return el(doc, 'div', { class: 'relative group/nav-item mx-2' }, button);
  };
  let sectionNodes = [];
  const mountSections = () => {
    sectionNodes = heading === null ? [] : [el(doc, 'div', { class: 'px-4 pb-1' }, el(doc, 'h1', { text: heading }))];
    ui.navGroup = null;
    for (const [title, names] of NAV_SECTIONS) {
      const group = el(doc, 'div', { class: 'flex flex-col gap-0.5' }, ...names.map(navItem));
      ui.navGroup ??= group;
      sectionNodes.push(el(doc, 'div', { class: 'px-4 pb-0.5 pt-4' }, el(doc, 'h2', { text: title })), group);
    }
    for (const node of sectionNodes) ui.list.insertBefore(node, ui.spacer);
  };
  /** The user edits the search box: a query replaces the nav sections by results, an empty box restores them. */
  ui.typeSearch = (query) => {
    if (!ui.searchInput) return;
    const had = Boolean(ui.searchInput.value);
    ui.searchInput.value = query;
    if (Boolean(query) === had) return;
    if (query) {
      for (const node of sectionNodes) node.remove();
      ui.searchResult = el(doc, 'li', { role: 'option', 'aria-selected': 'true', text: 'Appearance' });
      ui.searchResult.addEventListener('click', () => navigate('Appearance'));
      ui.searchResults.appendChild(ui.searchResult);
    } else {
      ui.searchResult.remove();
      ui.searchResult = null;
      mountSections();
    }
  };

  const buildSidebar = () => {
    let searchBox = null;
    if (search) {
      ui.searchInput = el(doc, 'input', {
        type: 'text',
        role: 'combobox',
        'data-settings-search': 'true',
        'data-testid': 'settings-search-input'
      });
      ui.searchClear = el(doc, 'button', { type: 'button', 'aria-label': 'Clear search' });
      ui.searchClear.addEventListener('click', () => ui.typeSearch(''));
      ui.searchResults = el(doc, 'ul', { role: 'listbox', 'data-testid': 'settings-search-results' });
      ui.searchInput.addEventListener('keydown', (ev) => {
        // The app ignores Enter while an IME composition is active and when there is no result.
        if (ev.key === 'Enter' && !ev.isComposing && ui.searchResult) navigate('Appearance');
      });
      searchBox = el(
        doc,
        'div',
        { class: 'flex flex-col gap-1' },
        el(
          doc,
          'div',
          { class: 'sticky top-0 bg-sidebar px-2 pt-3 pb-1' },
          el(doc, 'div', { class: 'agy-field focus-within-ring relative flex items-center h-8' }, ui.searchInput, ui.searchClear)
        ),
        ui.searchResults
      );
    }
    ui.spacer = el(doc, 'div', { class: 'flex-1' });
    ui.feedback = navItem('Provide Feedback');
    ui.list = el(doc, 'div', { class: 'flex-1 flex flex-col gap-1 pb-3 overflow-y-auto' }, searchBox, ui.spacer, ui.feedback);
    mountSections();
    ui.sidebar = el(
      doc,
      'div',
      { 'data-testid': 'settings-sidebar', class: 'h-full w-full flex flex-col bg-sidebar' },
      ui.list
    );
    return ui.sidebar;
  };

  // Content side: second split pane > wrapper > scroller.
  ui.scroller = el(doc, 'div', scrollerHook ? { 'data-testid': 'settings-main-scroller', class: 'flex w-full h-full overflow-auto min-h-0' } : { class: 'flex w-full h-full overflow-auto min-h-0' });
  ui.wrapper = el(doc, 'div', { class: 'relative w-full h-full min-h-0 flex-grow flex flex-col' }, ui.scroller);
  ui.content = el(doc, 'div', {}, ui.wrapper);
  ui.firstPaneInner = el(doc, 'div', { class: 'h-full w-full' });
  ui.firstPane = el(doc, 'div', { class: 'flex' }, ui.firstPaneInner);
  ui.sash = sash ? el(doc, 'div', { 'data-split-sash': 'true', class: 'flex-shrink-0 relative z-30 bg-border w-[1px] h-full' }) : null;
  const splitAttrs = { class: 'relative flex w-full h-full outline-none' };
  if (splitRootHook) splitAttrs['data-split-root'] = 'true';
  ui.splitRoot = el(doc, 'div', splitAttrs, ui.firstPane, ui.sash, ui.content);

  ui.layoutRoot = el(doc, 'div', { class: 'relative w-full h-full flex flex-col overflow-hidden' });
  ui.menuButton = null;
  ui.menuIcon = null;
  if (narrow) {
    ui.menuIcon = el(doc, 'span', { class: 'material-icon', text: 'menu' });
    ui.menuButton = el(doc, 'button', { 'aria-label': 'Menu', class: 'absolute top-2 left-4 z-30 p-1.5 rounded-md' }, ui.menuIcon);
    ui.menuButton.addEventListener('click', () => ui.openDrawer());
    ui.layoutRoot.append(el(doc, 'div', { class: 'h-12 w-full bg-background flex items-center px-16 shrink-0 z-20' }), ui.menuButton);
  } else {
    ui.firstPaneInner.appendChild(buildSidebar());
  }
  ui.splitHost = el(doc, 'div', { class: 'flex-1 min-h-0 w-full relative' }, ui.splitRoot);
  ui.layoutRoot.appendChild(ui.splitHost);
  ui.dialog = el(
    doc,
    'div',
    { role: 'dialog', class: 'agy-dialog w-full h-full overflow-hidden flex flex-col relative settings-modal-container' },
    el(doc, 'div', { class: 'flex-1 overflow-hidden min-h-0' }, ui.layoutRoot)
  );

  ui.openDrawer = () => {
    if (!narrow || drawerNodes) return;
    const backdrop = el(doc, 'div', { class: 'absolute inset-0 bg-black/45 z-40' });
    backdrop.addEventListener('click', () => ui.closeDrawer());
    const drawer = el(
      doc,
      'div',
      { class: 'surface-opaque absolute left-0 top-0 bottom-0 w-[240px] bg-sidebar z-50 shadow-2xl flex flex-col' },
      el(doc, 'div', { class: 'flex justify-end items-center px-4 py-2' }, el(doc, 'button', { class: 'p-1 rounded' })),
      el(doc, 'div', { class: 'flex-1 overflow-hidden min-h-0' }, buildSidebar()) // React mounts a fresh sidebar each time
    );
    drawerNodes = [backdrop, drawer];
    ui.layoutRoot.insertBefore(backdrop, ui.splitHost);
    ui.layoutRoot.insertBefore(drawer, ui.splitHost);
  };
  ui.closeDrawer = () => {
    if (!drawerNodes) return;
    for (const node of drawerNodes) node.remove();
    drawerNodes = null;
    ui.sidebar = null;
  };
  ui.currentScreen = () => screen;

  if (narrow && drawerOpen) ui.openDrawer();
  doc.body.appendChild(ui.dialog);
  return ui;
}

/** Fake DOM + settings dialog + injected runtime, settled so the nav entry is in place. */
export function bootSettings(t, { dialog = {}, runtime = {}, dom = {} } = {}) {
  const env = setupSettingsDom(t, dom);
  const ui = mountSettingsDialog(env, dialog);
  const rt = injectRuntime(runtime);
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  return { env, ui, runtime: rt };
}

export const navButton = (env) => env.document.getElementById(NAV_BUTTON_ID);
export const pane = (env) => env.document.getElementById(PANE_ID);

/** Same node? (assert.equal would try to print the whole cyclic fake DOM on failure and run out of memory.) */
export function assertSameNode(actual, expected, message) {
  const name = (node) => (node ? `<${node.tagName} id="${node.id}" class="${node.className}">` : String(node));
  assert.ok(actual === expected, `${message || 'same node'}: got ${name(actual)}, expected ${name(expected)}`);
}

/** Click the plugin's own sidebar entry and let the runtime settle. */
export function openPluginTab(env) {
  const button = navButton(env);
  if (!button) throw new Error('settings-harness: the plugin nav entry is not mounted');
  button.click();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
}

/** Keyboard event on the element (bubbles, like the real one). */
export function pressKey(target, key, extra = {}) {
  target.dispatchEvent({ type: 'keydown', key, bubbles: true, ...extra });
}

/** Open the tab and expand the active theme card so the level-2 drawer (tabs + rows) is rendered. */
export function openDrawerOfActiveTheme(env) {
  openPluginTab(env);
  pane(env)
    .querySelectorAll('.ag-hf-target-card')
    .find((card) => card.getAttribute('data-active') === 'true')
    .click();
}

export function buttonByText(env, text) {
  return pane(env).querySelectorAll('button').find((b) => b.textContent === text) || null;
}

export function rowByLabel(env, label) {
  return pane(env).querySelectorAll('.ag-hf-row').find((row) => row.querySelector('.ag-hf-label')?.textContent === label) || null;
}

/** Enter / Space on a focused button: the browser synthesizes a click. */
export function activateWithKeyboard(button) {
  button.focus();
  button.click();
}

/** Space on a focused checkbox: the state flips and 'change' fires. */
export function toggleWithKeyboard(input) {
  input.focus();
  input.checked = !input.checked;
  input.dispatchEvent({ type: 'change', bubbles: true });
}

/** Pick another option of a <select> the way the user does (value changes, then 'change' fires). */
export function chooseOption(select, value) {
  select.focus();
  select.value = value;
  select.dispatchEvent({ type: 'change', bubbles: true });
}

/** Accessible name: aria-labelledby, then aria-label, then the element's own text. */
export function accessibleName(env, control) {
  const byId = textOfIds(env, control.getAttribute('aria-labelledby'));
  return byId || (control.getAttribute('aria-label') || '').trim() || control.textContent.trim();
}

/** Accessible description (aria-describedby), or '' when there is none. */
export function accessibleDescription(env, control) {
  return textOfIds(env, control.getAttribute('aria-describedby'));
}

function textOfIds(env, ids) {
  return (ids || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => env.document.getElementById(id)?.textContent || '')
    .join(' ')
    .trim();
}
