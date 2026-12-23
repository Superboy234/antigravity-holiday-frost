/**
 * End-to-end tests for antigravity/updater.mjs against throw-away git repositories.
 *
 * Everything lives under one mkdtemp directory in os.tmpdir(): a local repository acts as `origin`,
 * and each test works on its own copy of a clone. No test talks to the real origin or the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { applyUpdate, checkForUpdates, getLocalBuildInfo, undoPartialUpdate } from '../antigravity/updater.mjs';

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-updater-'));

// Isolate every git process (ours and the updater's) from the developer's environment. Inherited
// GIT_DIR / GIT_INDEX_FILE (set while a git hook runs) would redirect the commands below to the
// real repository, and a global config can add hooks, signing, URL rewrites or credential helpers.
for (const key of Object.keys(process.env)) {
  if (/^GIT_/i.test(key) || /^SSH_ASKPASS$/i.test(key)) delete process.env[key];
  // Tests that start a server on 127.0.0.1 must reach it directly.
  if (/^(?:https?|all|no)_proxy$/i.test(key)) delete process.env[key];
}
const GLOBAL_GITCONFIG = path.join(WORK, 'gitconfig');
fs.writeFileSync(
  GLOBAL_GITCONFIG,
  [
    '[user]',
    '\tname = test',
    '\temail = test@example.invalid',
    '[commit]',
    '\tgpgsign = false',
    '[init]',
    '\tdefaultBranch = main',
    '[core]',
    '\tautocrlf = false',
    '[gc]',
    '\tauto = 0',
    '[maintenance]',
    '\tauto = false',
    '[advice]',
    '\tdetachedHead = false',
    '[protocol "file"]',
    '\tallow = always',
    '[safe]',
    '\tdirectory = *',
    ''
  ].join('\n'),
  'utf8'
);
process.env.GIT_CONFIG_GLOBAL = GLOBAL_GITCONFIG;
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.LC_ALL = 'C';

const HAS_GIT = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;
const needsGit = { skip: HAS_GIT ? false : 'git is not available' };
const GIT_IDENTITY = ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false'];

function git(cwd, ...args) {
  const res = spawnSync('git', [...GIT_IDENTITY, ...args], { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed in ${cwd}: ${res.stderr || res.error?.message}`);
  return res.stdout.trim();
}

function write(dir, rel, text) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

const pkg = (version) => `${JSON.stringify({ version })}\n`;

/**
 * origin history (branch main):
 *   v1  tag v1.0.0   base
 *   v2               antigravity/cdp-bridge.mjs changed, NEW-IN-V2.md added   (daemon module)
 *   v3  tip          src/engine-core.js + antigravity/runtime-bootstrap.js    (injected bundle only)
 * `templates.vN` is what a clone taken while origin was at vN looks like; tests copy one.
 */
