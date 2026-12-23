import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT, changesNeedDaemonRestart, getLocalBuildInfo, readLocalPackageVersion } from '../antigravity/updater.mjs';
import { getSourceBundleSignature } from '../antigravity/cdp-bridge.mjs';

// Set for the nested run below so the copied test file does not copy itself again.
const NESTED_RUN = process.env.AG_HF_NESTED_UPDATER_TEST === '1';

test('readLocalPackageVersion and getLocalBuildInfo read repo metadata cleanly', async () => {
  const version = readLocalPackageVersion();
  assert.match(version, /^\d+\.\d+\.\d+$/);

  const info = await getLocalBuildInfo();
  assert.equal(info.version, version);

  // Follow reality instead of requiring a clone: a Release ZIP / tarball has no .git, and a
  // checkout git refuses to read (git missing, foreign owner in a container) has no commit.
  const hasGit = fs.existsSync(path.join(REPO_ROOT, '.git'));
  assert.equal(info.isGitRepo, hasGit);
  const head = hasGit
    ? spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true })
    : null;
  if (head && head.status === 0) {
    assert.match(info.commit, /^[0-9a-f]{4,40}$/);
    assert.equal(info.commit, head.stdout.trim());
  } else {
    assert.equal(info.commit, null);
  }
  if (!hasGit) {
    assert.equal(info.branch, null);
    assert.equal(info.dirty, false);
  }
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

test('a daemon restart is needed exactly when code the daemon has loaded may have changed', () => {
  // Follow the daemon's own imports, so a module added later cannot be forgotten.
  const loaded = new Set();
  const visit = (file) => {
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, '/');
    if (loaded.has(rel)) return;
    loaded.add(rel);
    const source = fs.readFileSync(file, 'utf8');
    for (const [, spec] of source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      visit(path.resolve(path.dirname(file), spec));
    }
  };
  visit(path.join(REPO_ROOT, 'antigravity', 'cdp-daemon.mjs'));
  assert.ok(loaded.has('src/config.mjs'), 'precondition: indirect imports are followed');
  for (const file of loaded) assert.equal(changesNeedDaemonRestart([file]), true, file);

  assert.equal(changesNeedDaemonRestart(['README.md', 'antigravity/some-new-module.mjs']), true);
  assert.equal(changesNeedDaemonRestart(['src/some/nested-module.mjs']), true);

  // Read from disk on every injection, or never loaded by the daemon.
  assert.equal(
    changesNeedDaemonRestart([
      'src/engine-core.js',
      'antigravity/runtime-bootstrap.js',
      'antigravity/install.mjs',
      'package.json',
      'README.md',
      'sidecar/studio-server.mjs',
      'test/updater.test.mjs'
    ]),
    false
  );
  assert.equal(changesNeedDaemonRestart([]), false);
});

test(
  'this test file passes in a tree without .git (Release ZIP / tarball install)',
  { skip: NESTED_RUN ? 'already running inside the copied tree' : false },
  () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-zip-'));
    try {
      for (const dir of ['antigravity', 'src']) {
        fs.cpSync(path.join(REPO_ROOT, dir), path.join(tmp, dir), { recursive: true });
      }
      fs.copyFileSync(path.join(REPO_ROOT, 'package.json'), path.join(tmp, 'package.json'));
      fs.mkdirSync(path.join(tmp, 'test'));
      fs.copyFileSync(
        path.join(REPO_ROOT, 'test', 'updater.test.mjs'),
        path.join(tmp, 'test', 'updater.test.mjs')
      );
      assert.equal(fs.existsSync(path.join(tmp, '.git')), false);

      const env = { ...process.env, AG_HF_NESTED_UPDATER_TEST: '1' };
      delete env.NODE_TEST_CONTEXT;
      const res = spawnSync(process.execPath, ['--test', 'test/updater.test.mjs'], {
        cwd: tmp,
        env,
        encoding: 'utf8',
        windowsHide: true,
        timeout: 60000
      });
      assert.equal(res.status, 0, `node --test failed without .git:\n${res.stdout}\n${res.stderr}`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
);
