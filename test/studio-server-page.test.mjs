/**
 * Behaviour tests for the Studio page's inline script. The script is taken from a real GET / response
 * and run in node:vm against a minimal document/timer/fetch stand-in, so what is asserted is what the
 * page really sends to POST /api/config.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import '../src/engine-core.js';
import { createStudioServer } from '../sidecar/studio-server.mjs';
import { THEME_CATALOG } from '../src/config.mjs';
import { readConfig, writeConfig } from '../src/config-store.mjs';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;
const TOKEN = 'unit-test-secret-token';

// Scratch config under os.tmpdir(), fixed test token, CDP bridge off, ephemeral loopback port.
async function startStudio(t) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-page-'));
  const cfgPath = path.join(tmpDir, 'holiday-frost.json');
  const { server } = createStudioServer({ configPath: cfgPath, authToken: TOKEN, enableCdp: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
  return { cfgPath, baseUrl };
}

function makeElement(tagName = 'div') {
  const listeners = {};
  let html = '';
  const el = {
    tagName,
    value: '',
    checked: false,
    textContent: '',
    children: [],
    attributes: {},
    listeners,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
    setAttribute(name, value) {
      el.attributes[name] = String(value);
    },
    getAttribute: (name) => el.attributes[name] ?? null,
    appendChild(child) {
      el.children.push(child);
      return child;
    },
    fire(type, event = {}) {
      for (const fn of listeners[type] || []) fn({ target: el, preventDefault() {}, ...event });
    }
  };
  Object.defineProperty(el, 'innerHTML', {
    get: () => html,
    set(value) {
      html = String(value);
      el.children.length = 0;
    }
  });
  return el;
}

/**
 * Boots the page script. `handlers.config(init)` / `handlers.status()` produce the Response for the two
 * API routes; by default /api/config is proxied to the real server and /api/status is answered locally
 * (the real route probes CDP ports, which a test must never trigger).
 */
