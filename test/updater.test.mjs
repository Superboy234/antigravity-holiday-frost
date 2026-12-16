import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getLocalBuildInfo, readLocalPackageVersion } from '../antigravity/updater.mjs';
import { getSourceBundleSignature } from '../antigravity/cdp-bridge.mjs';

test('readLocalPackageVersion and getLocalBuildInfo read repo metadata cleanly', async () => {
  const version = readLocalPackageVersion();
  assert.match(version, /^\d+\.\d+\.\d+$/);

  const info = await getLocalBuildInfo();
  assert.equal(info.version, version);
  assert.equal(info.isGitRepo, true);
  assert.ok(typeof info.commit === 'string' && info.commit.length >= 6);
});

test('getLocalBuildInfo handles non-git directories gracefully', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-nongit-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '9.9.9' }), 'utf8');
    const info = await getLocalBuildInfo(tmp);
    assert.equal(info.version, '9.9.9');
    assert.equal(info.isGitRepo, false);
    assert.equal(info.commit, null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('getSourceBundleSignature returns stable non-zero signature string', () => {
  const sig1 = getSourceBundleSignature();
  const sig2 = getSourceBundleSignature();
  assert.equal(sig1, sig2);
  assert.equal(sig1.split('|').length, 3);
  assert.ok(!sig1.includes('0:0'));
});
