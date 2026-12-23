/**
 * Start-up and shutdown helpers of sidecar/studio-server.mjs. The entrypoint itself is never run here:
 * only the functions it is built from, plus createStudioServer on an ephemeral loopback port with a
 * scratch config, a test token and no real CDP bridge.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import * as studioModule from '../sidecar/studio-server.mjs';

const { createStudioServer } = studioModule;
const TOKEN = 'unit-test-secret-token';

function scratchConfig(t) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-entry-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  return path.join(tmpDir, 'holiday-frost.json');
}

// Whatever a test does or fails to do, its server must not keep the test process alive.
function studioFor(t, options = {}) {
  const studio = createStudioServer({ configPath: scratchConfig(t), authToken: TOKEN, enableCdp: false, ...options });
  t.after(() => {
    studio.server.closeAllConnections();
    if (studio.server.listening) studio.server.close();
  });
  return studio;
}

const listen = (server, port = 0) =>
  new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server.address().port);
    });
  });

test('resolveStudioPort: Antigravity port first, then --port in both spellings, then 8791', () => {
  const pick = (argv = [], env = {}) => studioModule.resolveStudioPort({ argv, env });

  assert.deepEqual(pick(), { port: 8791, source: 'default', warning: null, error: null });
  assert.deepEqual(pick(['--port', '9000']), { port: 9000, source: 'flag', warning: null, error: null });
  assert.equal(pick(['--port=9000']).port, 9000, '--port=N was silently ignored');
  assert.equal(pick(['--with-cdp', '--port=9100']).port, 9100);
  assert.equal(pick(['--port=9000', '--port=9001']).port, 9000, 'the first --port wins');

  // 0 asks the OS for any free port; that is only meaningful for the command-line flag.
  assert.deepEqual(pick(['--port', '0']), { port: 0, source: 'flag', warning: null, error: null });
  assert.equal(pick(['--port=0']).port, 0);

  // The port Antigravity allocated always wins: the app only looks there.
  const env = { ANTIGRAVITY_SIDECAR_WEB_PORT: ' 45123 ' };
  assert.deepEqual(pick(['--port=9000'], env), { port: 45123, source: 'env', warning: null, error: null });
});

test('resolveStudioPort: an unusable value is reported, never skipped silently', () => {
  const pick = (argv = [], env = {}) => studioModule.resolveStudioPort({ argv, env });

  // A broken environment value falls back as before, but now says so.
  for (const raw of ['0', 'abc', '70000', '-1', '12abc', '8791.5']) {
    const viaDefault = pick([], { ANTIGRAVITY_SIDECAR_WEB_PORT: raw });
    assert.equal(viaDefault.port, 8791, raw);
    assert.equal(viaDefault.source, 'default', raw);
    assert.equal(viaDefault.error, null, raw);
    assert.match(viaDefault.warning, /ANTIGRAVITY_SIDECAR_WEB_PORT/, raw);
    assert.ok(viaDefault.warning.includes(JSON.stringify(raw)), viaDefault.warning);

    const viaFlag = pick(['--port=9000'], { ANTIGRAVITY_SIDECAR_WEB_PORT: raw });
    assert.equal(viaFlag.port, 9000, raw);
    assert.equal(viaFlag.source, 'flag', raw);
  }
  assert.equal(pick([], { ANTIGRAVITY_SIDECAR_WEB_PORT: '   ' }).warning, null, 'an empty variable is simply unset');

  // A port the user typed and that cannot be used is an error, not a quiet start on 8791.
  for (const argv of [
    ['--port=abc'],
    ['--port', '70000'],
    ['--port=65536'],
    ['--port'],
    ['--port', '--with-cdp'],
    ['--port=12abc'],
    ['--port=-1'],
    ['--port='],
    ['--port', '9000.5']
  ]) {
    const result = pick(argv);
    assert.equal(result.port, null, argv.join(' '));
    assert.match(result.error, /--port/, argv.join(' '));
    assert.match(result.error, /0.+65535/, argv.join(' '));
  }
  assert.equal(pick(['--port=65535']).port, 65535);
});

test('describeListenError explains a busy port in one line', () => {
  const busy = Object.assign(new Error('listen EADDRINUSE: address already in use 127.0.0.1:8791'), {
    code: 'EADDRINUSE'
  });
  const line = studioModule.describeListenError(busy, 8791);
  assert.match(line, /127\.0\.0\.1:8791/);
  assert.match(line, /already in use/);
  assert.match(line, /EADDRINUSE/);
  assert.match(line, /--port/, 'tells the user how to pick another port');
  assert.equal(line.includes('\n'), false, 'one line, no stack trace');

  const denied = studioModule.describeListenError(Object.assign(new Error('listen EACCES'), { code: 'EACCES' }), 80);
  assert.match(denied, /127\.0\.0\.1:80\b/);
  assert.match(denied, /EACCES/);
  assert.equal(denied.includes('\n'), false);

  const other = studioModule.describeListenError(new Error('boom'), 8791);
  assert.match(other, /boom/);
  assert.equal(other.includes('\n'), false);
});

test('closeStudioServer ends at once even with an idle keep-alive and a stalled upload open', async (t) => {
  const { server } = studioFor(t);
  const port = await listen(server);

  const openSocket = (text) =>
    new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () => {
        socket.write(text);
        resolve(socket);
      });
      socket.on('error', reject);
    });
  // 1. A keep-alive connection that has finished a request and sits idle.
  const idle = await openSocket('GET /api/config HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n');
  await new Promise((resolve) => idle.once('data', resolve));
  // 2. A request whose body never arrives: server.close() alone waits for it (up to requestTimeout, 300 s).
  const stalled = await openSocket(
    `POST /api/config HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n` +
      `X-Sidecar-Token: ${TOKEN}\r\nContent-Length: 500\r\n\r\n{"theme":`
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  const closed = [idle, stalled].map(
    (socket) =>
      new Promise((resolve) => {
        socket.on('error', () => {});
        socket.once('close', resolve);
      })
  );
  t.after(() => {
    idle.destroy();
    stalled.destroy();
  });

  const started = Date.now();
  await Promise.race([
    studioModule.closeStudioServer(server),
    new Promise((_, reject) => setTimeout(() => reject(new Error('server did not close within 1 s')), 1000))
  ]);
  assert.ok(Date.now() - started < 1000);
  assert.equal(server.listening, false);
  await Promise.all(closed); // both client sockets were dropped by the server

  // Closing twice, or closing a server that never listened, resolves as well.
  await studioModule.closeStudioServer(server);
  await studioModule.closeStudioServer(studioFor(t).server);
});

function fakeBridge() {
  const calls = [];
  return {
    calls,
    start: () => calls.push(['start']),
    stop: () => calls.push(['stop']),
    getStatus: () => ({ port: null, source: null, connectedTargets: 0 }),
    broadcastConfig: async (cfg) => {
      calls.push(['broadcastConfig', cfg]);
    }
  };
}

test('the CDP bridge starts only once the port is bound, gets saved configs, and stops on close', async (t) => {
  const bridge = fakeBridge();
  // enableCdp stays false in every test, so the real bridge cannot be constructed whatever happens to
  // the createBridge option.
  const studio = studioFor(t, { createBridge: () => bridge });
  assert.equal(studio.cdpBridge, bridge);
  assert.deepEqual(bridge.calls, [], 'the bridge must not start before the server listens');

  const port = await listen(studio.server);
  assert.deepEqual(bridge.calls, [['start']]);

  const post = (payload) =>
    fetch(`http://127.0.0.1:${port}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sidecar-Token': TOKEN },
      body: JSON.stringify(payload)
    });
  const saved = await (await post({ theme: 'aurora-ice' })).json();
  assert.equal(bridge.calls.length, 2);
  assert.equal(bridge.calls[1][0], 'broadcastConfig');
  assert.deepEqual(bridge.calls[1][1], saved.config);

  await (await post({ theme: 'nope' })).json();
  assert.equal(bridge.calls.length, 2, 'a request that stores nothing is not broadcast');

  await studioModule.closeStudioServer(studio.server);
  assert.deepEqual(bridge.calls.at(-1), ['stop']);
  assert.equal(bridge.calls.filter(([name]) => name === 'start').length, 1);
});

test('a server that cannot bind its port never starts the CDP bridge', async (t) => {
  const blocker = net.createServer();
  const port = await listen(blocker);
  t.after(() => new Promise((resolve) => blocker.close(resolve)));

  const bridge = fakeBridge();
  const { server } = studioFor(t, { createBridge: () => bridge });
  const err = await listen(server, port).then(
    () => null,
    (error) => error
  );
  assert.equal(err?.code, 'EADDRINUSE');
  assert.match(studioModule.describeListenError(err, port), new RegExp(`127\\.0\\.0\\.1:${port}.*already in use`));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(
    bridge.calls.some(([name]) => name === 'start'),
    false,
    'the bridge attached to the app although the server never came up'
  );
});

test('isManagedSidecar: either variable of the Antigravity sidecar contract marks a managed process', () => {
  const { isManagedSidecar } = studioModule;
  assert.equal(isManagedSidecar({}), false);
  assert.equal(isManagedSidecar({ ANTIGRAVITY_SIDECAR_WEB_PORT: ' ', ANTIGRAVITY_SIDECAR_UI_TOKEN: '' }), false);
  assert.equal(isManagedSidecar({ ANTIGRAVITY_SIDECAR_WEB_PORT: '45123' }), true);
  assert.equal(isManagedSidecar({ ANTIGRAVITY_SIDECAR_UI_TOKEN: 'x' }), true);
});

test('the bridge receives the config path and the restart callback', (t) => {
  const built = [];
  const createBridge = (options) => {
    built.push(options);
    return fakeBridge();
  };
  const onRestartRequested = () => {};

  assert.equal(studioFor(t, { onRestartRequested }).cdpBridge, null, 'no bridge unless asked for');

  const configPath = scratchConfig(t);
  studioFor(t, { configPath, createBridge, onRestartRequested });
  assert.equal(built.length, 1);
  assert.equal(built[0].configPath, configPath);
  assert.equal(built[0].onRestartRequested, onRestartRequested, 'an update that needs a restart would go unnoticed');
});

test('an update that needs a restart ends a managed sidecar with a failure and only informs a terminal user', () => {
  const run = (managed) => {
    const calls = [];
    studioModule.createRestartHandler({
      managed,
      stop: (code) => calls.push(['stop', code]),
      logError: (line) => calls.push(['log', line])
    })();
    return calls;
  };

  // restart_policy "on-failure" starts the updated files again, but only after a non-zero exit.
  const managed = run(true);
  assert.deepEqual(managed.at(-1), ['stop', 1]);

  // Nothing would bring a Studio started by hand back: it keeps running and says what to do.
  const standalone = run(false);
  assert.equal(standalone.length, 1);
  assert.equal(standalone[0][0], 'log');
  assert.match(standalone[0][1], /restart/i);
});

test('isEntryScript recognises the server when it is started through a junction or symlink', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-link-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const realDir = path.join(dir, 'real');
  const linkDir = path.join(dir, 'link');
  fs.mkdirSync(realDir);
  fs.writeFileSync(path.join(realDir, 'entry.mjs'), '// probe\n', 'utf8');
  // 'junction' needs no privilege on Windows and is an ordinary directory symlink elsewhere.
  fs.symlinkSync(realDir, linkDir, 'junction');
  const moduleFile = fs.realpathSync(path.join(realDir, 'entry.mjs')); // what import.meta.url resolves to

  const { isEntryScript } = studioModule;
  assert.equal(isEntryScript(path.join(linkDir, 'entry.mjs'), moduleFile), true);
  assert.equal(isEntryScript(moduleFile, moduleFile), true);
  assert.equal(isEntryScript(path.join(realDir, 'other.mjs'), moduleFile), false);
  assert.equal(isEntryScript(undefined, moduleFile), false);
});
