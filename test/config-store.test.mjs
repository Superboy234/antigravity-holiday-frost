import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { CONFIG_VERSION, DEFAULT_CONFIG } from '../src/config.mjs';
import { readConfig, readConfigDetailed, writeConfig } from '../src/config-store.mjs';

/** Every test works on its own throw-away directory under os.tmpdir(); the real config file is never touched. */
function makeTempConfig(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, cfgPath: path.join(dir, 'holiday-frost.json') };
}

// Ways a hand edit, an interrupted write or the wrong tool can leave the file behind.
const CORRUPT_FILES = [
  ['a trailing comma', Buffer.from('{"theme":"aurora-ice","customColorEnabled":true,"primaryColor":"#112233",}')],
  ['a file cut off half-way', Buffer.from('{\n  "version": 2,\n  "theme": "aurora-ice",\n  "snowDens')],
  ['a // comment', Buffer.from('{\n  // my favourite\n  "theme": "aurora-ice"\n}')],
  ['an empty file', Buffer.alloc(0)],
  ['only white space', Buffer.from(' \r\n\t\n')],
  ['NUL bytes', Buffer.alloc(64)],
  ['UTF-16 text', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('{"theme":"aurora-ice"}', 'utf16le')])],
  ['an array root', Buffer.from('[{"theme":"aurora-ice"}]')],
  ['a number root', Buffer.from('42')],
  ['a string root', Buffer.from('"aurora-ice"')],
  ['a null root', Buffer.from('null')]
];

test('readConfigDetailed tells a missing file from a valid one', (t) => {
  const { cfgPath } = makeTempConfig(t);

  const missing = readConfigDetailed(cfgPath);
  assert.equal(missing.status, 'missing');
  assert.equal(missing.error, null);
  assert.deepEqual(missing.config, DEFAULT_CONFIG);
  assert.equal(Object.isFrozen(missing.config), false, 'callers get their own copy, not the frozen defaults');

  const inMissingDir = readConfigDetailed(path.join(cfgPath, 'nested', 'holiday-frost.json'));
  assert.equal(inMissingDir.status, 'missing');

  fs.writeFileSync(cfgPath, '{"theme":"aurora-ice","snowDensity":"1.5","unknownKey":1}', 'utf8');
  const ok = readConfigDetailed(cfgPath);
  assert.equal(ok.status, 'ok');
  assert.equal(ok.error, null);
  assert.equal(ok.config.theme, 'aurora-ice');
  assert.equal(ok.config.snowDensity, 1.5);
  assert.equal('unknownKey' in ok.config, false);
  assert.deepEqual(Object.keys(ok.config), Object.keys(DEFAULT_CONFIG));

  // A UTF-8 byte-order mark and Windows line endings are fine.
  fs.writeFileSync(cfgPath, '\uFEFF{\r\n  "theme": "sakura-drift"\r\n}\r\n', 'utf8');
  const withBom = readConfigDetailed(cfgPath);
  assert.equal(withBom.status, 'ok');
  assert.equal(withBom.config.theme, 'sakura-drift');
});

test('readConfigDetailed reports a damaged file as corrupt instead of passing it off as defaults', (t) => {
  const { cfgPath } = makeTempConfig(t);
  for (const [label, bytes] of CORRUPT_FILES) {
    fs.writeFileSync(cfgPath, bytes);
    const res = readConfigDetailed(cfgPath);
    assert.equal(res.status, 'corrupt', `file with ${label}`);
    assert.ok(res.error instanceof Error, `file with ${label} should come with the cause`);
    assert.deepEqual(res.config, DEFAULT_CONFIG, `file with ${label}`);
    assert.deepEqual(fs.readFileSync(cfgPath), bytes, 'reading never modifies the file');
  }
});

