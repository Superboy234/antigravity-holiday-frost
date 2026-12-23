import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createStudioServer } from '../sidecar/studio-server.mjs';
import * as studioModule from '../sidecar/studio-server.mjs';
import { readConfig, writeConfig } from '../src/config-store.mjs';

const TOKEN = 'unit-test-secret-token';

// Every server in this file: scratch config under os.tmpdir(), fixed test token, CDP bridge off,
// ephemeral loopback port. GET /api/status is never requested (it probes local CDP ports).
async function startStudio(t, options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-'));
  const cfgPath = path.join(tmpDir, 'holiday-frost.json');
  const studio = createStudioServer({ configPath: cfgPath, authToken: TOKEN, enableCdp: false, ...options });
  await new Promise((resolve) => studio.server.listen(0, '127.0.0.1', resolve));
  const { port } = studio.server.address();
  t.after(async () => {
    studio.server.closeAllConnections();
    await new Promise((resolve) => studio.server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
  return { ...studio, tmpDir, cfgPath, port, baseUrl: `http://127.0.0.1:${port}` };
}

// node:http instead of fetch: fetch does not let a caller choose the Host header.
function rawRequest(port, { method = 'GET', pathName = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: pathName, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') })
      );
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function postConfig(port, payload, headers = {}) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return rawRequest(port, {
    method: 'POST',
    pathName: '/api/config',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
      'X-Sidecar-Token': TOKEN,
      ...headers
    },
    body
  });
}

test('Sidecar Studio server enforces CSRF token and persists configuration', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-'));
  const cfgPath = path.join(tmpDir, 'holiday-frost.json');
  const { server, token } = createStudioServer({ configPath: cfgPath, authToken: 'unit-test-secret-token' });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Studio HTML page renders and embeds CSRF meta tag
    const htmlRes = await fetch(`${baseUrl}/?view=sidebar`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Holiday Frost Studio'));
    assert.ok(html.includes(`content="${token}"`));

    // 2. Engine JS is served cleanly
    const jsRes = await fetch(`${baseUrl}/engine-core.js`);
    assert.equal(jsRes.status, 200);
    const jsText = await jsRes.text();
    assert.ok(jsText.includes('__AG_HOLIDAY_FROST_CORE__'));

    // 3. GET /api/config returns defaults
    const getRes = await fetch(`${baseUrl}/api/config`);
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.config.theme, 'winter-frost');

    // 4. POST /api/config without token is rejected with 403
    const badRes = await fetch(`${baseUrl}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: 'aurora-ice' })
    });
    assert.equal(badRes.status, 403);

    // 5. POST /api/config with valid token persists normalized config
    const okRes = await fetch(`${baseUrl}/api/config`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sidecar-Token': token
      },
      body: JSON.stringify({ theme: 'aurora-ice', frostIntensity: 1.45 })
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.ok, true);
    assert.equal(okBody.config.theme, 'aurora-ice');
    assert.equal(okBody.config.frostIntensity, 1.45);

    const persisted = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(persisted.theme, 'aurora-ice');
    assert.equal(persisted.frostIntensity, 1.45);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('requests addressed to a non-loopback Host are refused on every route (DNS rebinding)', async (t) => {
  const { port, cfgPath } = await startStudio(t);
  const foreign = `attacker.example:${port}`;

  // The page that embeds the write token must not be served to a rebound hostname...
  const page = await rawRequest(port, { headers: { Host: foreign } });
  assert.equal(page.status, 403);
  assert.equal(page.text.includes(TOKEN), false, 'token leaked to a foreign Host');

  // ...nor the engine, nor the config...
  for (const pathName of ['/?view=sidebar', '/engine-core.js', '/api/config', '/nope']) {
    const res = await rawRequest(port, { pathName, headers: { Host: foreign } });
    assert.equal(res.status, 403, `GET ${pathName}`);
    assert.equal(res.text.includes(TOKEN), false);
    assert.equal(res.text.includes('holiday-frost.json'), false);
  }

  // ...and a write with the right token is refused before anything is persisted.
  const write = await postConfig(port, { enabled: false, injectSettingsPanel: false }, { Host: foreign });
  assert.equal(write.status, 403);
  assert.equal(fs.existsSync(cfgPath), false, 'config was written for a foreign Host');

  // Shapes a browser never sends as Host are refused too: user-info tricks, paths, look-alike names.
  for (const host of [
    `127.0.0.1@attacker.example:${port}`,
    `attacker.example@127.0.0.1:${port}`,
    `127.0.0.1.attacker.example:${port}`,
    `localhost.attacker.example:${port}`,
    `notlocalhost:${port}`,
    `127.0.0.1:${port}/x`
  ]) {
    const res = await rawRequest(port, { headers: { Host: host } });
    assert.equal(res.status, 403, `Host: ${JSON.stringify(host)}`);
    assert.equal(res.text.includes(TOKEN), false);
  }
});

test('a request with a missing or empty Host header is refused', async (t) => {
  const { port } = await startStudio(t);
  const rawExchange = (requestText) =>
    new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () => socket.write(requestText));
      let text = '';
      socket.setEncoding('utf8');
      socket.on('data', (chunk) => {
        text += chunk;
      });
      socket.on('end', () => resolve(text));
      socket.on('error', reject);
    });

  // HTTP/1.0 is the only way to omit Host (node itself answers 400 to HTTP/1.1 without one).
  for (const requestText of ['GET / HTTP/1.0\r\n\r\n', 'GET / HTTP/1.1\r\nHost:\r\nConnection: close\r\n\r\n']) {
    const reply = await rawExchange(requestText);
    assert.match(reply, /^HTTP\/1\.1 403 /, JSON.stringify(requestText));
    assert.equal(reply.includes(TOKEN), false);
  }
});

test('loopback Host names keep working whatever port they carry', async (t) => {
  const { port } = await startStudio(t);
  // Hostname only: Antigravity proxies plugin://<authority> to http://localhost|127.0.0.1:<port>,
  // and a forwarded port must not lock the Studio out.
  for (const host of [
    `127.0.0.1:${port}`,
    `localhost:${port}`,
    `LOCALHOST:${port}`,
    `[::1]:${port}`,
    `studio.localhost:${port}`,
    'localhost',
    '127.0.0.1:1'
  ]) {
    const page = await rawRequest(port, { headers: { Host: host } });
    assert.equal(page.status, 200, `GET / with Host ${host}`);
    assert.ok(page.text.includes(`content="${TOKEN}"`));
  }
});

test('a write carrying a foreign Origin is refused even with a loopback Host and a valid token', async (t) => {
  const { port, cfgPath } = await startStudio(t);

  for (const origin of [
    'http://attacker.example',
    `http://attacker.example:${port}`,
    'https://localhost.attacker.example',
    'null',
    'file://',
    'chrome-extension://abcdefghijklmnop'
  ]) {
    const res = await postConfig(port, { enabled: false }, { Origin: origin });
    assert.equal(res.status, 403, `Origin: ${origin}`);
    assert.equal(fs.existsSync(cfgPath), false, `config was written for Origin ${origin}`);
  }

  // Same-origin browser writes, Antigravity's plugin:// frame, and non-browser clients (no Origin) pass.
  const allowed = [
    `http://127.0.0.1:${port}`,
    `http://localhost:${port}`,
    `http://[::1]:${port}`,
    `http://studio.localhost:${port}`,
    `plugin://antigravity-holiday-frost--studio-${port}`,
    undefined
  ];
  for (const [index, origin] of allowed.entries()) {
    const snowDensity = 1 + (index + 1) / 10;
    const res = await postConfig(port, { snowDensity }, origin === undefined ? {} : { Origin: origin });
    assert.equal(res.status, 200, `Origin: ${origin}`);
    assert.equal(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).snowDensity, snowDensity);
  }
});

