import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  extractJsoncPort,
  readPortFile,
  isEligibleAntigravityTarget,
  fetchJsonTargets,
  fetchJsonVersion,
  discoverCandidatePorts,
  getChannelCandidates,
  parseAntigravityVersion,
  probeActiveTargets
} from '../antigravity/cdp-discovery.mjs';

/**
 * Throwaway raw TCP server on an ephemeral loopback port that plays a scripted HTTP reply.
 * fetchJsonTargets() is only ever pointed at these: never at a real DevTools port.
 */
async function startScriptedServer(t, onRequest) {
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    socket.once('data', () => onRequest(socket));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  });
  return server.address().port;
}

/** Fails the test instead of hanging the runner when the call under test never settles. */
function settlesWithin(promise, ms, label) {
  let timer;
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not settle within ${ms} ms`)), ms);
  });
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
}

const httpReply = (body, status = '200 OK') =>
  `HTTP/1.1 ${status}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`;

test('extractJsoncPort parses JSONC with comments and BOM safely', () => {
  const jsonc = `\uFEFF{
    // comment mentioning "remote-debugging-port": 1111
    "locale": "zh-tw",
    /* block comment
       "remote-debugging-port": 2222
    */
    "note": "http://127.0.0.1:9999 // not a comment",
    "remote-debugging-port": 9222
  }`;
  assert.equal(extractJsoncPort(jsonc), 9222);
  assert.equal(extractJsoncPort('{}'), null);
});

test('readPortFile reads first valid line from DevToolsActivePort', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-cdp-'));
  const portFile = path.join(tmpDir, 'DevToolsActivePort');
  try {
    fs.writeFileSync(portFile, '9333\n/devtools/browser/abc-123\n', 'utf8');
    assert.equal(readPortFile(portFile), 9333);
    fs.writeFileSync(portFile, 'not-a-port\n', 'utf8');
    assert.equal(readPortFile(portFile), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('isEligibleAntigravityTarget allows only local page targets', () => {
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'http://127.0.0.1:41234/index.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/1'
    }),
    true
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'vscode-file://vscode-app/workbench.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/2'
    }),
    true
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'devtools://devtools/bundled/inspector.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/3'
    }),
    false
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'https://example.com/',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/4'
    }),
    false
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'service_worker',
      url: 'http://127.0.0.1:41234/sw.js',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/5'
    }),
    false
  );
});

// --- cdp-2 / app-compat-4: the host is compared exactly, on the parsed URL ---------------------------

const TARGET_URL_CASES = [
  // The hub UI and the older workbench
  ['http://127.0.0.1:41234/', true],
  ['http://127.0.0.1:41234/index.html?x=1#y', true],
  ['http://127.0.0.1/', true],
  ['https://localhost:41234/', true],
  ['http://LOCALHOST:41234/', true],
  ['HTTP://127.0.0.1:41234/', true],
  ['http://[::1]:41234/', true],
  ['vscode-file://vscode-app/workbench.html', true],
  // Remote hosts that only look like loopback at the start of the string
  ['http://localhost.evil.example/', false],
  ['http://127.0.0.1.evil.example/', false],
  ['http://127.0.0.1.evil.example:8080/x', false],
  ['http://localhostess.example/', false],
  ['http://127.0.0.10:8080/', false],
  ['http://localhost./', false],
  ['http://127.0.0.1@evil.example/', false],
  ['http://localhost@evil.example/', false],
  ['http://localhost:pw@evil.example/', false],
  // Credentials are never part of the app's own URL
  ['http://user@127.0.0.1:41234/', false],
  ['http://user:pw@localhost:41234/', false],
  // Other schemes, and values that are not URLs
  ['file:///C:/Users/x/report.html', false],
  ['file://localhost/C:/x.html', false],
  ['devtools://devtools/bundled/inspector.html', false],
  ['chrome-extension://abcdef/page.html', false],
  ['about:blank', false],
  ['data:text/html,<p>http://127.0.0.1/</p>', false],
  ['blob:http://127.0.0.1:41234/0000', false],
  ['https://example.com/?u=http://127.0.0.1/', false],
  ['not a url', false],
  ['', false],
  [undefined, false],
  [{ href: 'http://127.0.0.1/' }, false]
];

test('isEligibleAntigravityTarget compares the parsed host exactly', () => {
  for (const [url, expected] of TARGET_URL_CASES) {
    const target = { type: 'page', url, webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/1' };
    assert.equal(isEligibleAntigravityTarget(target), expected, String(url));
  }
});

// --- cdp-4: fetchJsonTargets must always settle ----------------------------------------------------

test('fetchJsonTargets returns the parsed target list from a healthy endpoint', async (t) => {
  const list = [{ id: 'T1', type: 'page', url: 'http://127.0.0.1:41234/', title: '雪 ❄' }];
  const port = await startScriptedServer(t, (socket) => socket.end(httpReply(JSON.stringify(list))));
  assert.deepEqual(await settlesWithin(fetchJsonTargets(port), 3000, 'healthy fetch'), list);
});

test('fetchJsonTargets answers [] for a non-200 reply, a non-array body and a closed port', async (t) => {
  const notFound = await startScriptedServer(t, (socket) => socket.end(httpReply('[]', '404 Not Found')));
  assert.deepEqual(await settlesWithin(fetchJsonTargets(notFound), 3000, '404 fetch'), []);

  const notArray = await startScriptedServer(t, (socket) => socket.end(httpReply('{"targets":1}')));
  assert.deepEqual(await settlesWithin(fetchJsonTargets(notArray), 3000, 'non-array fetch'), []);

  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const closedPort = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  assert.deepEqual(await settlesWithin(fetchJsonTargets(closedPort), 3000, 'refused fetch'), []);
});

test('fetchJsonTargets settles with [] when the peer drops the connection mid-body', async (t) => {
  // Antigravity quitting while /json/list is in flight: headers and half a body, then the socket dies
  const port = await startScriptedServer(t, (socket) => {
    socket.write('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 4096\r\n\r\n[{"type":"page",');
    setTimeout(() => socket.destroy(), 30);
  });
  assert.deepEqual(await settlesWithin(fetchJsonTargets(port), 2000, 'truncated fetch'), []);
});

test('fetchJsonTargets gives up on a peer that keeps trickling bytes past the overall deadline', async (t) => {
  // The socket idle timeout (400 ms) never fires here: a byte arrives every 25 ms, forever
  const port = await startScriptedServer(t, (socket) => {
    socket.write('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n1\r\n[\r\n');
    const drip = setInterval(() => {
      if (socket.destroyed) clearInterval(drip);
      else socket.write('1\r\n \r\n');
    }, 25);
    socket.on('close', () => clearInterval(drip));
  });
  const started = Date.now();
  assert.deepEqual(await settlesWithin(fetchJsonTargets(port, 400), 4000, 'trickling fetch'), []);
  assert.ok(Date.now() - started < 3000, 'bounded by a multiple of timeoutMs (3 x 400 ms)');
});

test('fetchJsonTargets refuses a body far larger than any real target list', async (t) => {
  const entry = JSON.stringify({ type: 'other', pad: 'x'.repeat(1000) });
  const huge = `[${new Array(4000).fill(entry).join(',')}]`; // ~4 MB of valid JSON
  const port = await startScriptedServer(t, (socket) => socket.end(httpReply(huge)));
  assert.deepEqual(await settlesWithin(fetchJsonTargets(port, 2000), 6000, 'oversized fetch'), []);
});

// --- cdp-2: only ports that belong to Antigravity ----------------------------------------------------

const APP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Antigravity/2.43.0 Chrome/140.0.0.0 Electron/38.0.0 Safari/537.36';
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const PAGE = { id: 'T1', type: 'page', url: 'http://127.0.0.1:41234/', webSocketDebuggerUrl: 'ws://127.0.0.1:1/devtools/page/T1' };

/** Empty home directory and environment, plus a fake network that records which ports were contacted. */
function setupDiscovery(t, endpoints = {}) {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-home-'));
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  const env = {};
  const contacted = [];
  const options = {
    homeDir,
    env,
    fetchVersion: async (port) => {
      contacted.push(port);
      return endpoints[port] ? { Browser: 'Chrome/140.0.0.0', 'User-Agent': endpoints[port].ua } : null;
    },
    fetchList: async (port) => {
      contacted.push(`list:${port}`);
      return endpoints[port] ? endpoints[port].targets : null;
    }
  };
  const writePortFile = (channel, port) => {
    const { portFile } = getChannelCandidates(channel, process.platform, homeDir, env)[0];
    fs.mkdirSync(path.dirname(portFile), { recursive: true });
    fs.writeFileSync(portFile, `${port}\n/devtools/browser/x\n`, 'utf8');
  };
  return { options, env, contacted, writePortFile };
}

test('9222 / 9223 are not contacted by default when the port file is missing or stale', async (t) => {
  const { options, env, contacted, writePortFile } = setupDiscovery(t, {
    9222: { ua: CHROME_UA, targets: [PAGE] },
    9223: { ua: APP_UA, targets: [PAGE] }
  });

  assert.deepEqual((await probeActiveTargets(options)).targets, [], 'no port file');
  assert.deepEqual(contacted, []);

  writePortFile('stable', 50001); // nothing listens there any more
  assert.deepEqual((await probeActiveTargets(options)).targets, [], 'stale port file');
  assert.deepEqual(contacted, [50001]);

  // Opt-in: tried last, and Chrome on 9222 is still refused
  contacted.length = 0;
  const viaFlag = await probeActiveTargets({ ...options, allowDefaultPort: true });
  assert.deepEqual(contacted, [50001, 9222, 9223, 'list:9223']);
  assert.deepEqual([viaFlag.port, viaFlag.source, viaFlag.trust], [9223, 'default(insiders)', 'default']);

  env.AG_HOLIDAY_FROST_ALLOW_DEFAULT_PORT = '1';
  assert.equal((await probeActiveTargets(options)).port, 9223);
  env.AG_HOLIDAY_FROST_ALLOW_DEFAULT_PORT = '0';
  assert.equal((await probeActiveTargets(options)).port, null);
});

test('a port file that now points at another program is refused without reading its page list', async (t) => {
  const { options, contacted, writePortFile } = setupDiscovery(t, { 50001: { ua: CHROME_UA, targets: [PAGE] } });
  writePortFile('stable', 50001);
  assert.deepEqual(await probeActiveTargets(options), {
    port: null,
    source: null,
    trust: null,
    appVersion: null,
    targets: [],
    endpoints: []
  });
  assert.deepEqual(contacted, [50001]);
});

test('the port file of the running app is used, with the app version from /json/version', async (t) => {
  const { options, writePortFile } = setupDiscovery(t, { 50001: { ua: APP_UA, targets: [PAGE] } });
  writePortFile('insiders', 50001);
  const endpoint = {
    port: 50001,
    source: 'DevToolsActivePort(insiders)',
    trust: 'app',
    appVersion: '2.43.0',
    targets: [PAGE]
  };
  assert.deepEqual(await probeActiveTargets(options), { ...endpoint, endpoints: [endpoint] });
});

test('an explicit port is the only one tried and needs no identity', async (t) => {
  const { options, env, contacted, writePortFile } = setupDiscovery(t, { 50002: { ua: CHROME_UA, targets: [PAGE] } });
  writePortFile('stable', 50001);
  const viaCli = await probeActiveTargets({ ...options, explicitPort: 50002, allowDefaultPort: true });
  assert.deepEqual([viaCli.port, viaCli.source, viaCli.trust, viaCli.appVersion], [50002, 'cli', 'explicit', null]);
  assert.deepEqual(contacted, [50002, 'list:50002']);

  env.AG_HOLIDAY_FROST_CDP_PORT = '50003';
  assert.deepEqual(
    discoverCandidatePorts({ ...options, explicitPort: 50002 }).map((cand) => [cand.port, cand.source]),
    [[50002, 'cli'], [50003, 'env']]
  );
});

test('parseAntigravityVersion accepts only the product token of the app', () => {
  assert.equal(parseAntigravityVersion({ 'User-Agent': APP_UA }), '2.43.0');
  assert.equal(parseAntigravityVersion({ Browser: 'Antigravity/2.43.0' }), '2.43.0');
  assert.equal(parseAntigravityVersion({ 'User-Agent': APP_UA.replace('Antigravity/', 'Antigravity-Insiders/') }), '2.43.0');
  for (const info of [null, {}, { 'User-Agent': CHROME_UA }, { 'User-Agent': 'NotAntigravity/1.0' }, { 'User-Agent': 'Antigravity' }]) {
    assert.equal(parseAntigravityVersion(info), null, JSON.stringify(info));
  }
});

test('fetchJsonVersion reads an object and answers null otherwise', async (t) => {
  const good = await startScriptedServer(t, (socket) => socket.end(httpReply(JSON.stringify({ 'User-Agent': APP_UA }))));
  assert.deepEqual(await settlesWithin(fetchJsonVersion(good), 3000, 'version'), { 'User-Agent': APP_UA });
  const list = await startScriptedServer(t, (socket) => socket.end(httpReply('[]')));
  assert.equal(await settlesWithin(fetchJsonVersion(list), 3000, 'array reply'), null);
});

// --- cdp-7: every live port counts, not only the first -------------------------------------------------

test('stable and Insiders running side by side are both discovered', async (t) => {
  const insidersPage = { ...PAGE, id: 'T2', webSocketDebuggerUrl: 'ws://127.0.0.1:2/devtools/page/T2' };
  const { options, writePortFile } = setupDiscovery(t, {
    50001: { ua: APP_UA, targets: [PAGE, { ...PAGE, id: 'T3', url: 'https://example.com/' }] },
    50002: { ua: APP_UA.replace('2.43.0', '2.44.0'), targets: [insidersPage] }
  });
  writePortFile('stable', 50001);
  writePortFile('insiders', 50002);

  const probe = await probeActiveTargets(options);
  assert.deepEqual(probe.targets.map((target) => target.id), ['T1', 'T2']);
  assert.deepEqual([probe.port, probe.source, probe.appVersion], [50001, 'DevToolsActivePort(stable)', '2.43.0']);
  assert.deepEqual(probe.endpoints.map((endpoint) => [endpoint.port, endpoint.targets.length]), [[50001, 1], [50002, 1]]);
});

test('an endpoint that answers with no eligible page is reported, an unreachable one is not', async (t) => {
  const { options, writePortFile } = setupDiscovery(t, { 50001: { ua: APP_UA, targets: [] } });
  writePortFile('stable', 50001);
  writePortFile('insiders', 50002);
  const probe = await probeActiveTargets(options);
  assert.equal(probe.port, null);
  assert.deepEqual(probe.endpoints.map((endpoint) => endpoint.port), [50001]);
});