test('readConfigDetailed reports a file it cannot read as unreadable', (t) => {
  const { cfgPath } = makeTempConfig(t);

  // A directory where the file should be: reading fails on every platform.
  fs.mkdirSync(cfgPath);
  const asDirectory = readConfigDetailed(cfgPath);
  assert.equal(asDirectory.status, 'unreadable');
  assert.ok(asDirectory.error instanceof Error);
  assert.equal(typeof asDirectory.error.code, 'string');
  assert.deepEqual(asDirectory.config, DEFAULT_CONFIG);
  fs.rmdirSync(cfgPath);

  // A healthy file that another program holds locked (Windows: EBUSY) is not "missing" and not "corrupt".
  fs.writeFileSync(cfgPath, '{"theme":"aurora-ice"}', 'utf8');
  const realRead = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (file, ...rest) => {
    if (file === cfgPath) throw Object.assign(new Error('EBUSY: resource busy or locked, open'), { code: 'EBUSY', syscall: 'open' });
    return realRead(file, ...rest);
  });
  const locked = readConfigDetailed(cfgPath);
  t.mock.restoreAll();
  assert.equal(locked.status, 'unreadable');
  assert.equal(locked.error.code, 'EBUSY');
  assert.deepEqual(locked.config, DEFAULT_CONFIG);
  assert.equal(readConfigDetailed(cfgPath).status, 'ok', 'readable again once the lock is gone');
});

test('readConfig keeps its contract: a normalised config for every kind of file, and it never throws', (t) => {
  const { cfgPath } = makeTempConfig(t);
  assert.deepEqual(readConfig(cfgPath), DEFAULT_CONFIG);

  for (const [label, bytes] of CORRUPT_FILES) {
    fs.writeFileSync(cfgPath, bytes);
    assert.deepEqual(readConfig(cfgPath), DEFAULT_CONFIG, `file with ${label}`);
  }

  fs.rmSync(cfgPath);
  fs.mkdirSync(cfgPath);
  assert.deepEqual(readConfig(cfgPath), DEFAULT_CONFIG);
  fs.rmdirSync(cfgPath);

  writeConfig({ theme: 'sakura-drift', fallSpeed: 1.7 }, cfgPath);
  const cfg = readConfig(cfgPath);
  assert.equal(cfg.theme, 'sakura-drift');
  assert.equal(cfg.fallSpeed, 1.7);
  assert.deepEqual(readConfigDetailed(cfgPath), { config: cfg, status: 'ok', error: null });
});

// ---------------------------------------------------------------------------------------------------------
// Saving while something else holds the file.
// On Windows a rename onto a file that any other process has open fails with EPERM (sometimes EBUSY / EACCES)
// for as long as that handle lives: the daemon or the Studio re-reading the config, antivirus, an indexer.
// ---------------------------------------------------------------------------------------------------------

function fsError(code, syscall = 'rename') {
  return Object.assign(new Error(`${code}: simulated failure, ${syscall}`), { code, syscall });
}

/** Replace fs.renameSync: `shouldFail(callNumber)` decides per call; returns a counter object. */
function mockRename(t, shouldFail) {
  const realRename = fs.renameSync;
  const counter = { calls: 0 };
  t.mock.method(fs, 'renameSync', (from, to) => {
    counter.calls += 1;
    const failure = shouldFail(counter.calls);
    if (failure) throw failure;
    return realRename(from, to);
  });
  return counter;
}

/** Record the waits writeConfig asks for instead of sleeping; `onWait` runs in their place. */
function mockWaits(t, onWait = () => {}) {
  const waits = [];
  t.mock.method(Atomics, 'wait', (_cell, _index, _value, ms) => {
    waits.push(ms);
    onWait(ms);
    return 'timed-out';
  });
  return waits;
}

test('writeConfig rides out a short lock on the config file and leaves no temp file', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  writeConfig({ theme: 'sakura-drift' }, cfgPath);

  for (const [code, theme] of [['EPERM', 'aurora-ice'], ['EBUSY', 'halloween-mist'], ['EACCES', 'solstice-gold']]) {
    const counter = mockRename(t, (call) => (call <= 2 ? fsError(code) : null));
    const saved = writeConfig({ theme }, cfgPath);
    t.mock.restoreAll();
    assert.equal(saved.theme, theme);
    assert.equal(counter.calls, 3, `${code}: two failed attempts, then the save goes through`);
    assert.equal(readConfig(cfgPath).theme, theme);
    assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
  }
});