let fixture = null;
function getFixture() {
  if (fixture) return fixture;
  // The upstream working repository doubles as `origin`: committing there is "a push to GitHub".
  const origin = path.join(WORK, 'origin');
  const templates = {};
  // Spawning git is slow on Windows, so a template is the origin repository copied with plain fs
  // calls plus the three things `git clone` would have added: remote, upstream and tracking ref.
  const cloneConfig = [
    '[remote "origin"]',
    `\turl = "${origin.replace(/\\/g, '/').replace(/"/g, '\\"')}"`,
    '\tfetch = +refs/heads/*:refs/remotes/origin/*',
    '[branch "main"]',
    '\tremote = origin',
    '\tmerge = refs/heads/main',
    ''
  ].join('\n');
  const commit = (name, files) => {
    for (const [rel, text] of Object.entries(files)) write(origin, rel, text);
    git(origin, 'add', '-A');
    git(origin, 'commit', '--quiet', '-m', name);
    templates[name] = path.join(WORK, `template-${name}`);
    fs.cpSync(origin, templates[name], { recursive: true });
    fs.appendFileSync(path.join(templates[name], '.git', 'config'), cloneConfig, 'utf8');
    git(templates[name], 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  };

  git(WORK, 'init', '--quiet', origin);
  git(origin, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  commit('v1', {
    'package.json': pkg('1.0.0'),
    'README.md': 'v1\n',
    'src/engine-core.js': '// v1\n',
    'antigravity/runtime-bootstrap.js': '// v1\n',
    'antigravity/cdp-bridge.mjs': '// v1\n'
  });
  git(origin, 'tag', 'v1.0.0');
  commit('v2', {
    'package.json': pkg('1.1.0'),
    'antigravity/cdp-bridge.mjs': '// v2\n',
    'NEW-IN-V2.md': 'added upstream in v2\n'
  });
  commit('v3', {
    'package.json': pkg('1.2.0'),
    'src/engine-core.js': '// v3\n',
    'antigravity/runtime-bootstrap.js': '// v3\n'
  });
  const [v1, v2, v3] = git(origin, 'rev-parse', 'HEAD~2', 'HEAD~1', 'HEAD').split(/\r?\n/);
  fixture = { origin, templates, shas: { v1, v2, v3 } };
  return fixture;
}

let cloneSeq = 0;
/** A private clone standing at origin's `at` commit; the directory name has a space, `&` and parentheses. */
function cloneAt(at) {
  const fx = getFixture();
  const dir = path.join(WORK, `clone ${++cloneSeq} & (${at})`);
  fs.cpSync(fx.templates[at], dir, { recursive: true });
  return dir;
}

const head = (dir) => git(dir, 'rev-parse', 'HEAD');

/** Quote a path for the POSIX shell git runs helpers with (Git for Windows ships its own). */
const shQuote = (file) => `'${file.replace(/\\/g, '/').replace(/'/g, `'\\''`)}'`;

test.before(() => {
  if (HAS_GIT) getFixture();
});

test.after(() => {
  fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('untracked files do not mark the checkout dirty; tracked edits still do', needsGit, async () => {
  const dir = cloneAt('v3');
  assert.equal((await getLocalBuildInfo(dir)).dirty, false);

  // What `npm install` leaves behind in a zero-dependency project, plus any stray local file
  write(dir, 'package-lock.json', '{}\n');
  write(dir, '.vscode/settings.json', '{}\n');
  write(dir, 'notes.txt', 'local notes\n');
  const untracked = await getLocalBuildInfo(dir);
  assert.equal(untracked.isGitRepo, true);
  assert.equal(untracked.dirty, false, 'untracked files must not block a fast-forward');

  write(dir, 'README.md', 'local edit\n');
  assert.equal((await getLocalBuildInfo(dir)).dirty, true, 'modified tracked files must still protect local edits');
});

test('applyUpdate fast-forwards a checkout that only has untracked files', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  write(dir, 'package-lock.json', '{}\n');
  write(dir, 'my-exported-preset.json', '{"mine":true}\n');

  const res = await applyUpdate(dir);
  assert.equal(res.ok, true, res.message);
  assert.equal(res.applied, true, res.message);
  assert.equal(head(dir), fx.shas.v3);
  assert.equal(fs.readFileSync(path.join(dir, 'my-exported-preset.json'), 'utf8'), '{"mine":true}\n');
  assert.equal(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8'), '{}\n');
});

test('applyUpdate refuses to overwrite an untracked file that the update adds', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  write(dir, 'NEW-IN-V2.md', 'my local file with the same name\n');

  const res = await applyUpdate(dir);
  assert.equal(res.applied, false);
  assert.equal(res.ok, false, 'git refusing the fast-forward must surface as a failure');
  assert.equal(res.needsDaemonRestart, false);
  assert.match(res.message, /NEW-IN-V2\.md/, 'the message names the file that is in the way');
  assert.equal(head(dir), fx.shas.v1);
  assert.equal(fs.readFileSync(path.join(dir, 'NEW-IN-V2.md'), 'utf8'), 'my local file with the same name\n');
});

test('applyUpdate leaves a checkout with modified tracked files alone', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  write(dir, 'README.md', 'local edit\n');

  const res = await applyUpdate(dir);
  assert.equal(res.applied, false);
  assert.equal(res.dirty, true);
  assert.equal(res.needsDaemonRestart, false);
  assert.match(res.message, /未提交變更/);
  assert.equal(head(dir), fx.shas.v1);
  assert.equal(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), 'local edit\n');
});

test('checkForUpdates reports how far a clean clone is behind origin', needsGit, async () => {
  const fx = getFixture();
  const res = await checkForUpdates(cloneAt('v1'));
  assert.equal(res.ok, true, res.message);
  assert.equal(res.status, 'update_available');
  assert.equal(res.behindCount, 2);
  assert.equal(res.aheadCount, 0);
  assert.equal(res.dirty, false);
  assert.equal(res.canAutoUpdate, true);
  assert.equal(res.localVersion, '1.0.0');
  assert.equal(res.remoteSubject, 'v3');
  assert.ok(res.localCommit && fx.shas.v1.startsWith(res.localCommit));
  assert.ok(res.remoteCommit && fx.shas.v3.startsWith(res.remoteCommit));
});

test('checkForUpdates reports up to date, then ahead after a local commit', needsGit, async () => {
  const dir = cloneAt('v3');
  const upToDate = await checkForUpdates(dir);
  assert.equal(upToDate.ok, true, upToDate.message);
  assert.equal(upToDate.status, 'up_to_date');
  assert.equal(upToDate.behindCount, 0);
  assert.equal(upToDate.canAutoUpdate, false);

  write(dir, 'local.txt', 'x\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '--quiet', '-m', 'local work');
  const ahead = await checkForUpdates(dir);
  assert.equal(ahead.ok, true, ahead.message);
  assert.equal(ahead.status, 'ahead');
  assert.equal(ahead.aheadCount, 1);
  assert.equal(ahead.behindCount, 0);
  assert.equal(ahead.canAutoUpdate, false);
});

test('checkForUpdates sees new commits from a single-branch clone of a release tag', needsGit, async () => {
  const fx = getFixture();
  // `git clone --depth 1 --branch v1.0.0`: the clone's refspec only maps the tag, so a plain
  // `git fetch origin main` never creates origin/main there.
  const dir = path.join(WORK, 'pinned to tag');
  git(WORK, 'clone', '--quiet', '--depth', '1', '--branch', 'v1.0.0', pathToFileURL(fx.origin).href, dir);
  const before = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'], {
    cwd: dir,
    windowsHide: true
  });
  assert.notEqual(before.status, 0, 'precondition: the clone has no origin/main yet');

  const res = await checkForUpdates(dir);
  assert.equal(res.ok, true, res.message);
  assert.equal(res.status, 'update_available', res.message);
  assert.equal(res.behindCount, 2);
  assert.equal(res.canAutoUpdate, true);
  assert.ok(res.remoteCommit && fx.shas.v3.startsWith(res.remoteCommit));
});

test('checkForUpdates reports an error when it cannot compare with origin', needsGit, async () => {
  const fx = getFixture();
  // A Release ZIP turned into a repository by hand: `git init` + `git remote add`, no commit yet.
  const dir = path.join(WORK, 'unborn head');
  write(dir, 'package.json', pkg('1.0.0'));
  git(dir, 'init', '--quiet');
  git(dir, 'remote', 'add', 'origin', fx.origin);

  const res = await checkForUpdates(dir);
  assert.equal(res.ok, false, 'a failed comparison must not be reported as "up to date"');
  assert.equal(res.status, 'error');
  assert.equal(res.canAutoUpdate, false);
  assert.equal(res.behindCount, 0);
  assert.match(res.message, /無法比對/);
});

test('applyUpdate needs only one contact with the remote', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  // Serve the first fetch and refuse every later one. `git pull` used to go back to the network
  // after the check, where a stall made a finished update look failed.
  const contacts = path.join(WORK, 'contacts');
  const uploadPack = path.join(WORK, 'upload-pack-once.sh');
  fs.writeFileSync(
    uploadPack,
    `#!/bin/sh\nif [ -e ${shQuote(contacts)} ]; then echo 'second contact' >&2; exit 1; fi\n` +
      `: > ${shQuote(contacts)}\nexec git-upload-pack "$@"\n`,
    'utf8'
  );
  git(dir, 'config', 'remote.origin.uploadpack', `sh ${shQuote(uploadPack)}`);

  const res = await applyUpdate(dir);
  assert.equal(res.ok, true, res.message);
  assert.equal(res.applied, true);
  assert.equal(res.status, 'updated');
  assert.equal(res.localVersion, '1.2.0');
  assert.equal(head(dir), fx.shas.v3);
  assert.ok(res.changedFiles.includes('antigravity/cdp-bridge.mjs'));
  assert.equal(res.needsDaemonRestart, true, 'a module the daemon has loaded changed');
});

