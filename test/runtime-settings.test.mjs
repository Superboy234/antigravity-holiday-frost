import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOM_SYNC_DEBOUNCE_MS,
  accessibleDescription,
  accessibleName,
  activateWithKeyboard,
  assertSameNode,
  bootSettings,
  buttonByText,
  chooseOption,
  el,
  mountSettingsDialog,
  navButton,
  openDrawerOfActiveTheme,
  openPluginTab,
  pane,
  pressKey,
  rowByLabel,
  setupSettingsDom,
  toggleWithKeyboard
} from '../test-support/settings-harness.mjs';
import { injectRuntime } from '../test-support/runtime-loader.mjs';

// ---------------------------------------------------------------------------------------------------
// Where the panel is mounted (desktop layout, resizable split, narrow drawer layout)
// ---------------------------------------------------------------------------------------------------

function assertPanelInContentPane(env, ui) {
  const panel = pane(env);
  assert.ok(panel && panel.querySelector('.ag-hf-target-card'), 'panel is rendered');
  assertSameNode(panel.parentNode, ui.content, "panel lives in the split root's content pane");
  assert.equal(ui.content.getAttribute('data-ag-hf-right-pane'), '1');
  assert.equal(
    env.document.querySelectorAll('[data-ag-hf-right-pane]').length,
    1,
    'exactly one element is marked as the content pane'
  );
}

test('desktop layout: the panel is mounted into the content pane of the settings split', (t) => {
  const { env, ui } = bootSettings(t);
  assert.ok(navButton(env), 'nav entry is injected into the sidebar');
  assertSameNode(navButton(env).parentNode.parentNode, ui.navGroup, 'next to the native nav items');
  openPluginTab(env);
  assertPanelInContentPane(env, ui);
  assert.equal(ui.dialog.getAttribute('data-ag-hf-settings-open'), '1');
});

test('desktop layout with a resize sash: the panel goes into the content pane, not into the sash', (t) => {
  const { env, ui } = bootSettings(t, { dialog: { sash: true } });
  openPluginTab(env);
  assert.equal(ui.sash.children.length, 0, 'the sash stays empty');
  assert.equal(ui.sash.hasAttribute('data-ag-hf-right-pane'), false);
  assertPanelInContentPane(env, ui);
});

test('narrow layout (< 640 px, drawer open): the hamburger button is never used as the content pane', (t) => {
  const { env, ui } = bootSettings(t, { dialog: { narrow: true } });
  assert.ok(navButton(env), 'nav entry is injected into the drawer sidebar');
  openPluginTab(env);

  assert.equal(ui.menuButton.hasAttribute('data-ag-hf-right-pane'), false, 'the menu button is not treated as the content pane');
  assert.ok(ui.menuButton.children.length === 1 && ui.menuButton.children[0] === ui.menuIcon, 'the menu button keeps exactly its own icon');
  assert.equal(ui.menuButton.contains(pane(env)), false, 'the panel is not rendered inside a <button>');
  assertPanelInContentPane(env, ui);
});

test('narrow layout: an open panel survives closing the drawer, and the re-opened drawer still controls it', (t) => {
  const { env, ui, runtime } = bootSettings(t, { dialog: { narrow: true } });
  openPluginTab(env);

  ui.closeDrawer(); // the user dismisses the drawer to look at the panel; the sidebar unmounts with it
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assertSameNode(env.document.querySelector('[data-testid="settings-sidebar"]'), null);
  assertPanelInContentPane(env, ui);
  assert.equal(ui.dialog.getAttribute('data-ag-hf-settings-open'), '1', 'tab is still open');
  assert.equal(runtime.getUiState().settingsTabOpen, true);

  ui.menuButton.click(); // hamburger: a fresh sidebar mounts inside a fresh drawer
  // No settle on purpose: a user can click a native item before the debounced rescan has run.
  assert.equal(ui.currentScreen(), 'General');
  ui.nav.Appearance.click();
  assert.equal(ui.currentScreen(), 'Appearance');
  assert.equal(ui.dialog.hasAttribute('data-ag-hf-settings-open'), false, 'native navigation closes the plugin tab');
  assert.equal(runtime.getUiState().settingsTabOpen, false);

  ui.openDrawer();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.ok(navButton(env), 'the nav entry is injected again into the re-mounted sidebar');
  assertSameNode(navButton(env).parentNode.parentNode, ui.navGroup);
  openPluginTab(env);
  assertPanelInContentPane(env, ui);
});