test('writeConfig gives up after a short while, keeps the old config and removes its temp file', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  writeConfig({ theme: 'sakura-drift' }, cfgPath);
  const before = fs.readFileSync(cfgPath);

  const counter = mockRename(t, () => fsError('EPERM'));
  const waits = mockWaits(t);
  assert.throws(() => writeConfig({ theme: 'aurora-ice' }, cfgPath), { code: 'EPERM' });
  t.mock.restoreAll();

  assert.ok(counter.calls >= 2, `expected several attempts, saw ${counter.calls}`);
  // The call is synchronous and blocks its caller's event loop, so the waits have to stay small.
  assert.equal(waits.reduce((sum, ms) => sum + ms, 0), 250, `waited ${waits.join(' + ')} ms`);
  assert.deepEqual(fs.readFileSync(cfgPath), before, 'the previous config is still in place');
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json'], 'no orphan .tmp file');
});

test('a slow disk does not use up the time set aside for waiting out a lock', (t) => {
  const { cfgPath } = makeTempConfig(t);
  writeConfig({ theme: 'sakura-drift' }, cfgPath);

  // Every look at the clock finds another second gone: a virus scanner stalls each file operation.
  let now = performance.now();
  t.mock.method(performance, 'now', () => (now += 1000));
  mockWaits(t);
  const counter = mockRename(t, (call) => (call <= 2 ? fsError('EPERM') : null));
  assert.equal(writeConfig({ theme: 'aurora-ice' }, cfgPath).theme, 'aurora-ice');
  assert.equal(counter.calls, 3);
});

test('writeConfig does not wait again on every save while a lock persists, and waits again after a successful save', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  writeConfig({ theme: 'sakura-drift' }, cfgPath);
  let now = performance.now(); // a clock of our own: how fast the test machine is must not matter
  const useOwnClock = () => {
    t.mock.method(performance, 'now', () => now);
    mockWaits(t, (ms) => (now += ms));
  };
  useOwnClock();

  // First save against a long-lived lock (read-only file, a program keeping the file open): full wait.
  const first = mockRename(t, () => fsError('EPERM'));
  assert.throws(() => writeConfig({ snowDensity: 1.1 }, cfgPath), { code: 'EPERM' });
  t.mock.restoreAll();
  useOwnClock();
  assert.ok(first.calls >= 2);

  // The saves that follow (a slider drag sends dozens per second) fail fast: one attempt each.
  for (let i = 0; i < 3; i++) {
    const next = mockRename(t, () => fsError('EPERM'));
    assert.throws(() => writeConfig({ snowDensity: 1.2 }, cfgPath), { code: 'EPERM' });
    t.mock.restoreAll();
    now += 100;
    useOwnClock();
    assert.equal(next.calls, 1, 'no second wait while the lock is known to persist');
  }
  // After a quiet spell the lock is no longer taken for granted.
  now += 5000;
  const afterPause = mockRename(t, () => fsError('EPERM'));
  assert.throws(() => writeConfig({ snowDensity: 1.2 }, cfgPath), { code: 'EPERM' });
  t.mock.restoreAll();
  useOwnClock();
  assert.ok(afterPause.calls >= 2);

  // One attempt is still made each time, so the first save after the lock is gone succeeds ...
  assert.equal(writeConfig({ snowDensity: 1.3 }, cfgPath).snowDensity, 1.3);
  // ... and from then on a short lock is ridden out again.
  const later = mockRename(t, (call) => (call === 1 ? fsError('EBUSY') : null));
  assert.equal(writeConfig({ snowDensity: 1.4 }, cfgPath).snowDensity, 1.4);
  t.mock.restoreAll();
  assert.equal(later.calls, 2);
  assert.equal(readConfig(cfgPath).snowDensity, 1.4);
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
});

test('writeConfig does not retry errors that are not locks, and never leaves a temp file behind', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  writeConfig({ theme: 'sakura-drift' }, cfgPath);

  // Rename fails for good (I/O error): one attempt, error passed on with its code.
  const counter = mockRename(t, () => fsError('EIO'));
  assert.throws(() => writeConfig({ theme: 'aurora-ice' }, cfgPath), { code: 'EIO' });
  t.mock.restoreAll();
  assert.equal(counter.calls, 1);
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);

  // The temp file itself cannot be written completely (disk full).
  const realWrite = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (file, ...rest) => {
    if (String(file).endsWith('.tmp')) {
      realWrite(file, '{"theme":', 'utf8');
      throw fsError('ENOSPC', 'write');
    }
    return realWrite(file, ...rest);
  });
  assert.throws(() => writeConfig({ theme: 'aurora-ice' }, cfgPath), { code: 'ENOSPC' });
  t.mock.restoreAll();
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
  assert.equal(readConfig(cfgPath).theme, 'sakura-drift');
});