test('git never asks for credentials: a remote that wants a login is a plain error', needsGit, async () => {
  // The daemon has no window and no terminal, so a prompt would hang it or pop up out of nowhere.
  const server = http.createServer((_req, res) => {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="test"' });
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const asked = path.join(WORK, 'askpass-was-called');
  const askpass = path.join(WORK, 'askpass.sh');
  fs.writeFileSync(askpass, `#!/bin/sh\n: > ${shQuote(asked)}\necho nobody\n`, 'utf8');
  fs.chmodSync(askpass, 0o755);
  process.env.GIT_ASKPASS = askpass.replace(/\\/g, '/');
  try {
    const dir = cloneAt('v1');
    git(dir, 'remote', 'set-url', 'origin', `http://127.0.0.1:${server.address().port}/private.git`);
    const res = await checkForUpdates(dir);
    assert.equal(res.ok, false);
    assert.equal(res.status, 'error');
    assert.equal(fs.existsSync(asked), false, 'git opened the askpass helper');
    assert.match(res.message, /terminal prompts disabled/);
  } finally {
    delete process.env.GIT_ASKPASS;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('git gives up on a stalled HTTP transfer before the fetch time limit; user settings win', needsGit, async () => {
  const dir = cloneAt('v3');
  const dump = path.join(WORK, 'low-speed-env');
  const uploadPack = path.join(WORK, 'upload-pack-env.sh');
  fs.writeFileSync(
    uploadPack,
    `#!/bin/sh\necho "$GIT_HTTP_LOW_SPEED_LIMIT $GIT_HTTP_LOW_SPEED_TIME" > ${shQuote(dump)}\nexec git-upload-pack "$@"\n`,
    'utf8'
  );
  git(dir, 'config', 'remote.origin.uploadpack', `sh ${shQuote(uploadPack)}`);

  assert.equal((await checkForUpdates(dir)).ok, true);
  const [limit, seconds] = fs.readFileSync(dump, 'utf8').trim().split(' ').map(Number);
  assert.equal(limit, 1);
  assert.ok(seconds > 0 && seconds < 15, `stall limit of ${seconds} s must be below the 15 s fetch limit`);

  process.env.GIT_HTTP_LOW_SPEED_TIME = '7';
  try {
    assert.equal((await checkForUpdates(dir)).ok, true);
    assert.equal(fs.readFileSync(dump, 'utf8').trim(), '1 7');
  } finally {
    delete process.env.GIT_HTTP_LOW_SPEED_TIME;
  }
});

test('a checkout that has both local and new remote commits is reported as diverged', needsGit, async () => {
  const dir = cloneAt('v2');
  write(dir, 'local.txt', 'x\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '--quiet', '-m', 'local work');
  const before = head(dir);

  const check = await checkForUpdates(dir);
  assert.equal(check.ok, true, check.message);
  assert.equal(check.status, 'diverged');
  assert.equal(check.aheadCount, 1);
  assert.equal(check.behindCount, 1);
  assert.equal(check.canAutoUpdate, false, 'a fast-forward is impossible here');
  assert.match(check.message, /分歧/);

  const res = await applyUpdate(dir);
  assert.equal(res.applied, false);
  assert.equal(res.needsDaemonRestart, false);
  assert.equal(res.status, 'diverged');
  assert.equal(res.message, check.message, 'an explanation, not raw git hints');
  assert.equal(head(dir), before);
});

test('concurrent update requests are serialized instead of colliding on git locks', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  const results = await Promise.all([applyUpdate(dir), checkForUpdates(dir), applyUpdate(dir), checkForUpdates(dir)]);
  assert.deepEqual(results.filter((r) => !r.ok).map((r) => r.message), []);
  assert.deepEqual(results.map((r) => r.status), ['updated', 'up_to_date', 'up_to_date', 'up_to_date']);
  assert.equal(results[2].applied, false, 'the update is applied once');
  assert.equal(head(dir), fx.shas.v3);
});

test('a request that throws does not block the ones after it', needsGit, async () => {
  await assert.rejects(checkForUpdates(42));
  assert.equal((await checkForUpdates(cloneAt('v3'))).status, 'up_to_date');
});

test('reading the build info does not take the index lock', needsGit, async () => {
  const dir = cloneAt('v3');
  git(dir, 'status'); // settle the index first
  const index = path.join(dir, '.git', 'index');
  const before = fs.readFileSync(index);
  // A new mtime makes a plain `git status` refresh and rewrite the index.
  fs.utimesSync(path.join(dir, 'README.md'), new Date(2001, 1, 1), new Date(2001, 1, 1));
  assert.equal((await getLocalBuildInfo(dir)).dirty, false);
  assert.ok(before.equals(fs.readFileSync(index)), 'git status rewrote .git/index');
});

test('an update whose file list cannot be read asks for a daemon restart', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  git(dir, 'config', 'diff.orderFile', path.join(WORK, 'missing-order-file').replace(/\\/g, '/')); // makes `git diff` fail
  const res = await applyUpdate(dir);
  assert.equal(res.ok, true, res.message);
  assert.equal(res.applied, true);
  assert.equal(head(dir), fx.shas.v3);
  assert.deepEqual(res.changedFiles, []);
  assert.equal(res.needsDaemonRestart, true, 'unknown changes must not leave old modules running');
});

test('an update of the injected bundle alone needs no daemon restart', needsGit, async () => {
  const res = await applyUpdate(cloneAt('v2'));
  assert.equal(res.applied, true, res.message);
  assert.ok(res.changedFiles.includes('src/engine-core.js'));
  assert.equal(res.needsDaemonRestart, false, 'a hot reload covers these files');
});

// --- an update that fails half-way ------------------------------------------------------------------

const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

/** What git leaves behind when it stops in the middle of a fast-forward: some files new, HEAD old. */
function leaveHalfUpdated(dir) {
  write(dir, 'package.json', pkg('1.2.0'));
  write(dir, 'src/engine-core.js', '// v3\n');
  write(dir, 'NEW-IN-V2.md', 'added upstream in v2\n');
}

test('a half-applied update is taken back, and only what the update wrote', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  await checkForUpdates(dir); // fetches origin/main
  leaveHalfUpdated(dir);
  write(dir, 'README.md', 'edited by the user while the update ran\n');

  const res = await undoPartialUpdate(dir, { untrackedBefore: new Set() });
  assert.deepEqual(res, { undone: 2, clean: false }, 'the user edit is still there, so the tree is not clean');
  assert.equal(read(dir, 'package.json'), pkg('1.0.0'));
  assert.equal(read(dir, 'src/engine-core.js'), '// v1\n');
  assert.equal(fs.existsSync(path.join(dir, 'NEW-IN-V2.md')), true, 'added files stay until all others are back');
  assert.equal(read(dir, 'README.md'), 'edited by the user while the update ran\n');
  assert.equal(head(dir), fx.shas.v1);

  git(dir, 'checkout', '--quiet', '--', 'README.md');
  leaveHalfUpdated(dir);
  assert.deepEqual(await undoPartialUpdate(dir, { untrackedBefore: new Set() }), { undone: 3, clean: true });
  assert.equal(git(dir, 'status', '--porcelain'), '');

  // An index between the two versions: restoring from it would bring back the wrong files
  leaveHalfUpdated(dir);
  git(dir, 'add', 'package.json');
  assert.deepEqual(await undoPartialUpdate(dir, { untrackedBefore: new Set() }), { undone: 0, clean: false });
  assert.equal(fs.existsSync(path.join(dir, 'NEW-IN-V2.md')), true);
  git(dir, 'reset', '--quiet', '--hard');
  fs.unlinkSync(path.join(dir, 'NEW-IN-V2.md'));

  // An untracked file that was there before the update is the user's, even with identical content.
  write(dir, 'NEW-IN-V2.md', 'added upstream in v2\n');
  await undoPartialUpdate(dir, { untrackedBefore: new Set(['NEW-IN-V2.md']) });
  assert.equal(read(dir, 'NEW-IN-V2.md'), 'added upstream in v2\n');
});

test(
  'a file held open by another program neither breaks the checkout nor blocks later updates',
  { skip: needsGit.skip || (process.platform === 'win32' ? false : 'only Windows refuses to replace an open file') },
  async (t) => {
    const fx = getFixture();
    const dir = cloneAt('v1');
    const locked = path.join(dir, 'package.json'); // after the antigravity/ files in checkout order
    const holder = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command',
        "$h=[IO.File]::Open($env:AG_HF_LOCK,'Open','Read','Read'); 'held'; [Console]::In.ReadLine() | Out-Null; $h.Close()"],
      { env: { ...process.env, AG_HF_LOCK: locked }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }
    );
    const exited = new Promise((resolve) => holder.once('exit', resolve));
    t.after(() => holder.kill());
    await new Promise((resolve, reject) => {
      holder.stdout.once('data', resolve);
      holder.once('exit', () => reject(new Error('the holder process ended early')));
    });

    const failed = await applyUpdate(dir);
    assert.equal(failed.ok, false);
    assert.equal(failed.applied, false);
    assert.match(failed.message, /已還原/);
    assert.equal(head(dir), fx.shas.v1);
    assert.equal(git(dir, 'status', '--porcelain'), '', 'no half-updated file is left behind');

    holder.stdin.end('\n');
    await exited;
    const retried = await applyUpdate(dir);
    assert.equal(retried.applied, true, retried.message);
    assert.equal(head(dir), fx.shas.v3);
  }
);

test('a checkout whose state cannot be read is not treated as clean', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  fs.writeFileSync(path.join(dir, '.git', 'index'), 'damaged');
  assert.equal((await getLocalBuildInfo(dir)).dirty, true);
  const res = await applyUpdate(dir);
  assert.equal(res.applied, false);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), fx.shas.v1);
});