test('narrow layout: closing the settings dialog while the drawer is closed tears the panel down', (t) => {
  const { env, ui, runtime } = bootSettings(t, { dialog: { narrow: true } });
  openPluginTab(env);
  ui.closeDrawer();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(runtime.getUiState().settingsTabOpen, true);

  ui.dialog.remove();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(runtime.getUiState().settingsTabOpen, false);
  assertSameNode(pane(env), null);

  runtime.destroy();
  assert.equal(ui.dialog.listenerCount(), 0, 'no listener is left on the detached dialog');
  assert.equal(env.activeObservers().length, 0);
});

for (const dialog of [{}, { sash: true }, { narrow: true }]) {
  test(`without the data-split-root and scroller hooks the content pane is found by structure ${JSON.stringify(dialog)}`, (t) => {
    const { env, ui } = bootSettings(t, { dialog: { ...dialog, splitRootHook: false, scrollerHook: false } });
    openPluginTab(env);
    // In the narrow layout the first level that holds more than the drawer is the layout root.
    assertSameNode(pane(env).parentNode, dialog.narrow ? ui.splitHost : ui.content);
    if (ui.menuButton) assert.equal(ui.menuButton.children.length, 1, 'the menu button keeps only its icon');
    if (ui.sash) assert.equal(ui.sash.children.length, 0, 'the sash stays empty');
  });
}

test('a dialog without a content pane gets no nav entry and no panel', (t) => {
  const env = setupSettingsDom(t);
  const ui = mountSettingsDialog(env, { splitRootHook: false, scrollerHook: false });
  ui.content.remove();
  injectRuntime();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assertSameNode(navButton(env), null, 'no nav entry that could not show anything');
  assertSameNode(pane(env), null);
  assert.equal(env.document.querySelectorAll('[data-ag-hf-right-pane]').length, 0);
});

for (const pauseMs of [DOM_SYNC_DEBOUNCE_MS, 0]) {
  test(`settings closed and re-opened after ${pauseMs} ms start on the native page with one entry and one panel`, (t) => {
    const { env, ui, runtime } = bootSettings(t);
    openPluginTab(env);
    ui.dialog.remove();
    env.settle(pauseMs); // 0: re-opened before the debounced rescan noticed that the dialog was gone
    const next = mountSettingsDialog(env);
    env.settle(DOM_SYNC_DEBOUNCE_MS);

    assert.equal(ui.dialog.listenerCount(), 0, 'nothing is left on the old dialog');
    assert.equal(runtime.getUiState().settingsTabOpen, false);
    assert.equal(next.dialog.hasAttribute('data-ag-hf-settings-open'), false, 'the native page is shown first');
    assert.equal(env.document.querySelectorAll('#ag-hf-settings-nav-btn').length, 1);
    assert.equal(env.document.querySelectorAll('#ag-hf-settings-pane').length, 1);
    openPluginTab(env);
    assertPanelInContentPane(env, next);
  });
}

for (const narrow of [false, true]) {
  test(`a hot reload re-opens the panel (${narrow ? 'narrow layout, drawer closed' : 'desktop layout'})`, (t) => {
    const { env, ui } = bootSettings(t, { dialog: { narrow } });
    openPluginTab(env);
    ui.closeDrawer();
    env.settle(DOM_SYNC_DEBOUNCE_MS);
    injectRuntime();
    env.settle(DOM_SYNC_DEBOUNCE_MS);
    assertPanelInContentPane(env, ui);
    assert.equal(ui.dialog.getAttribute('data-ag-hf-settings-open'), '1');
  });
}

// ---------------------------------------------------------------------------------------------------
// Where the nav entry goes in a sidebar that has headings, a search box and other plugins' entries
// ---------------------------------------------------------------------------------------------------

function assertOneEntryInFirstGroup(env, ui) {
  assert.equal(env.document.querySelectorAll('#ag-hf-settings-nav-btn').length, 1, 'exactly one nav entry');
  assertSameNode(navButton(env).parentNode.parentNode, ui.navGroup, 'entry sits in the first nav group');
}