test('writeConfig fails cleanly when the config path is a directory', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  fs.mkdirSync(cfgPath);
  assert.throws(
    () => writeConfig({ snowDensity: 1.2 }, cfgPath),
    (err) => err instanceof Error && typeof err.code === 'string'
  );
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json'], 'no orphan .tmp file next to the directory');
  assert.equal(fs.statSync(cfgPath).isDirectory(), true);
});

test(
  'writeConfig survives a reader briefly holding the config file open (real Windows handle)',
  { skip: process.platform !== 'win32' && 'renaming onto an open file only fails on Windows' },
  async (t) => {
    const { dir, cfgPath } = makeTempConfig(t);
    writeConfig({}, cfgPath);

    // The worker stands in for the daemon / antivirus: it opens the file, signals, holds it for 40 ms, lets go.
    const flag = new Int32Array(new SharedArrayBuffer(4));
    const worker = new Worker(
      `const fs = require('node:fs');
       const { workerData } = require('node:worker_threads');
       const fd = fs.openSync(workerData.cfgPath, 'r');
       Atomics.store(workerData.flag, 0, 1);
       Atomics.notify(workerData.flag, 0);
       Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
       fs.closeSync(fd);`,
      { eval: true, workerData: { cfgPath, flag } }
    );
    try {
      Atomics.wait(flag, 0, 0, 5000); // block until the worker holds the handle
      assert.equal(Atomics.load(flag, 0), 1, 'worker never opened the config file');
      const saved = writeConfig({ snowDensity: 1.2 }, cfgPath); // synchronous: has to ride out the lock
      assert.equal(saved.snowDensity, 1.2);
      assert.equal(readConfig(cfgPath).snowDensity, 1.2);
      assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
    } finally {
      await worker.terminate();
    }
  }
);

// ---------------------------------------------------------------------------------------------------------
// Saving over a damaged file: the save works, and the user's bytes stay next to the config.
// ---------------------------------------------------------------------------------------------------------

const BACKUP_NAME_RE = /^holiday-frost\.json\.corrupt-\d+\.bak$/;

test('writeConfig keeps the exact bytes of a damaged config file in a backup next to it', (t) => {
  for (const [label, bytes] of CORRUPT_FILES) {
    const { dir, cfgPath } = makeTempConfig(t);
    fs.writeFileSync(cfgPath, bytes);

    const saved = writeConfig({ snowDensity: 1.2 }, cfgPath);
    assert.equal(saved.snowDensity, 1.2, `file with ${label}: saving still works`);
    assert.deepEqual(readConfigDetailed(cfgPath), { config: saved, status: 'ok', error: null });

    const others = fs.readdirSync(dir).filter((name) => name !== 'holiday-frost.json');
    if (bytes.length === 0) {
      assert.deepEqual(others, [], 'there is nothing to keep from an empty file');
      continue;
    }
    assert.equal(others.length, 1, `file with ${label}: one backup, found [${others.join(', ')}]`);
    assert.match(others[0], BACKUP_NAME_RE);
    assert.deepEqual(fs.readFileSync(path.join(dir, others[0])), bytes, `file with ${label}: bytes kept as they were`);

    // The file is valid again, so the saves that follow add nothing.
    writeConfig({ snowDensity: 1.4 }, cfgPath);
    assert.equal(fs.readdirSync(dir).length, 2);
  }
});

test('writeConfig makes no backup of a missing or a valid config file', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  writeConfig({ theme: 'aurora-ice' }, cfgPath);
  writeConfig({ snowDensity: 1.2 }, cfgPath);
  fs.writeFileSync(cfgPath, '\uFEFF{"theme":"sakura-drift","snowDensity":"junk"}', 'utf8');
  writeConfig({ snowDensity: 1.3 }, cfgPath);
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
  assert.equal(readConfig(cfgPath).theme, 'sakura-drift');
});