test('GET /api/config names the config file without disclosing its absolute path', async (t) => {
  const { baseUrl, tmpDir } = await startStudio(t);
  const res = await fetch(`${baseUrl}/api/config`);
  assert.equal(res.status, 200);
  const body = await res.json();

  // Still a human-readable location for the page's status line...
  assert.equal(typeof body.configPath, 'string');
  assert.ok(body.configPath.endsWith('holiday-frost.json'), body.configPath);
  // ...but not the absolute path, which carries the OS account name.
  assert.equal(path.isAbsolute(body.configPath), false, body.configPath);
  assert.equal(body.configPath.includes(os.homedir()), false, body.configPath);
  assert.equal(body.configPath.includes(tmpDir), false, body.configPath);
  assert.equal(JSON.stringify(body).includes(JSON.stringify(os.homedir()).slice(1, -1)), false);
});

test('describeConfigPath abbreviates the home directory and otherwise keeps only the file name', () => {
  const home = path.resolve('/home/alice');
  const inHome = path.join(home, '.gemini', 'antigravity', 'holiday-frost.json');
  assert.equal(studioModule.describeConfigPath(inHome, home), '~/.gemini/antigravity/holiday-frost.json');
  // Outside the home directory (AG_HOLIDAY_FROST_CONFIG, another drive): file name only.
  assert.equal(studioModule.describeConfigPath(path.resolve('/srv/shared/frost.json'), home), 'frost.json');
  // A sibling whose name merely starts like the home directory is not "inside" it.
  assert.equal(studioModule.describeConfigPath(path.resolve('/home/alice2/frost.json'), home), 'frost.json');
});

