import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createStudioServer } from '../sidecar/studio-server.mjs';
import * as studioModule from '../sidecar/studio-server.mjs';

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