test('an ignored file of the user is not overwritten by an update that adds the same name', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  fs.mkdirSync(path.join(dir, '.git', 'info'), { recursive: true });
  fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '\nNEW-IN-V2.md\n');
  write(dir, 'NEW-IN-V2.md', 'private notes\n');
  const res = await applyUpdate(dir);
  assert.equal(res.applied, false);
  assert.match(res.message, /NEW-IN-V2\.md|overwritten/);
  assert.equal(read(dir, 'NEW-IN-V2.md'), 'private notes\n');
  assert.equal(head(dir), fx.shas.v1);
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

test('nothing is taken back while another git command is working in the folder', needsGit, async () => {
  const dir = cloneAt('v1');
  git(dir, 'fetch', '--quiet', 'origin');
  const lock = path.join(dir, '.git', 'index.lock');
  fs.writeFileSync(lock, '');
  write(dir, 'NEW-IN-V2.md', 'added upstream in v2\n'); // just written by the user's own git pull
  assert.deepEqual(await undoPartialUpdate(dir, { untrackedBefore: new Set() }), { undone: 0, clean: false });
  assert.equal(read(dir, 'NEW-IN-V2.md'), 'added upstream in v2\n');

  fs.unlinkSync(path.join(dir, 'NEW-IN-V2.md'));
  const res = await applyUpdate(dir);
  assert.equal(res.applied, false);
  assert.match(res.message, /index\.lock/);
  assert.doesNotMatch(res.message, /還原/, 'there was nothing to take back');
  fs.unlinkSync(lock);
  assert.equal((await applyUpdate(dir)).applied, true);
});

