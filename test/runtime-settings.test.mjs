import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOM_SYNC_DEBOUNCE_MS,
  assertSameNode,
  bootSettings,
  mountSettingsDialog,
  navButton,
  openPluginTab,
  pane,
  setupSettingsDom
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