async function bootPage(t, { baseUrl, respond } = {}) {
  const studio = baseUrl ? null : await startStudio(t);
  const origin = baseUrl || studio.baseUrl;
  const html = await (await fetch(`${origin}/`)).text();
  const inline = /<script>\s*([\s\S]*?)<\/script>/.exec(html);
  assert.ok(inline, 'inline Studio script not found');

  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement());
    return elements.get(id);
  };
  const timers = new Map();
  let timerSeq = 0;
  const inFlight = [];
  const posts = [];
  const controllerCalls = [];
  const controller = {
    updateConfig: (cfg) => controllerCalls.push(['updateConfig', cfg]),
    setSnowpack: (...args) => controllerCalls.push(['setSnowpack', ...args]),
    setTextLength() {},
    triggerBurst() {},
    refreshTheme() {}
  };
  const eventTarget = () => {
    const listeners = {};
    return {
      addEventListener(type, fn) {
        (listeners[type] ||= []).push(fn);
      },
      removeEventListener() {},
      fire(type) {
        for (const fn of listeners[type] || []) fn({});
      }
    };
  };

  const sandboxFetch = (url, init = {}) => {
    const route = String(url);
    const method = (init.method || 'GET').toUpperCase();
    let reply;
    if (route.startsWith('/api/status')) {
      reply = Promise.resolve(new Response('{"cdpPort":null}', { status: 200 }));
    } else {
      if (method === 'POST') posts.push(JSON.parse(init.body));
      reply = respond ? respond({ route, method, init, posts }) : fetch(origin + route, init);
    }
    reply = Promise.resolve(reply);
    inFlight.push(reply.catch(() => {}));
    return reply;
  };

  const sandbox = {
    window: { ...eventTarget(), __AG_HOLIDAY_FROST_CORE__: { ...CORE, attachHolidayFrost: () => controller } },
    document: {
      ...eventTarget(),
      hidden: false,
      visibilityState: 'visible',
      body: makeElement('body'),
      getElementById: getEl,
      createElement: makeElement,
      querySelector: (selector) => (selector.includes('sidecar-token') ? { content: TOKEN } : null)
    },
    setTimeout: (fn) => {
      timers.set(++timerSeq, fn);
      return timerSeq;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    fetch: sandboxFetch,
    console
  };

  // Lets every started request finish and the page's continuation after each await run.
  const settle = async () => {
    for (let quiet = 0; quiet < 4; ) {
      const batch = inFlight.splice(0);
      quiet = batch.length ? 0 : quiet + 1;
      await Promise.all(batch);
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  // Fires the debounce timers that are due, as the 120 ms wait would.
  const runTimers = async () => {
    const due = [...timers.entries()];
    timers.clear();
    for (const [, fn] of due) fn();
    await new Promise((resolve) => setImmediate(resolve));
  };
  const flush = async () => {
    for (let round = 0; round < 6; round++) {
      await runTimers();
      await settle();
      if (timers.size === 0) break;
    }
  };

  vm.runInNewContext(inline[1], sandbox, { filename: 'studio-page.js' });
  await settle(); // loadInitial() has read the config once

  const page = { getEl, posts, controllerCalls, settle, runTimers, flush, timers };
  page.window = sandbox.window;
  page.document = sandbox.document;
  page.themeButtons = () => getEl('themeGrid').children;
  return studio ? { ...page, ...studio } : page;
}

const jsonResponse = (payload, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });

test('adjusting one control sends only that field', async (t) => {
  const page = await bootPage(t);

  page.getEl('optSnowDensity').fire('input', { target: { value: '1.5' } });
  await page.flush();
  assert.deepEqual(page.posts, [{ snowDensity: 1.5 }]);

  // The one control that drives two settings sends exactly those two.
  page.getEl('optTypingPuffs').fire('change', { target: { checked: false } });
  await page.flush();
  assert.deepEqual(page.posts.at(-1), { typingPuffs: false, submitBurst: false });

  const saved = readConfig(page.cfgPath);
  assert.equal(saved.snowDensity, 1.5);
  assert.equal(saved.typingPuffs, false);
  assert.equal(saved.submitBurst, false);
});

test('changes made in quick succession are merged into one request', async (t) => {
  const page = await bootPage(t);

  // Slider drag: three input events inside the debounce window, then a toggle.
  for (const value of ['1.1', '1.2', '1.3']) page.getEl('optSnowDensity').fire('input', { target: { value } });
  page.getEl('optFrost').fire('change', { target: { checked: false } });
  await page.flush();

  assert.deepEqual(page.posts, [{ snowDensity: 1.3, frostEnabled: false }]);
});

test('a control change does not revert settings that another writer changed meanwhile', async (t) => {
  const page = await bootPage(t);

  // Another writer: the in-app settings tab through the CDP binding, or the second Studio view.
  writeConfig({ theme: 'sakura-drift', customColorEnabled: true, primaryColor: '#FF0000', frostEnabled: false }, page.cfgPath);

  page.getEl('optSnowDensity').fire('input', { target: { value: '1.5' } });
  await page.flush();

  const saved = readConfig(page.cfgPath);
  assert.equal(saved.snowDensity, 1.5, 'the slider change itself must be persisted');
  assert.equal(saved.theme, 'sakura-drift', 'theme set by another writer was reverted');
  assert.equal(saved.customColorEnabled, true, 'customColorEnabled set by another writer was reverted');
  assert.equal(saved.primaryColor, '#FF0000', 'primaryColor set by another writer was reverted');
  assert.equal(saved.frostEnabled, false, 'frostEnabled set by another writer was reverted');

  // The save response is the merged file, so the page now shows the other writer's values as well.
  assert.equal(page.getEl('optFrost').checked, false, 'page still shows the stale frost switch');
  const sakura = page.themeButtons().find((btn) => btn.innerHTML.includes('Sakura Drift'));
  assert.equal(sakura.getAttribute('data-active'), 'true', 'page still highlights the stale theme');
  assert.equal(page.getEl('optSnowDensity').value, '1.5');
});

test('the reset button still sends every default', async (t) => {
  const page = await bootPage(t);
  writeConfig({ theme: 'aurora-ice', fallSpeed: 2, snowDensity: 1.7 }, page.cfgPath);

  page.getEl('resetBtn').fire('click');
  await page.flush();

  assert.deepEqual(Object.keys(page.posts.at(-1)).sort(), Object.keys(CORE.DEFAULT_CONFIG).sort());
  const saved = readConfig(page.cfgPath);
  assert.equal(saved.theme, 'winter-frost');
  assert.equal(saved.fallSpeed, 1);
  assert.equal(saved.snowDensity, 1);
});

test('a failed save keeps the change queued and sends it again with the next one', async (t) => {
  let fail = true;
  const page = await bootPage(t, {
    respond: ({ method, posts }) => {
      if (method !== 'POST') return jsonResponse({ config: CORE.DEFAULT_CONFIG, configPath: '' });
      if (fail) return jsonResponse({ error: 'Could not save configuration' }, 500);
      return jsonResponse({ ok: true, config: CORE.normalizeConfig({ ...CORE.DEFAULT_CONFIG, ...Object.assign({}, ...posts) }) });
    }
  });

  page.getEl('optSnowDensity').fire('input', { target: { value: '1.6' } });
  await page.flush();
  assert.deepEqual(page.posts, [{ snowDensity: 1.6 }]);
  assert.match(page.getEl('saveStatus').textContent, /Save failed: HTTP 500/);
  assert.equal(page.getEl('optSnowDensity').value, '1.6', 'the preview keeps the unsaved value');
  assert.equal(page.timers.size, 0, 'a failed save is not retried in a loop');

  fail = false;
  page.getEl('optFrost').fire('change', { target: { checked: false } });
  await page.flush();
  assert.deepEqual(page.posts.at(-1), { snowDensity: 1.6, frostEnabled: false });
  assert.match(page.getEl('saveStatus').textContent, /^Synced/);
});

test('saves are sent one at a time and a newer edit survives the previous response', async (t) => {
  const gates = [];
  const page = await bootPage(t, {
    respond: ({ method, posts }) => {
      if (method !== 'POST') return jsonResponse({ config: CORE.DEFAULT_CONFIG, configPath: '' });
      const stored = CORE.normalizeConfig({ ...CORE.DEFAULT_CONFIG, ...Object.assign({}, ...posts) });
      return new Promise((resolve) => gates.push(() => resolve(jsonResponse({ ok: true, config: stored }))));
    }
  });

  page.getEl('optSnowDensity').fire('input', { target: { value: '1.2' } });
  await page.runTimers();
  assert.equal(page.posts.length, 1, 'first save is on its way');

  // The user keeps dragging while the first request is still open.
  page.getEl('optSnowDensity').fire('input', { target: { value: '1.8' } });
  await page.runTimers();
  assert.equal(page.posts.length, 1, 'a second request must wait for the first one');

  gates.shift()(); // first response: the server stored 1.2
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.getEl('optSnowDensity').value, '1.8', 'the slider jumped back to the value of the older save');

  await page.runTimers();
  assert.deepEqual(page.posts, [{ snowDensity: 1.2 }, { snowDensity: 1.8 }]);
  gates.shift()();
  await page.flush();
  assert.equal(page.getEl('optSnowDensity').value, '1.8');
  assert.match(page.getEl('saveStatus').textContent, /^Synced/);
});