for (const heading of [null, 'Settings']) {
  test(`the nav entry joins the first group of nav items, never a heading (${heading ? 'with' : 'without'} <h1>)`, (t) => {
    const { env, ui } = bootSettings(t, { dialog: { heading } });
    assertOneEntryInFirstGroup(env, ui);
    for (const h of [...ui.list.querySelectorAll('h1'), ...ui.list.querySelectorAll('h2')]) {
      assert.equal(h.parentNode.children.length, 1, 'heading blocks are left alone');
    }
  });
}

test('while the search box has text there is no nav entry; it comes back with the navigation', (t) => {
  const { env, ui, runtime } = bootSettings(t, { dialog: { search: true } });
  openPluginTab(env);
  for (let round = 0; round < 2; round++) {
    const listLength = ui.list.children.length;
    ui.typeSearch('theme');
    env.settle(DOM_SYNC_DEBOUNCE_MS);
    assertSameNode(navButton(env), null, 'no entry while searching');
    assert.equal(ui.feedback.children.length, 1, 'the "Provide Feedback" item, which stays, is not used as a group');
    assert.equal(ui.spacer.children.length, 0, 'neither is the spacer');
    assert.equal(runtime.getUiState().settingsTabOpen, true, 'typing alone does not leave the open tab');
    assertPanelInContentPane(env, ui);

    ui.typeSearch('');
    env.settle(DOM_SYNC_DEBOUNCE_MS);
    assertOneEntryInFirstGroup(env, ui);
    assert.equal(ui.list.children.length, listLength);
  }
});

test('entries of other plugins in the same group are left alone, whoever comes first', (t) => {
  const { env, ui } = bootSettings(t);
  const doc = env.document;
  const divider = el(doc, 'div', { id: 'ag-settings-nav-divider' });
  const otherButton = el(doc, 'button', { type: 'button', 'data-testid': 'settings-nav-item-Other' });
  const other = el(doc, 'div', { id: 'other-plugin-wrap' }, otherButton);
  ui.navGroup.append(divider, other); // injected after ours
  const order = ui.navGroup.children.slice();
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  const added = [];
  for (let i = 0; i < 3; i++) {
    added.push(ui.list.appendChild(el(doc, 'div'))); // unrelated DOM churn triggers another scan
    env.settle(DOM_SYNC_DEBOUNCE_MS);
  }
  assert.ok(order.every((node, i) => ui.navGroup.children[i] === node), 'no entry is moved by a rescan');
  assert.equal(ui.navGroup.children.length, order.length);

  injectRuntime(); // a hot reload finds the other plugin's nodes already in place
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assertOneEntryInFirstGroup(env, ui);
  assertSameNode(divider.parentNode, ui.navGroup);
  assertSameNode(other.parentNode, ui.navGroup);
  assert.equal(other.children.length, 1);

  openPluginTab(env);
  otherButton.click();
  assert.equal(ui.dialog.hasAttribute('data-ag-hf-settings-open'), false, "another plugin's entry closes our tab");
});

// ---------------------------------------------------------------------------------------------------
// Leaving the panel through the settings search
// ---------------------------------------------------------------------------------------------------

function bootWithOpenTabAndQuery(t) {
  const booted = bootSettings(t, { dialog: { search: true } });
  openPluginTab(booted.env);
  booted.ui.typeSearch('theme');
  booted.env.settle(DOM_SYNC_DEBOUNCE_MS);
  return { ...booted, isOpen: () => booted.ui.dialog.hasAttribute('data-ag-hf-settings-open') };
}

test('clicking a search result shows the native page it leads to', (t) => {
  const { ui, isOpen } = bootWithOpenTabAndQuery(t);
  ui.searchResult.click();
  assert.equal(ui.currentScreen(), 'Appearance');
  assert.equal(isOpen(), false, 'the native page is no longer covered by the panel');
});

test('Enter in the search box shows the native page, but only when it navigates', (t) => {
  const { ui, isOpen } = bootWithOpenTabAndQuery(t);
  pressKey(ui.searchInput, 'a');
  pressKey(ui.searchInput, 'Enter', { isComposing: true });
  assert.equal(ui.currentScreen(), 'General');
  assert.equal(isOpen(), true, 'typing and confirming an IME composition do not navigate');

  pressKey(ui.searchInput, 'Enter');
  assert.equal(ui.currentScreen(), 'Appearance');
  assert.equal(isOpen(), false);
});