test('an update that wrote every file but could not move the branch is taken back', needsGit, async () => {
  const fx = getFixture();
  const dir = cloneAt('v1');
  const lock = path.join(dir, '.git', 'refs', 'heads', 'main.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, '');
  const failed = await applyUpdate(dir);
  assert.equal(failed.applied, false);
  assert.equal(head(dir), fx.shas.v1);
  assert.equal(git(dir, 'status', '--porcelain'), '');
  assert.match(failed.message, /已還原/);
  fs.unlinkSync(lock);
  assert.equal((await applyUpdate(dir)).applied, true);
});

test('what is left of a half-applied update is reported, and missing files come back', needsGit, async () => {
  const cut = cloneAt('v1');
  git(cut, 'fetch', '--quiet', 'origin');
  leaveHalfUpdated(cut);
  write(cut, 'NEW-IN-V2.md', 'added up'); // git was stopped while writing it
  assert.equal((await undoPartialUpdate(cut, { untrackedBefore: new Set() })).clean, false, 'it would block the next update');

  const missing = cloneAt('v1');
  git(missing, 'fetch', '--quiet', 'origin');
  leaveHalfUpdated(missing);
  fs.unlinkSync(path.join(missing, 'README.md')); // removed by git, which could not write the new one
  assert.equal((await undoPartialUpdate(missing, { untrackedBefore: new Set() })).clean, true);
  assert.equal(git(missing, 'status', '--porcelain'), '');

  const folder = cloneAt('v1');
  git(folder, 'fetch', '--quiet', 'origin');
  leaveHalfUpdated(folder);
  fs.unlinkSync(path.join(folder, 'README.md'));
  write(folder, 'README.md/mine.txt', 'by the user'); // a folder where a file of the old version was
  assert.equal((await undoPartialUpdate(folder, { untrackedBefore: new Set() })).clean, false);
  assert.equal(read(folder, 'README.md/mine.txt'), 'by the user');
});

test('local edits are named as the reason why an available update cannot be applied', needsGit, async () => {
  const dir = cloneAt('v1');
  write(dir, 'README.md', 'edited\n');
  const res = await checkForUpdates(dir);
  assert.equal(res.canAutoUpdate, false);
  assert.match(res.message, /發現新版本.*未提交變更/);
});

test('checks from several windows share one request, but never one from before an update', needsGit, async () => {
  const dir = cloneAt('v1');
  const first = checkForUpdates(dir);
  assert.equal(checkForUpdates(dir), first);
  const update = applyUpdate(dir);
  const later = checkForUpdates(dir);
  assert.notEqual(later, first);
  assert.equal((await first).status, 'update_available');
  assert.equal((await update).applied, true);
  assert.equal((await later).status, 'up_to_date');
  assert.notEqual(checkForUpdates(dir), later, 'a finished check is not reused');
});
