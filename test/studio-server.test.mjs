import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStudioServer } from '../sidecar/studio-server.mjs';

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
