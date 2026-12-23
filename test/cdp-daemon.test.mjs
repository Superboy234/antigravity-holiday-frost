import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as daemon from '../antigravity/cdp-daemon.mjs';

/*
 * Importing cdp-daemon.mjs is side-effect free (main() only runs when it is the entry point).
 * Nothing here starts a daemon, spawns a restart or touches the real pid file under ~/.gemini:
 * every path is inside a fresh os.tmpdir() directory and every process query is a fake.
 */

function makeTempDir(t, prefix = 'ag-hf-daemon-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// --- cdp-6: entry-point detection ---------------------------------------------------------------------

test('isMainModule recognises the script when it is started through a junction or symlink', (t) => {
  const dir = makeTempDir(t);
  const realDir = path.join(dir, 'real');
  const linkDir = path.join(dir, 'link');
  fs.mkdirSync(realDir);
  fs.writeFileSync(path.join(realDir, 'entry.mjs'), '// probe\n', 'utf8');
  // 'junction' needs no privilege on Windows and is an ordinary directory symlink elsewhere
  fs.symlinkSync(realDir, linkDir, 'junction');

  const viaLink = path.join(linkDir, 'entry.mjs'); // what process.argv[1] holds
  const realFile = fs.realpathSync(path.join(realDir, 'entry.mjs')); // what import.meta.url resolves to

  // The comparison the daemon used to make: unresolved argv path against the real path
  assert.notEqual(path.resolve(viaLink), realFile);

  assert.equal(typeof daemon.isMainModule, 'function');
  assert.equal(daemon.isMainModule(viaLink, realFile), true);
  assert.equal(daemon.isMainModule(realFile, realFile), true);
  assert.equal(daemon.isMainModule(path.join(realDir, 'other.mjs'), realFile), false);
  assert.equal(daemon.isMainModule(path.join(dir, 'missing', 'entry.mjs'), realFile), false);
});

test('isMainModule is false without an argv path and falls back to resolved paths when realpath fails', () => {
  const failingRealpath = () => {
    throw new Error('ENOENT');
  };
  assert.equal(daemon.isMainModule(undefined, '/repo/antigravity/cdp-daemon.mjs'), false);
  assert.equal(daemon.isMainModule('', '/repo/antigravity/cdp-daemon.mjs'), false);

  const here = path.resolve('some', 'dir', 'cdp-daemon.mjs');
  assert.equal(daemon.isMainModule(path.join('some', 'dir', 'cdp-daemon.mjs'), here, { realpath: failingRealpath }), true);

  // Windows paths compare case-insensitively, everything else exactly
  const upper = path.resolve('Some', 'Dir', 'CDP-Daemon.mjs');
  assert.equal(daemon.isMainModule(upper, here, { realpath: failingRealpath, platform: 'win32' }), true);
  assert.equal(daemon.isMainModule(upper, here, { realpath: failingRealpath, platform: 'linux' }), false);
});

test('importing the daemon module from another entry point does not run it', () => {
  // install.mjs imports PID_FILE_PATH from this module: that import must stay inert
  assert.equal(typeof daemon.PID_FILE_PATH, 'string');
  assert.equal(daemon.isMainModule(process.argv[1], new URL('../antigravity/cdp-daemon.mjs', import.meta.url)), false);
});
