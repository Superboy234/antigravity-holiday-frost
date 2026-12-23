import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_CONFIG } from '../src/config.mjs';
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