test('Enter without a result and the clear button of the search box leave the panel open', (t) => {
  const { env, ui, isOpen } = bootWithOpenTabAndQuery(t);
  ui.searchResult.remove();
  ui.searchResult = null;
  pressKey(ui.searchInput, 'Enter');
  assert.equal(isOpen(), true);

  ui.searchResult = ui.searchResults.appendChild(el(env.document, 'li', { role: 'option' }));
  ui.searchClear.click();
  assert.equal(ui.currentScreen(), 'General');
  assert.equal(isOpen(), true);
});

// ---------------------------------------------------------------------------------------------------
// Keyboard focus across re-renders of the controls
// ---------------------------------------------------------------------------------------------------

test('changing a switch, a select or a tab with the keyboard keeps focus on that control', (t) => {
  const { env } = bootSettings(t);
  const focused = () => env.document.activeElement;
  openDrawerOfActiveTheme(env);

  activateWithKeyboard(buttonByText(env, '互動 / 共存'));
  assertSameNode(focused(), buttonByText(env, '互動 / 共存'), 'drawer tab');

  const meltSwitch = () => rowByLabel(env, '打字體溫融霜').querySelector('input');
  toggleWithKeyboard(meltSwitch());
  assertSameNode(focused(), meltSwitch(), 'switch');

  const scope = () => rowByLabel(env, '作用輸入框範圍').querySelector('select');
  chooseOption(scope(), 'primary');
  assertSameNode(focused(), scope(), 'select');

  activateWithKeyboard(buttonByText(env, 'RGB / 漸層'));
  activateWithKeyboard(buttonByText(env, '漸層 Gradient')); // adds rows below it
  assertSameNode(focused(), buttonByText(env, '漸層 Gradient'), 'colour mode');

  const disclosure = () => pane(env).querySelector('.ag-hf-disclosure');
  activateWithKeyboard(disclosure()); // adds or removes the custom theme cards
  assertSameNode(focused(), disclosure(), 'disclosure');

  const cards = () => pane(env).querySelectorAll('.ag-hf-target-card');
  const last = cards().length - 1;
  activateWithKeyboard(cards()[last]); // the official drawer above it closes, its own opens
  assertSameNode(focused(), cards()[last], 'theme card');
});

test('a config push from the host keeps focus inside the panel and never pulls it out of the app', (t) => {
  const { env, runtime } = bootSettings(t);
  openDrawerOfActiveTheme(env);
  const hex = () => rowByLabel(env, '輔色（Secondary）').querySelector('.ag-hf-hex-input');
  hex().focus();
  runtime.updateConfig({ fallSpeed: 1.7 });
  assertSameNode(env.document.activeElement, hex(), 'the hex field, not the colour picker of the same row');

  const composer = env.document.body.appendChild(el(env.document, 'textarea'));
  composer.focus();
  runtime.updateConfig({ fallSpeed: 1.2 });
  assertSameNode(env.document.activeElement, composer, 'focus outside the panel is left alone');
});

test('a button that is disabled while its action runs gets focus back when it is enabled again', async (t) => {
  const cases = {
    'when focus was not moved meanwhile': null,
    'unless the user moved on to another control of the panel': (env) => buttonByText(env, '導出 JSON'),
    'unless the user moved on to something outside the panel': (env) => {
      const editor = el(env.document, 'textarea');
      env.document.body.appendChild(editor);
      return editor;
    }
  };
  for (const [name, findOther] of Object.entries(cases)) {
    await t.test(name, async (st) => {
      const requests = [];
      const { env, runtime } = bootSettings(st, { runtime: { onAction: (json) => requests.push(JSON.parse(json)) } });
      openPluginTab(env);
      activateWithKeyboard(buttonByText(env, '檢查更新'));
      assert.equal(buttonByText(env, '檢查中…').disabled, true);
      const other = findOther?.(env);
      other?.focus();

      runtime.onHostActionResult({ reqId: requests[0].reqId, result: { ok: true, message: 'ok' } });
      await new Promise((resolve) => setImmediate(resolve));
      const expected = other?.isConnected === false ? buttonByText(env, '導出 JSON') : other;
      assertSameNode(env.document.activeElement, expected || buttonByText(env, '檢查更新'));
    });
  }
});