test('POST /api/config ignores invalid values per key and never resets stored settings', async (t) => {
  const { port, cfgPath } = await startStudio(t);
  writeConfig({ theme: 'aurora-ice', frostIntensity: 1.5, meltCharCount: 40, typingMelt: false }, cfgPath);

  // One valid field among invalid ones: the valid one is applied, the others leave the file alone.
  const mixed = await postConfig(port, {
    theme: 'nope',
    frostIntensity: 'abc',
    enabled: 'maybe',
    typingMelt: 1,
    meltCharCount: null,
    gradientAngle: true,
    primaryColor: 'red',
    cornerStyle: ['frost-ferns'],
    snowDensity: 1.3
  });
  assert.equal(mixed.status, 200);
  const mixedBody = JSON.parse(mixed.text);
  assert.deepEqual(
    [...mixedBody.rejected].sort(),
    ['cornerStyle', 'enabled', 'frostIntensity', 'gradientAngle', 'meltCharCount', 'primaryColor', 'theme', 'typingMelt']
  );
  let stored = readConfig(cfgPath);
  assert.equal(stored.snowDensity, 1.3, 'the valid field next to invalid ones must be saved');
  assert.equal(stored.theme, 'aurora-ice', 'invalid theme reset the stored one');
  assert.equal(stored.frostIntensity, 1.5, 'invalid frostIntensity reset the stored one');
  assert.equal(stored.meltCharCount, 40, 'null meltCharCount replaced the stored one');
  assert.equal(stored.typingMelt, false, 'invalid typingMelt reset the stored one');
  assert.equal(stored.enabled, true);
  assert.equal(stored.gradientAngle, 135);
  assert.equal(stored.primaryColor, '#7DD3FC');
  assert.deepEqual(mixedBody.config, stored, 'the response carries what is stored now');

  // Nothing valid at all: answered, reported, and the file is not rewritten.
  const before = fs.readFileSync(cfgPath, 'utf8');
  const mtimeBefore = fs.statSync(cfgPath).mtimeMs;
  const none = await postConfig(port, { theme: 'nope', frostIntensity: 'abc' });
  assert.equal(none.status, 200);
  assert.deepEqual(JSON.parse(none.text).rejected, ['theme', 'frostIntensity']);
  assert.equal(fs.readFileSync(cfgPath, 'utf8'), before);
  assert.equal(fs.statSync(cfgPath).mtimeMs, mtimeBefore, 'a request that changes nothing must not touch the file');

  // Values the normaliser understands are still accepted in their loose forms, and ranges still clamp.
  const loose = await postConfig(port, { enabled: 'false', frostIntensity: '1.2', primaryColor: '#abc', snowDensity: 99 });
  assert.equal(loose.status, 200);
  assert.deepEqual(JSON.parse(loose.text).rejected, []);
  stored = readConfig(cfgPath);
  assert.equal(stored.enabled, false);
  assert.equal(stored.frostIntensity, 1.2);
  assert.equal(stored.primaryColor, '#AABBCC');
  assert.equal(stored.snowDensity, 2);

  // Unknown keys (a newer page, preset metadata) are skipped without complaint; prototypes stay clean.
  const unknown = await postConfig(
    port,
    '{"futureSetting":1,"meta":{"name":"x"},"version":99,"__proto__":{"polluted":true},"theme":"sakura-drift"}'
  );
  assert.equal(unknown.status, 200);
  assert.deepEqual(JSON.parse(unknown.text).rejected, []);
  assert.equal(readConfig(cfgPath).theme, 'sakura-drift');
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(cfgPath, 'utf8')), 'futureSetting'), false);
});

test('POST /api/config answers 400 to JSON that is not an object and to malformed JSON', async (t) => {
  const { port, cfgPath } = await startStudio(t);
  writeConfig({ theme: 'aurora-ice' }, cfgPath);
  const before = fs.readFileSync(cfgPath, 'utf8');

  for (const body of ['[1,2]', '123', '"str"', 'null', 'true', '{bad', '{"theme":"sakura-drift"} trailing']) {
    const res = await postConfig(port, body);
    assert.equal(res.status, 400, `body ${body}`);
    assert.equal(typeof JSON.parse(res.text).error, 'string');
  }
  assert.equal(fs.readFileSync(cfgPath, 'utf8'), before);
});