test('a view that regains focus shows settings changed elsewhere and posts nothing', async (t) => {
  const page = await bootPage(t);

  writeConfig({ frostEnabled: false, snowDensity: 1.7 }, page.cfgPath);
  page.window.fire('focus');
  await page.settle();
  assert.equal(page.getEl('optFrost').checked, false, 'stale frost switch after focus');
  assert.equal(page.getEl('optSnowDensity').value, '1.7', 'stale slider after focus');

  writeConfig({ frostEnabled: true }, page.cfgPath);
  page.document.fire('visibilitychange');
  await page.settle();
  assert.equal(page.getEl('optFrost').checked, true, 'stale frost switch after becoming visible');
  assert.deepEqual(page.posts, [], 'refreshing must never write');

  // An edit that is still waiting to be saved is not overwritten by a refresh.
  page.getEl('optSnowDensity').fire('input', { target: { value: '0.6' } });
  page.window.fire('focus');
  await page.settle();
  assert.equal(page.getEl('optSnowDensity').value, '0.6');
  await page.flush();
  assert.deepEqual(page.posts, [{ snowDensity: 0.6 }]);
  assert.equal(readConfig(page.cfgPath).frostEnabled, true);
});

test('a focus refresh never competes with a save', async (t) => {
  let stored = CORE.normalizeConfig(CORE.DEFAULT_CONFIG);
  let gated = false;
  let gets = 0;
  const gates = { GET: [], POST: [] };
  const page = await bootPage(t, {
    respond: ({ method, posts }) => {
      if (method === 'GET') gets++;
      // The server reads or writes the file when the request arrives; only the answer is held back.
      if (method === 'POST') stored = CORE.normalizeConfig({ ...stored, ...posts.at(-1) });
      const reply = jsonResponse({ ok: true, config: stored, configPath: '' });
      return gated ? new Promise((resolve) => gates[method].push(() => resolve(reply))) : reply;
    }
  });
  // settle() waits for every open request, so it cannot be used while an answer is held back.
  const ticks = async () => {
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  const slider = page.getEl('optSnowDensity');
  gated = true;

  // Nothing is read while an edit waits for its save or the save is open: its response is the fresh config.
  gets = 0;
  slider.fire('input', { target: { value: '1.4' } });
  page.window.fire('focus');
  assert.equal(gets, 0, 'refresh sent while an edit is waiting to be saved');
  await page.runTimers();
  assert.equal(page.posts.length, 1);
  page.window.fire('focus');
  assert.equal(gets, 0, 'refresh sent while a save is open');
  gates.POST.shift()();
  await ticks();
  assert.equal(slider.value, '1.4');

  // A refresh that read the file before an edit and answers during its save is out of date.
  page.window.fire('focus');
  assert.equal(gates.GET.length, 1, 'an idle page does refresh');
  slider.fire('input', { target: { value: '1.8' } });
  await page.runTimers();
  assert.deepEqual(page.posts.at(-1), { snowDensity: 1.8 });
  gates.GET.shift()();
  await ticks();
  assert.equal(slider.value, '1.8', 'the slider jumped back during the save');
  gates.POST.shift()();
  await ticks();

  // The same when the answer arrives only after the save has finished.
  page.window.fire('focus');
  slider.fire('input', { target: { value: '0.7' } });
  await page.runTimers();
  gates.POST.shift()();
  await ticks();
  gates.GET.shift()();
  await ticks();
  assert.equal(slider.value, '0.7', 'the slider jumped back after the save');
  assert.equal(stored.snowDensity, 0.7);
});

test('a theme button pressed while the page re-renders is still the one in the grid', async (t) => {
  const page = await bootPage(t);
  const before = [...page.themeButtons()];
  const held = before.find((btn) => btn.innerHTML.includes('Sakura Drift'));
  // A browser sends click only when mousedown and mouseup hit the same node (or a common ancestor), so a
  // button replaced in between never gets it.
  const assertSameButtons = (when) => {
    assert.equal(page.themeButtons().length, before.length, `number of theme buttons ${when}`);
    before.forEach((btn, i) => assert.ok(page.themeButtons()[i] === btn, `theme button ${i} was replaced ${when}`));
  };

  // Pressing the mouse in an unfocused view fires focus first; the refresh lands before the release.
  writeConfig({ theme: 'aurora-ice' }, page.cfgPath);
  page.window.fire('focus');
  await page.settle();
  assertSameButtons('by a focus refresh');
  const active = () => page.themeButtons().filter((btn) => btn.getAttribute('data-active') === 'true');
  assert.equal(active().length, 1);
  assert.ok(active()[0].innerHTML.includes('Aurora Borealis'), 'the highlight must still follow the refresh');

  // The same press can straddle the response of an earlier edit.
  page.getEl('optSnowDensity').fire('input', { target: { value: '1.5' } });
  await page.flush();
  assertSameButtons('by a save response');

  held.fire('click');
  await page.flush();
  assert.equal(page.posts.length, 2, 'one click is one save');
  assert.equal(readConfig(page.cfgPath).theme, 'sakura-drift');
  assert.deepEqual(active(), [held]);
});

test('a value the server refuses is reported and the control returns to what is stored', async (t) => {
  const stored = CORE.normalizeConfig({ ...CORE.DEFAULT_CONFIG, theme: 'aurora-ice' });
  const page = await bootPage(t, {
    respond: ({ method }) =>
      method === 'POST'
        ? jsonResponse({ ok: true, config: stored, rejected: ['theme'] })
        : jsonResponse({ config: stored, configPath: '' })
  });

  page.themeButtons()[1].fire('click'); // an older server would not know this theme
  await page.flush();

  assert.match(page.getEl('saveStatus').textContent, /^Synced ✓ \(ignored: theme\)$/);
  const active = page.themeButtons().filter((btn) => btn.getAttribute('data-active') === 'true');
  assert.equal(active.length, 1);
  assert.ok(active[0].innerHTML.includes('Aurora Borealis'), 'the page keeps showing a theme that was not saved');
});

test('Enter that confirms an input method candidate does not send the preview text', async (t) => {
  const page = await bootPage(t);
  const input = page.getEl('demoInput');
  input.value = 'ㄋㄧˇ你好';
  input.fire('keydown', { key: 'Enter', isComposing: true });
  input.fire('keydown', { key: 'Enter', keyCode: 229 });
  assert.equal(input.value, 'ㄋㄧˇ你好');
  input.fire('keydown', { key: 'Enter' });
  assert.equal(input.value, '');
});

/** What the theme cards of the in-app settings tab save besides the theme itself. */
const themeLook = (cornerStyle) => ({
  customColorEnabled: false,
  cornerStyle,
  particleShape: 'auto',
  ridgeStyle: 'snow-ridge'
});

test('picking a theme brings its whole look, not only its id', async (t) => {
  const page = await bootPage(t);
  writeConfig({ customColorEnabled: true, primaryColor: '#ff0000', cornerStyle: 'minimal-rim' }, page.cfgPath);
  page.window.fire('focus');
  await page.settle();
  page.themeButtons().find((btn) => btn.innerHTML.includes('Halloween')).fire('click');
  await page.flush();
  const saved = readConfig(page.cfgPath);
  assert.equal(saved.cornerStyle, 'soft-glow', 'the corners belonging to the theme');
  assert.equal(saved.customColorEnabled, false, 'custom colours no longer cover the theme');
});

test('picking a theme sets nativeBehavior by the rule of the in-app settings tab', async (t) => {
  const page = await bootPage(t);
  assert.equal(readConfig(page.cfgPath).nativeBehavior, 'yield');
  const button = (label) => page.themeButtons().find((btn) => btn.innerHTML.includes(label));

  // With 'yield' the app keeps showing its own effect while the official window lasts, so a custom theme
  // picked here would be previewed and saved but never appear in the composer.
  button('Aurora Borealis').fire('click');
  await page.flush();
  assert.deepEqual(page.posts, [
    { theme: 'aurora-ice', enabled: true, nativeBehavior: 'replace', ...themeLook('frost-ferns') }
  ]);
  assert.equal(readConfig(page.cfgPath).nativeBehavior, 'replace');

  const official = Object.values(THEME_CATALOG).find((theme) => theme.source === 'official');
  button(official.label).fire('click');
  await page.flush();
  assert.deepEqual(page.posts.at(-1), {
    theme: official.id,
    enabled: true,
    nativeBehavior: 'yield',
    ...themeLook('frost-ferns')
  });

  // Clicking the theme that is already active changes no theme, so the strategy chosen in the settings
  // tab (yield with a custom theme is a valid explicit choice) stays as it is.
  writeConfig({ theme: 'aurora-ice', nativeBehavior: 'yield' }, page.cfgPath);
  page.window.fire('focus');
  await page.settle();
  button('Aurora Borealis').fire('click');
  await page.flush();
  assert.deepEqual(page.posts.at(-1), { theme: 'aurora-ice', enabled: true });
  assert.equal(readConfig(page.cfgPath).nativeBehavior, 'yield');
});