test('a backup that cannot be written does not block the save', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  fs.writeFileSync(cfgPath, '{"theme":"aurora-ice",}', 'utf8');
  const realWrite = fs.writeFileSync;
  let backupAttempts = 0;
  t.mock.method(fs, 'writeFileSync', (file, ...rest) => {
    if (String(file).endsWith('.bak')) {
      backupAttempts += 1;
      realWrite(file, '{"th', 'utf8');
      throw fsError('ENOSPC', 'write');
    }
    return realWrite(file, ...rest);
  });
  assert.equal(writeConfig({ snowDensity: 1.2 }, cfgPath).snowDensity, 1.2);
  t.mock.restoreAll();
  assert.equal(backupAttempts, 1);
  assert.equal(readConfig(cfgPath).snowDensity, 1.2);
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json'], 'no half-written backup is left');
});

test('failed saves over a damaged file do not pile up backups', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  const damaged = '{"theme":"aurora-ice",}';
  fs.writeFileSync(cfgPath, damaged, 'utf8');
  mockRename(t, () => fsError('EIO'));
  for (let i = 0; i < 3; i++) {
    assert.throws(() => writeConfig({ snowDensity: 1.2 }, cfgPath), { code: 'EIO' });
  }
  t.mock.restoreAll();
  // The original was never replaced, so a copy of it would only be litter.
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
  assert.equal(fs.readFileSync(cfgPath, 'utf8'), damaged);
});

// ---------------------------------------------------------------------------------------------------------
// Saving while the stored config cannot be read: the save must not start from the defaults.
// ---------------------------------------------------------------------------------------------------------

/** Make reading `cfgPath` fail while `shouldFail(callNumber)` returns an error. */
function mockRead(t, cfgPath, shouldFail) {
  const realRead = fs.readFileSync;
  const counter = { calls: 0 };
  t.mock.method(fs, 'readFileSync', (file, ...rest) => {
    if (file !== cfgPath) return realRead(file, ...rest);
    counter.calls += 1;
    const failure = shouldFail(counter.calls);
    if (failure) throw failure;
    return realRead(file, ...rest);
  });
  return counter;
}

test('writeConfig waits for a config file it cannot read yet and merges onto its real content', (t) => {
  const { dir, cfgPath } = makeTempConfig(t);
  writeConfig({ theme: 'sakura-drift', fallSpeed: 1.7 }, cfgPath);

  mockWaits(t);
  const reads = mockRead(t, cfgPath, (call) => (call <= 2 ? fsError('EBUSY', 'open') : null));
  const saved = writeConfig({ snowDensity: 1.2 }, cfgPath);
  t.mock.restoreAll();

  assert.equal(reads.calls, 3);
  assert.equal(saved.theme, 'sakura-drift', 'the stored settings are the base, not the defaults');
  assert.equal(saved.fallSpeed, 1.7);
  assert.equal(saved.snowDensity, 1.2);
  assert.deepEqual(readConfig(cfgPath), saved);
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
});

test('writeConfig refuses to replace a config file it cannot read', (t) => {
  for (const code of ['EBUSY', 'EACCES', 'EIO']) {
    const { dir, cfgPath } = makeTempConfig(t);
    writeConfig({ theme: 'sakura-drift' }, cfgPath);
    const before = fs.readFileSync(cfgPath);

    const waits = mockWaits(t);
    mockRead(t, cfgPath, () => fsError(code, 'open'));
    // The rename would work: the lock is gone a moment after the read, or only reading is denied.
    const renames = mockRename(t, () => null);
    assert.throws(() => writeConfig({ snowDensity: 1.2 }, cfgPath), { code });
    t.mock.restoreAll();

    assert.equal(renames.calls, 0);
    assert.equal(waits.reduce((sum, ms) => sum + ms, 0), code === 'EIO' ? 0 : 250, `${code}: waits`);
    assert.deepEqual(fs.readFileSync(cfgPath), before, `${code}: the settings survive`);
    assert.deepEqual(fs.readdirSync(dir), ['holiday-frost.json']);
  }
});

