import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDaemonStatusPath, readDaemonStatus, writeDaemonStatus } from '../antigravity/daemon-status.mjs';

/* Temporary directories only: the real status file under ~/.gemini is never read or written. */
function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-status-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('the status file sits next to the config file', (t) => {
  const dir = makeTempDir(t);
  assert.equal(getDaemonStatusPath(path.join(dir, 'work.json')), path.join(dir, 'holiday-frost-status.json'));
});

test('a status round-trips, replaces the previous one and leaves no temporary file', (t) => {
  const dir = makeTempDir(t);
  const file = path.join(dir, 'new', 'holiday-frost-status.json'); // the folder is created
  assert.equal(writeDaemonStatus(file, { pid: 1, state: 'searching' }), true);
  assert.equal(writeDaemonStatus(file, { pid: 1, state: 'attached' }), true);
  assert.deepEqual(readDaemonStatus(file), { schema: 1, pid: 1, state: 'attached' });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['holiday-frost-status.json']);
});

test('writeDaemonStatus never throws and cleans up after a failure', (t) => {
  const dir = makeTempDir(t);
  const target = path.join(dir, 'holiday-frost-status.json');
  fs.mkdirSync(path.join(target, 'occupied'), { recursive: true }); // a rename onto this directory fails
  assert.equal(writeDaemonStatus(target, { pid: 1 }), false);
  assert.deepEqual(fs.readdirSync(dir), ['holiday-frost-status.json']);

  const cyclic = {};
  cyclic.self = cyclic;
  assert.equal(writeDaemonStatus(path.join(dir, 'other.json'), cyclic), false);
  assert.equal(writeDaemonStatus(undefined, { pid: 1 }), false);
});

test('readDaemonStatus answers null for a missing, corrupt or foreign file', (t) => {
  const file = path.join(makeTempDir(t), 'holiday-frost-status.json');
  assert.equal(readDaemonStatus(file), null);
  for (const text of ['', '{"schema":1,"pid":', 'null', '[]', '"x"', '{"pid":1}', '{"schema":2,"pid":1}']) {
    fs.writeFileSync(file, text, 'utf8');
    assert.equal(readDaemonStatus(file), null, text);
  }
  fs.writeFileSync(file, '\uFEFF{"schema":1,"pid":7}', 'utf8');
  assert.equal(readDaemonStatus(file).pid, 7);
  assert.equal(readDaemonStatus(undefined), null);
});
