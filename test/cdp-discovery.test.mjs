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
  fetchJsonTargets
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