// ---------------------------------------------------------------------------------------------------------
// One file, several versions of the plugin: a sidecar copy or a second checkout can be older than its writer.
// ---------------------------------------------------------------------------------------------------------

const readRaw = (cfgPath) => JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

test('writeConfig keeps the keys and the version stamp of a newer release', (t) => {
  const { cfgPath } = makeTempConfig(t);
  const newer = { version: CONFIG_VERSION + 97, theme: 'sakura-drift', futureKey: { nested: [1, null] }, futureFlag: false, fallSpeed: 1.8 };
  fs.writeFileSync(cfgPath, JSON.stringify(newer), 'utf8');

  // Twice: what the first save carried over has to survive the next one too.
  for (const snowDensity of [1.2, 1.3]) {
    const saved = writeConfig({ snowDensity }, cfgPath);
    assert.deepEqual(Object.keys(saved), Object.keys(DEFAULT_CONFIG), 'callers only see keys this version knows');
    assert.equal(saved.version, CONFIG_VERSION);
    assert.deepEqual(readRaw(cfgPath), {
      ...saved,
      version: CONFIG_VERSION + 97,
      futureKey: { nested: [1, null] },
      futureFlag: false
    });
    assert.deepEqual(readConfig(cfgPath), saved);
    assert.equal(saved.theme, 'sakura-drift');
    assert.equal(saved.fallSpeed, 1.8);
  }
});

test('writeConfig carries over unknown keys from the file only, and never prototype keys', (t) => {
  const { cfgPath } = makeTempConfig(t);
  fs.writeFileSync(
    cfgPath,
    '{"theme":"aurora-ice","snowDensity":"junk","futureKey":1,"__proto__":{"polluted":1},"constructor":2,"prototype":3}',
    'utf8'
  );
  const saved = writeConfig({ fallSpeed: 1.5, futureKey: 'from a caller', callerKey: 1, version: 99 }, cfgPath);

  const raw = readRaw(cfgPath);
  assert.deepEqual(Object.keys(raw), [...Object.keys(DEFAULT_CONFIG), 'futureKey']);
  assert.equal(raw.futureKey, 1, 'a save cannot set or change a key this version does not know');
  assert.equal(raw.version, CONFIG_VERSION, 'a save cannot raise the version stamp');
  assert.equal(raw.snowDensity, DEFAULT_CONFIG.snowDensity, 'known keys are still normalised');
  assert.deepEqual(readConfig(cfgPath), saved);
  assert.equal({}.polluted, undefined);
});

test('writeConfig replaces a version stamp that is not a newer whole number', (t) => {
  const { cfgPath } = makeTempConfig(t);
  for (const version of [1, CONFIG_VERSION, CONFIG_VERSION + 0.5, String(CONFIG_VERSION + 1), 1e300, null, [99]]) {
    fs.writeFileSync(cfgPath, JSON.stringify({ version, theme: 'aurora-ice' }), 'utf8');
    writeConfig({}, cfgPath);
    assert.equal(readRaw(cfgPath).version, CONFIG_VERSION, `version ${JSON.stringify(version)}`);
  }
});

test('a config file written by the v1 schema keeps every value through a load and a save', (t) => {
  const { cfgPath } = makeTempConfig(t);
  const v1 = {
    version: 1,
    enabled: true,
    theme: 'aurora-ice',
    surfaceMode: 'dark',
    frostEnabled: false,
    snowEnabled: true,
    frostIntensity: 1.45,
    snowDensity: 0.6,
    snowpackLevel: 0.72,
    followContextUsage: false,
    typingMelt: false,
    meltCharCount: 40,
    typingPuffs: false,
    submitBurst: false,
    showDismissButton: false,
    respectReducedMotion: false,
    targetScope: 'primary',
    nativeBehavior: 'replace',
    injectSettingsPanel: false
  };
  fs.writeFileSync(cfgPath, JSON.stringify(v1, null, 2) + '\n', 'utf8');
  const expected = { ...DEFAULT_CONFIG, ...v1, version: CONFIG_VERSION };
  assert.deepEqual(readConfig(cfgPath), expected);
  writeConfig({}, cfgPath);
  assert.deepEqual(readRaw(cfgPath), expected);
});