test('POST /api/config with an empty body is a no-op that does not create the config file', async (t) => {
  const { port, cfgPath } = await startStudio(t);
  for (const body of ['', '{}', '  ']) {
    const res = await postConfig(port, body);
    assert.equal(res.status, 200, `body ${JSON.stringify(body)}`);
    const parsed = JSON.parse(res.text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.config.theme, 'winter-frost');
  }
  assert.equal(fs.existsSync(cfgPath), false);
});

test('POST /api/config answers an oversized body with 413 instead of resetting the connection', async (t) => {
  const { port, baseUrl, cfgPath } = await startStudio(t);
  writeConfig({ theme: 'aurora-ice' }, cfgPath);

  // Over the 64 KB limit: the upload is drained and answered, so the client reads a real status.
  const big = await fetch(`${baseUrl}/api/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Sidecar-Token': TOKEN },
    body: JSON.stringify({ theme: 'winter-frost', pad: 'x'.repeat(70 * 1024) })
  });
  assert.equal(big.status, 413);
  assert.equal(typeof (await big.json()).error, 'string');
  assert.equal(readConfig(cfgPath).theme, 'aurora-ice');

  // A declared length far beyond anything sensible is refused before a single body byte is read.
  const declared = await new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/api/config',
        agent: false,
        headers: { 'Content-Type': 'application/json', 'Content-Length': 512 * 1024 * 1024, 'X-Sidecar-Token': TOKEN }
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode, connection: res.headers.connection }));
        req.destroy(); // nothing was uploaded; do not leave the half-sent request open
      }
    );
    req.on('error', (err) => (req.destroyed ? undefined : reject(err)));
    req.flushHeaders();
  });
  assert.equal(declared.status, 413);
  assert.equal(declared.connection, 'close');

  // An endless chunked upload is cut off at the hard cap: whether the client manages to read the 413
  // or only sees the connection close is up to the OS, but the server must not buffer it or die.
  const endless = await new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      method: 'POST',
      path: '/api/config',
      agent: false,
      headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked', 'X-Sidecar-Token': TOKEN }
    });
    const megabyte = Buffer.alloc(1024 * 1024, 0x20);
    let sent = 0;
    const timer = setInterval(() => {
      if (sent++ < 12 && !req.destroyed) req.write(megabyte, () => {});
    }, 5);
    const done = (outcome) => {
      clearInterval(timer);
      req.destroy();
      resolve(outcome);
    };
    req.on('response', (res) => {
      res.resume();
      done(res.statusCode);
    });
    req.on('error', () => done('closed'));
  });
  assert.ok(endless === 413 || endless === 'closed', `endless upload ended with ${endless}`);
  assert.equal(readConfig(cfgPath).theme, 'aurora-ice');

  // The server is still healthy afterwards.
  const ok = await postConfig(port, { theme: 'sakura-drift' });
  assert.equal(ok.status, 200);
  assert.equal(readConfig(cfgPath).theme, 'sakura-drift');
});

test('a failed save is a generic 500 for the client and a detailed line in the server log', async (t) => {
  // A regular file where the config directory should be: nothing can ever be written below it,
  // however the store goes about saving.
  const blockerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-blocked-'));
  t.after(() => fs.rmSync(blockerDir, { recursive: true, force: true }));
  const blocker = path.join(blockerDir, 'not-a-directory');
  fs.writeFileSync(blocker, 'x');
  const logged = [];
  const { port } = await startStudio(t, {
    configPath: path.join(blocker, 'holiday-frost.json'),
    logError: (line) => logged.push(line)
  });
  const secretDirName = path.basename(blockerDir);

  const failed = await postConfig(port, { snowDensity: 1.2 });
  assert.equal(failed.status, 500, 'a server-side failure is not a client error');
  assert.deepEqual(JSON.parse(failed.text), { error: 'Could not save configuration' });
  for (const leak of [secretDirName, 'not-a-directory', os.homedir(), '.tmp', 'mkdir', 'rename']) {
    assert.equal(failed.text.includes(leak), false, `response leaks ${leak}`);
  }

  // The operator still gets the real reason, path included, on the server side.
  assert.equal(logged.length, 1);
  assert.match(logged[0], /^\[sidecar\] POST \/api\/config failed: /);
  assert.ok(logged[0].includes(secretDirName), logged[0]);

  // A save that keeps failing (slider drag) does not flood the log.
  for (let i = 0; i < 5; i++) assert.equal((await postConfig(port, { snowDensity: 1.3 })).status, 500);
  assert.equal(logged.length, 1);

  // Client errors keep their own status and message, and are not logged.
  const badUrl = await rawRequest(port, { pathName: '//[' });
  assert.equal(badUrl.status, 400);
  const bad = await postConfig(port, '[1]');
  assert.equal(bad.status, 400);
  assert.equal(JSON.parse(bad.text).error, 'Config payload must be a JSON object');
  const noToken = await postConfig(port, { snowDensity: 1.2 }, { 'X-Sidecar-Token': 'wrong' });
  assert.equal(noToken.status, 403);
  assert.equal(logged.length, 1);
});

test('suppressed failures are counted in the next log line', async (t) => {
  const blockerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-blocked-'));
  t.after(() => fs.rmSync(blockerDir, { recursive: true, force: true }));
  const blocker = path.join(blockerDir, 'not-a-directory');
  fs.writeFileSync(blocker, 'x');
  const logged = [];
  const { port } = await startStudio(t, {
    configPath: path.join(blocker, 'holiday-frost.json'),
    logError: (line) => logged.push(line),
    errorLogIntervalMs: 5000
  });

  // Only the clock is faked: on a busy machine three real requests can outlast any short interval.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (let i = 0; i < 3; i++) await postConfig(port, { snowDensity: 1.2 });
  assert.equal(logged.length, 1);
  t.mock.timers.tick(5000);
  await postConfig(port, { snowDensity: 1.2 });
  assert.equal(logged.length, 2);
  assert.match(logged[1], /2 more since the last report/);
});

test('every response forbids MIME sniffing', async (t) => {
  const { port } = await startStudio(t);
  const responses = {
    'GET /': await rawRequest(port),
    'GET /?view=sidebar': await rawRequest(port, { pathName: '/?view=sidebar' }),
    'GET /engine-core.js': await rawRequest(port, { pathName: '/engine-core.js' }),
    'GET /api/config': await rawRequest(port, { pathName: '/api/config' }),
    'GET /missing (404)': await rawRequest(port, { pathName: '/missing' }),
    'GET / foreign Host (403)': await rawRequest(port, { headers: { Host: 'attacker.example' } }),
    'POST /api/config (200)': await postConfig(port, { snowDensity: 1.1 }),
    'POST /api/config (400)': await postConfig(port, '[1]')
  };
  for (const [label, res] of Object.entries(responses)) {
    assert.equal(res.headers['x-content-type-options'], 'nosniff', label);
  }
  // The declared types are the ones a browser must stick to.
  assert.match(responses['GET /'].headers['content-type'], /^text\/html; charset=utf-8$/);
  assert.match(responses['GET /engine-core.js'].headers['content-type'], /^application\/javascript; charset=utf-8$/);
  assert.match(responses['GET /api/config'].headers['content-type'], /^application\/json; charset=utf-8$/);
});

test('a standalone Studio page cannot be framed; the one embedded by Antigravity can', async (t) => {
  // The page carries its own write token, so a click inside a foreign frame would be an authenticated save.
  const standalone = await startStudio(t);
  for (const pathName of ['/', '/?view=sidebar']) {
    const page = await rawRequest(standalone.port, { pathName });
    assert.equal(page.status, 200);
    assert.equal(page.headers['content-security-policy'], "frame-ancestors 'none'", pathName);
  }

  // Antigravity shows the sidecar page inside a frame of its own: no framing rule may reach it.
  const embedded = await startStudio(t, { embedded: true });
  const page = await rawRequest(embedded.port);
  assert.equal(page.status, 200);
  assert.equal(page.headers['content-security-policy'], undefined);
  assert.equal(page.headers['x-frame-options'], undefined);
});

test('GET /engine-core.js follows the file on disk and survives a moment without it', async (t) => {
  const enginePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-studio-engine-')), 'engine-core.js');
  t.after(() => fs.rmSync(path.dirname(enginePath), { recursive: true, force: true }));
  fs.writeFileSync(enginePath, '/* engine one */', 'utf8');
  const { port } = await startStudio(t, { enginePath });
  const engine = () => rawRequest(port, { pathName: '/engine-core.js' });
  assert.equal((await engine()).text, '/* engine one */');

  // What `git pull` from the in-app updater does while the Studio keeps running.
  fs.writeFileSync(enginePath, '/* engine two, updated */', 'utf8');
  assert.equal((await engine()).text, '/* engine two, updated */', 'still serves the engine read at startup');

  // git replaces a file by deleting and recreating it: a request in between gets the last good copy.
  fs.rmSync(enginePath);
  const between = await engine();
  assert.equal(between.status, 200);
  assert.equal(between.text, '/* engine two, updated */');

  fs.writeFileSync(enginePath, '/* engine three */', 'utf8');
  assert.equal((await engine()).text, '/* engine three */');
});