// ---------------------------------------------------------------------------------------------------
// Names, states and visible focus for assistive technology and keyboard users
// ---------------------------------------------------------------------------------------------------

test('every control in the panel has an accessible name taken from its visible label', (t) => {
  const { env } = bootSettings(t, { runtime: { bootConfig: { colorMode: 'gradient', customColorEnabled: true } } });
  openDrawerOfActiveTheme(env);
  for (const tab of ['RGB / 漸層', '樣式 / 速度', '互動 / 共存']) {
    buttonByText(env, tab).click();
    const controls = [
      ...pane(env).querySelectorAll('input'),
      ...pane(env).querySelectorAll('select'),
      ...pane(env).querySelectorAll('button')
    ].filter((c) => c.type !== 'file'); // display:none, opened through its button
    const unnamed = controls.filter((c) => !accessibleName(env, c)).map((c) => `${c.tagName} ${c.type} ${c.className}`);
    assert.deepEqual(unnamed, [], `unnamed controls on tab ${tab}`);

    for (const row of pane(env).querySelectorAll('.ag-hf-drawer .ag-hf-row')) {
      const label = row.querySelector('.ag-hf-label').textContent;
      for (const c of [...row.querySelectorAll('input'), ...row.querySelectorAll('select')]) {
        assert.ok(accessibleName(env, c).startsWith(label), `${label}: ${accessibleName(env, c)}`);
        assert.equal(accessibleDescription(env, c), row.querySelector('.ag-hf-desc')?.textContent || '', label);
      }
    }
  }
  const ids = pane(env).querySelectorAll('[id]').map((node) => node.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});

test('switches, segmented buttons, theme cards and sliders expose their state', (t) => {
  const { env } = bootSettings(t);
  openDrawerOfActiveTheme(env);
  for (const box of pane(env).querySelectorAll('.ag-hf-switch input')) assert.equal(box.getAttribute('role'), 'switch');

  const segments = pane(env).querySelectorAll('.ag-hf-seg');
  assert.equal(segments.length, 2);
  for (const seg of segments) {
    assert.equal(seg.getAttribute('role'), 'group');
    assert.ok(accessibleName(env, seg));
  }
  const stateful = [...pane(env).querySelectorAll('.ag-hf-seg button'), ...pane(env).querySelectorAll('.ag-hf-target-card')];
  for (const button of stateful) assert.equal(button.getAttribute('aria-pressed'), button.getAttribute('data-active'));
  assert.equal(segments[0].querySelectorAll('[aria-pressed="true"]').length, 1);

  buttonByText(env, '樣式 / 速度').click();
  const row = rowByLabel(env, '角落濃郁度');
  const slider = row.querySelector('input');
  const shown = () => row.querySelector('.ag-hf-val-pill').textContent;
  assert.equal(slider.getAttribute('aria-valuetext'), shown());
  slider.value = '0.5';
  slider.dispatchEvent({ type: 'input', bubbles: true });
  assert.equal(shown(), '50%');
  assert.equal(slider.getAttribute('aria-valuetext'), '50%');
});

test('the nav entry is aria-current while the panel is open', (t) => {
  const { env, ui } = bootSettings(t);
  assert.equal(navButton(env).getAttribute('aria-current'), null);
  openPluginTab(env);
  assert.equal(navButton(env).getAttribute('aria-current'), 'page');
  injectRuntime(); // hot reload: a new entry is created while the panel is open
  env.settle(DOM_SYNC_DEBOUNCE_MS);
  assert.equal(navButton(env).getAttribute('aria-current'), 'page');
  ui.nav.Appearance.click();
  assert.equal(navButton(env).getAttribute('aria-current'), null);
});

test('keyboard focus on a switch is drawn on its track, since the checkbox itself has no size', (t) => {
  const { env } = bootSettings(t);
  const css = env.document.getElementById('ag-hf-runtime-style').textContent;
  assert.match(css, /\.ag-hf-switch input:focus-visible \+ \.ag-hf-track \{\s*outline: 2px solid/);
});

// ---------------------------------------------------------------------------------------------------
// Panel content that must agree with the config and the build info
// ---------------------------------------------------------------------------------------------------

test('dragging a colour updates the switches and the theme card it changes, without rebuilding the picker', (t) => {
  const { env, runtime } = bootSettings(t, { runtime: { bootConfig: { enabled: false, customColorEnabled: false } } });
  openDrawerOfActiveTheme(env);
  const master = pane(env).querySelector('[data-ag-hf-master-switch="1"] input');
  const custom = rowByLabel(env, '啟用自訂 RGB / 漸層覆寫').querySelector('input');
  const card = pane(env).querySelector('.ag-hf-target-card[data-active="true"]');
  const picker = rowByLabel(env, '主色（Primary）').querySelector('input[type="color"]');
  assert.equal(master.checked, false);
  assert.equal(custom.checked, false);

  for (const colour of ['#ff0000', '#00ff00']) {
    picker.value = colour;
    picker.dispatchEvent({ type: 'input', bubbles: true });
    assert.equal(runtime.getConfig().enabled, true);
    assert.equal(master.checked, true, 'master switch follows config.enabled');
    assert.equal(custom.checked, true, 'custom colour switch follows config.customColorEnabled');
    assert.match(card.querySelector('.ag-hf-swatch-ring').style.background, new RegExp(colour, 'i'));
    assert.equal(card.querySelectorAll('.ag-hf-count-pill').length, 1);
    assert.equal(picker.isConnected, true, 'an open native colour picker keeps its input');
  }

  master.checked = false; // one click really turns the effect off
  master.dispatchEvent({ type: 'change', bubbles: true });
  assert.equal(runtime.getConfig().enabled, false);
});

test('the reserved slot does not promise that new official decorations are archived automatically', (t) => {
  const { env } = bootSettings(t);
  openPluginTab(env);
  const slot = pane(env).querySelector('.ag-hf-archive-slot');
  assert.ok(slot, 'the slot is rendered');
  assert.doesNotMatch(slot.textContent, /自動/);
  assert.match(slot.textContent, /隨外掛更新/);
});

const DAEMON_STARTED = '2026-12-20T01:00:00.000Z';
const INJECTED = '2026-12-21T02:10:00.000Z';
const RELOADED = '2026-12-22T03:20:00.000Z';
const shownTime = (iso) =>
  new Date(iso).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

for (const [name, meta, expected] of [
  ['no build info at all', null, ''],
  ['older daemon, never reloaded (its hotReloadedAt is the start-up time)', { hotReloadCount: 0, hotReloadedAt: DAEMON_STARTED }, ''],
  ['older daemon, reloaded (the time may be later than the reload)', { hotReloadCount: 2, hotReloadedAt: RELOADED }, '已熱重載 2 次 · '],
  [
    'new daemon, never reloaded',
    { hotReloadCount: 0, daemonStartedAt: DAEMON_STARTED, injectedAt: INJECTED, hotReloadedAt: null },
    `於 ${shownTime(INJECTED)} 載入 · `
  ],
  [
    'new daemon, reloaded',
    { hotReloadCount: 3, daemonStartedAt: DAEMON_STARTED, injectedAt: RELOADED, hotReloadedAt: RELOADED },
    `已熱重載 3 次（最近 ${shownTime(RELOADED)}） · `
  ],
  ['unreadable times', { hotReloadCount: 1, injectedAt: 'x', hotReloadedAt: 'y' }, '已熱重載 1 次 · ']
]) {
  test(`reload wording: ${name}`, (t) => {
    const { env } = bootSettings(t, { runtime: { meta: meta && { version: '9.9.9', commit: null, ...meta } } });
    openPluginTab(env);
    const rows = pane(env).querySelectorAll('.ag-hf-row');
    const text = rows[rows.length - 1].querySelector('.ag-hf-desc').textContent;
    assert.equal(text, `${expected}修改程式碼時背景守護程式會自動熱重載。`);
  });
}

test('a hot reload that fails without a message is not reported as done', async (t) => {
  const requests = [];
  const { env, runtime } = bootSettings(t, { runtime: { onAction: (json) => requests.push(JSON.parse(json)) } });
  openPluginTab(env);
  buttonByText(env, '熱重載').click();
  runtime.onHostActionResult({ reqId: requests[0].reqId, result: { ok: false } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(pane(env).textContent, /熱重載失敗/);
  assert.doesNotMatch(pane(env).textContent, /熱重載完成/);
});

// ---------------------------------------------------------------------------------------------------
// Interaction switches and the preview
// ---------------------------------------------------------------------------------------------------

test('typing puffs and the submit burst have a switch each', (t) => {
  const { env, runtime } = bootSettings(t);
  openDrawerOfActiveTheme(env);
  buttonByText(env, '互動 / 共存').click();
  const flip = (label) => {
    const row = rowByLabel(env, label);
    assert.ok(row, `there is a row "${label}"`);
    toggleWithKeyboard(row.querySelector('input'));
    const { typingPuffs, submitBurst } = runtime.getConfig();
    return { typingPuffs, submitBurst };
  };
  assert.deepEqual(flip('打字揚雪'), { typingPuffs: false, submitBurst: true });
  assert.deepEqual(flip('送出雪爆'), { typingPuffs: false, submitBurst: false });
  assert.deepEqual(flip('打字揚雪'), { typingPuffs: true, submitBurst: false });
});

test('preview: Enter that confirms an input method candidate does not send', (t) => {
  const { env } = bootSettings(t);
  openPluginTab(env);
  const input = pane(env).querySelector('.ag-hf-preview-input');
  input.value = 'ㄋㄧˇ你好';
  pressKey(input, 'Enter', { isComposing: true });
  assert.equal(input.value, 'ㄋㄧˇ你好');
  pressKey(input, 'Enter', { keyCode: 229 });
  assert.equal(input.value, 'ㄋㄧˇ你好');
  pressKey(input, 'Enter');
  assert.equal(input.value, '');
});

test('sidebar buttons that do not change the page leave the panel open', (t) => {
  const { env, ui } = bootSettings(t);
  openPluginTab(env);
  // App 2.43.0: "Show more" under the project list, and the upload button beside "Provide Feedback".
  const showMore = el(env.document, 'button', { type: 'button', text: 'Show more' });
  ui.navGroup.appendChild(showMore);
  const upload = el(env.document, 'button', { type: 'button', 'data-testid': 'settings-upload-debug-bundle-button' });
  ui.feedback.appendChild(el(env.document, 'div', {}, upload));
  for (const button of [showMore, upload]) {
    button.click();
    env.settle(DOM_SYNC_DEBOUNCE_MS);
    assert.equal(ui.dialog.getAttribute('data-ag-hf-settings-open'), '1', button.textContent || 'upload');
  }

  // An entry of another plugin, wrapped like the native ones, still takes over.
  const other = el(env.document, 'button', { type: 'button', text: 'Other plugin' });
  ui.navGroup.appendChild(el(env.document, 'div', {}, other));
  other.click();
  assert.notEqual(ui.dialog.getAttribute('data-ag-hf-settings-open'), '1');
});

test('the update panel shows the notice that came with the reload', (t) => {
  const { env } = bootSettings(t, {
    runtime: { meta: { version: '9.9.9', lastReloadReason: 'git-update', lastReloadNotice: 'restart it yourself' } }
  });
  openPluginTab(env);
  assert.match(pane(env).textContent, /restart it yourself/);
});

test('the Santa Hat gift card toggle updates hatCardEnabled from Settings', (t) => {
  const { env, runtime } = bootSettings(t);
  openDrawerOfActiveTheme(env);
  buttonByText(env, '互動 / 共存').click();
  const row = rowByLabel(env, '點擊聖誕帽展開彩蛋卡');
  assert.ok(row, 'gift card toggle row is rendered');
  const box = row.querySelector('input');
  assert.equal(box.checked, true);
  toggleWithKeyboard(box);
  assert.equal(runtime.getConfig().hatCardEnabled, false);
  assert.equal(runtime.getStats().hatCardEnabled, false);
  toggleWithKeyboard(rowByLabel(env, '點擊聖誕帽展開彩蛋卡').querySelector('input'));
  assert.equal(runtime.getConfig().hatCardEnabled, true);
});
