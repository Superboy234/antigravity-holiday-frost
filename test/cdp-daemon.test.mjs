import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as daemon from '../antigravity/cdp-daemon.mjs';
import { createCdpBridge } from '../antigravity/cdp-bridge.mjs';
import { readDaemonStatus } from '../antigravity/daemon-status.mjs';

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

// --- cdp-3: single-instance guard --------------------------------------------------------------------

const OWN_PID = 4242;
const OTHER_PID = 5151;

/** Fake process table: which pids are alive and which of them are frost daemons. */
function fakeProcesses({ alive = [], daemons = [] } = {}) {
  const calls = { isAlive: [], isDaemon: [], sleepSync: [] };
  return {
    calls,
    options: (pid = OWN_PID) => ({
      pid,
      isAlive: (p) => {
        calls.isAlive.push(p);
        return alive.includes(p);
      },
      isDaemon: (p) => {
        calls.isDaemon.push(p);
        return daemons.includes(p);
      },
      sleepSync: (ms) => calls.sleepSync.push(ms)
    })
  };
}

test('acquirePidLock creates the pid file when none exists and releasePidLock removes it', (t) => {
  const pidFile = path.join(makeTempDir(t), 'nested', 'holiday-frost-daemon.pid');
  const procs = fakeProcesses();

  assert.deepEqual(daemon.acquirePidLock(pidFile, procs.options()), { acquired: true, holderPid: OWN_PID });
  assert.equal(fs.readFileSync(pidFile, 'utf8'), String(OWN_PID), 'a bare pid, the format install.mjs parses');
  assert.equal(daemon.readPidFile(pidFile), OWN_PID);

  assert.equal(daemon.releasePidLock(pidFile, { pid: OWN_PID }), true);
  assert.equal(fs.existsSync(pidFile), false);
  assert.equal(daemon.releasePidLock(pidFile, { pid: OWN_PID }), false, 'releasing twice is harmless');
});

test('acquirePidLock refuses while the recorded pid is a live frost daemon and leaves its file untouched', (t) => {
  const pidFile = path.join(makeTempDir(t), 'daemon.pid');
  fs.writeFileSync(pidFile, `${OTHER_PID}\n`, 'utf8');
  const procs = fakeProcesses({ alive: [OTHER_PID], daemons: [OTHER_PID] });

  assert.deepEqual(daemon.acquirePidLock(pidFile, procs.options()), { acquired: false, holderPid: OTHER_PID });
  assert.equal(fs.readFileSync(pidFile, 'utf8'), `${OTHER_PID}\n`);

  // The loser must not be able to delete the winner's file on its way out (the old behaviour:
  // overwrite on start, then unlink on exit, leaving the first daemon untracked)
  assert.equal(daemon.releasePidLock(pidFile, { pid: OWN_PID }), false);
  assert.equal(fs.readFileSync(pidFile, 'utf8'), `${OTHER_PID}\n`);
});

test('acquirePidLock takes over a stale pid file: dead pid, recycled pid, garbage, or its own pid', (t) => {
  const dir = makeTempDir(t);

  const dead = path.join(dir, 'dead.pid');
  fs.writeFileSync(dead, String(OTHER_PID), 'utf8');
  assert.equal(daemon.acquirePidLock(dead, fakeProcesses().options()).acquired, true);
  assert.equal(daemon.readPidFile(dead), OWN_PID);

  // After a reboot the old pid is often alive again as some unrelated program
  const recycled = path.join(dir, 'recycled.pid');
  fs.writeFileSync(recycled, String(OTHER_PID), 'utf8');
  const recycledProcs = fakeProcesses({ alive: [OTHER_PID], daemons: [] });
  assert.equal(daemon.acquirePidLock(recycled, recycledProcs.options()).acquired, true);
  assert.equal(daemon.readPidFile(recycled), OWN_PID);
  assert.deepEqual(recycledProcs.calls.isDaemon, [OTHER_PID]);

  // Unreadable content gets one short re-read (another instance may be between create and write)
  const garbage = path.join(dir, 'garbage.pid');
  fs.writeFileSync(garbage, 'not-a-pid', 'utf8');
  const garbageProcs = fakeProcesses();
  assert.equal(daemon.acquirePidLock(garbage, garbageProcs.options()).acquired, true);
  assert.equal(daemon.readPidFile(garbage), OWN_PID);
  assert.equal(garbageProcs.calls.sleepSync.length, 1);

  // The pid in the file is ours: left over from a previous boot, the OS handed us the same number
  const own = path.join(dir, 'own.pid');
  fs.writeFileSync(own, String(OWN_PID), 'utf8');
  const ownProcs = fakeProcesses({ alive: [OWN_PID], daemons: [OWN_PID] });
  assert.equal(daemon.acquirePidLock(own, ownProcs.options()).acquired, true);
  assert.deepEqual(ownProcs.calls.isAlive, [], 'never asks whether "the other daemon" (itself) is alive');
});

test('a live process that cannot be identified keeps the pid file, and the new daemon does not start', (t) => {
  const pidFile = path.join(makeTempDir(t), 'daemon.pid');
  fs.writeFileSync(pidFile, String(OTHER_PID), 'utf8');
  const bridge = { started: 0, start() { this.started += 1; } };
  const logs = [];
  const start = (isDaemon, isAlive = () => true) =>
    daemon.startDaemon({ bridge, pidFile, log: (m) => logs.push(m), lockOptions: { pid: OWN_PID, isAlive, isDaemon, sleepSync: () => {} } });

  const unsure = start(() => null);
  assert.deepEqual([unsure.started, unsure.uncertain, unsure.holderPid, bridge.started], [false, true, OTHER_PID, 0]);
  assert.equal(daemon.readPidFile(pidFile), OTHER_PID);
  assert.match(logs.join('\n'), new RegExp(`PID ${OTHER_PID}\\b.*could not be identified`));
  assert.equal(start(() => true).uncertain, false, 'a known daemon is a definite answer');

  let alive = true; // it ends while the query runs
  const taken = start(() => {
    alive = false;
    return null;
  }, () => alive);
  assert.deepEqual([taken.started, daemon.readPidFile(pidFile)], [true, OWN_PID]);
});

test('identifyFrostDaemon answers "unknown" for a Node.js program whose command line is withheld', () => {
  const identify = (answers) => {
    const asked = [];
    const run = (command) => {
      asked.push(command.replace('.exe', ''));
      return answers[command.replace('.exe', '')] ?? { status: null, stdout: '' };
    };
    return [daemon.identifyFrostDaemon(4242, { platform: 'win32', run }), asked.join()];
  };
  const list = (name) => ({ status: 0, stdout: `"${name}","4242","Console","1","90,000 K"\r\n` });
  const cim = (stdout) => ({ status: 0, stdout });
  const daemonCmd = '"C:\\node.exe" "C:\\hf\\antigravity\\cdp-daemon.mjs" --quiet\r\n';

  assert.deepEqual(identify({ tasklist: list('svchost.exe') }), [false, 'tasklist'], 'no slow query for other programs');
  assert.deepEqual(identify({ tasklist: list('node.exe'), powershell: cim(daemonCmd) }), [true, 'tasklist,powershell']);
  assert.deepEqual(identify({ tasklist: list('node.exe'), powershell: cim('"C:\\node.exe" other.js\r\n') })[0], false);
  assert.equal(identify({ tasklist: list('node.exe') })[0], null, 'the query timed out');
  assert.equal(identify({ tasklist: list('node.exe'), powershell: cim('\r\n') })[0], null, 'elevated');
  assert.equal(identify({ powershell: cim(daemonCmd) })[0], true, 'tasklist failed');
  assert.equal(identify({})[0], null);
  assert.equal(daemon.identifyFrostDaemon(4242, { platform: 'darwin', run: () => ({ status: 1, stdout: '' }) }), null);
});

test('a pid file that is still empty is given time: another daemon may be writing it', (t) => {
  const pidFile = path.join(makeTempDir(t), 'daemon.pid');
  fs.writeFileSync(pidFile, '');
  let naps = 0;
  const lock = daemon.acquirePidLock(pidFile, {
    pid: OWN_PID,
    isAlive: () => true,
    isDaemon: () => true,
    sleepSync: () => {
      if (++naps === 5) fs.writeFileSync(pidFile, String(OTHER_PID));
    }
  });
  assert.deepEqual([lock.acquired, lock.holderPid], [false, OTHER_PID]);
});

test('a daemon that cannot tell whether another one runs asks again until it knows', async () => {
  const answers = [{ started: false, uncertain: true }, { started: false, uncertain: true }, { started: true, uncertain: false }];
  const pauses = [];
  const run = await daemon.waitForCertainty({ started: false, uncertain: true }, () => answers.shift(), {
    sleep: async (ms) => pauses.push(ms)
  });
  assert.equal(run.started, true);
  assert.equal(pauses.length, 3);
  assert.ok(pauses[0] < pauses[1] && pauses[1] < pauses[2], 'with growing pauses');
  assert.deepEqual(await daemon.waitForCertainty({ started: false, uncertain: false }, assert.fail), { started: false, uncertain: false });
});

test('a lock taken by another daemon during the identity query is not deleted', (t) => {
  const pidFile = path.join(makeTempDir(t), 'daemon.pid');
  const STALE_PID = 777;
  fs.writeFileSync(pidFile, String(STALE_PID), 'utf8');
  const lock = daemon.acquirePidLock(pidFile, {
    pid: OWN_PID,
    isAlive: () => true,
    isDaemon: (pid) => {
      if (pid === OTHER_PID) return true;
      fs.writeFileSync(pidFile, String(OTHER_PID), 'utf8'); // the query takes seconds; the other one was faster
      return false;
    },
    sleepSync: () => {}
  });
  assert.deepEqual(lock, { acquired: false, holderPid: OTHER_PID });
  assert.equal(daemon.readPidFile(pidFile), OTHER_PID);
});

test('startDaemon starts the bridge only for the instance that owns the pid file', (t) => {
  const pidFile = path.join(makeTempDir(t), 'daemon.pid');
  const makeBridge = () => ({ started: 0, start() { this.started += 1; } });
  const logs = [];

  // First daemon
  const first = makeBridge();
  const procs = fakeProcesses({ alive: [OTHER_PID], daemons: [OTHER_PID] });
  const runFirst = daemon.startDaemon({ bridge: first, pidFile, lockOptions: procs.options(OTHER_PID) });
  assert.equal(runFirst.started, true);
  assert.equal(first.started, 1);
  assert.equal(daemon.readPidFile(pidFile), OTHER_PID);

  // Second daemon (e.g. `npm start` next to the autostart one): must not start, overwrite or delete
  const second = makeBridge();
  const runSecond = daemon.startDaemon({ bridge: second, pidFile, log: (m) => logs.push(m), lockOptions: procs.options(OWN_PID) });
  assert.equal(runSecond.started, false);
  assert.equal(runSecond.holderPid, OTHER_PID);
  assert.equal(second.started, 0);
  assert.match(logs.join('\n'), new RegExp(`already running \\(PID ${OTHER_PID}\\)`));
  runSecond.release(); // what its exit path calls
  assert.equal(daemon.readPidFile(pidFile), OTHER_PID, 'the running daemon stays tracked');

  runFirst.release();
  assert.equal(fs.existsSync(pidFile), false);
});

test('startDaemon still runs when the pid file cannot be written at all', (t) => {
  const dir = makeTempDir(t);
  const blocker = path.join(dir, 'not-a-directory');
  fs.writeFileSync(blocker, 'x', 'utf8');
  const bridge = { started: 0, start() { this.started += 1; } };
  const run = daemon.startDaemon({ bridge, pidFile: path.join(blocker, 'daemon.pid'), lockOptions: fakeProcesses().options() });
  assert.equal(run.started, true, 'same as before: an unwritable pid file does not stop the daemon');
  assert.equal(bridge.started, 1);
  run.release();
});

test('readProcessCommandLine asks the platform for the command line and tolerates failures', () => {
  const runs = [];
  const run = (answer) => (command, args) => {
    runs.push([command, ...args]);
    return answer;
  };

  assert.equal(
    daemon.readProcessCommandLine(4242, {
      platform: 'win32',
      run: run({ status: 0, stdout: '"C:\\node\\node.exe" "C:\\repo\\antigravity\\cdp-daemon.mjs" --quiet\r\n' })
    }),
    '"C:\\node\\node.exe" "C:\\repo\\antigravity\\cdp-daemon.mjs" --quiet'
  );
  assert.equal(runs[0][0], 'powershell.exe');
  assert.match(runs[0].join(' '), /ProcessId = 4242/);

  assert.equal(
    daemon.readProcessCommandLine(4242, {
      platform: 'linux',
      readFile: (file) => {
        assert.equal(file, '/proc/4242/cmdline');
        return '/usr/bin/node\0/home/u/frost/antigravity/cdp-daemon.mjs\0--quiet\0';
      },
      run: () => assert.fail('ps is not needed when /proc answers')
    }),
    '/usr/bin/node /home/u/frost/antigravity/cdp-daemon.mjs --quiet'
  );

  runs.length = 0;
  assert.equal(
    daemon.readProcessCommandLine(4242, { platform: 'darwin', run: run({ status: 0, stdout: 'node /x/cdp-daemon.mjs\n' }) }),
    'node /x/cdp-daemon.mjs'
  );
  assert.deepEqual(runs[0], ['ps', '-p', '4242', '-o', 'args=']);

  // Unknown is null, never a throw: denied query, missing tool, empty answer, nonsense pid
  assert.equal(daemon.readProcessCommandLine(4242, { platform: 'win32', run: run({ status: 1, stdout: '' }) }), null);
  assert.equal(daemon.readProcessCommandLine(4242, { platform: 'darwin', run: run({ status: 0, stdout: '  \n' }) }), null);
  assert.equal(
    daemon.readProcessCommandLine(4242, {
      platform: 'darwin',
      run: () => {
        throw new Error('ENOENT');
      }
    }),
    null
  );
  assert.equal(daemon.readProcessCommandLine('4242; rm -rf', { platform: 'darwin', run: () => assert.fail('must not run') }), null);
});

test('isFrostDaemonCommandLine matches the daemon script and nothing that merely looks similar', () => {
  assert.equal(daemon.isFrostDaemonCommandLine('"C:\\Program Files\\nodejs\\node.exe" "C:\\Repo\\Antigravity\\CDP-Daemon.mjs" --quiet'), true);
  assert.equal(daemon.isFrostDaemonCommandLine('/usr/bin/node /home/u/frost/antigravity/cdp-daemon.mjs --quiet'), true);
  assert.equal(daemon.isFrostDaemonCommandLine('node --test test/cdp-daemon.test.mjs'), false);
  assert.equal(daemon.isFrostDaemonCommandLine('node antigravity/install.mjs status'), false);
  assert.equal(daemon.isFrostDaemonCommandLine('chrome.exe --type=renderer'), false);
  assert.equal(daemon.isFrostDaemonCommandLine(''), false);
  assert.equal(daemon.isFrostDaemonCommandLine(null), false);
});

test('the real process queries answer for this very process without throwing', (t) => {
  assert.equal(daemon.isPidAlive(process.pid), true);
  if (process.platform === 'win32') {
    // The Windows query starts PowerShell + CIM (several seconds): exercised through the fake above
    t.diagnostic('real command-line query skipped on win32');
  } else {
    const commandLine = daemon.readProcessCommandLine(process.pid);
    assert.ok(commandLine === null || typeof commandLine === 'string');
    // This test process is a node process, but it is not the daemon
    assert.equal(daemon.isFrostDaemonCommandLine(commandLine), false);
  }
  assert.equal(daemon.isPidAlive(0), false);
  assert.equal(daemon.isPidAlive(Number.NaN), false);
});

test('a service-managed loser stands by until the holder exits instead of exiting into a relaunch loop', async () => {
  assert.equal(daemon.getServiceManager({ XPC_SERVICE_NAME: 'com.antigravity.holiday-frost' }, 77), 'launchd');
  assert.equal(daemon.getServiceManager({ INVOCATION_ID: 'abc', SYSTEMD_EXEC_PID: '77' }, 77), 'systemd');
  // Inherited from a terminal that is itself a systemd/launchd job: not our supervisor
  assert.equal(daemon.getServiceManager({ INVOCATION_ID: 'abc', SYSTEMD_EXEC_PID: '12' }, 77), null);
  assert.equal(daemon.getServiceManager({ INVOCATION_ID: 'abc' }, 77), null);
  assert.equal(daemon.getServiceManager({ XPC_SERVICE_NAME: 'application.com.apple.Terminal.1' }, 77), null);
  assert.equal(daemon.getServiceManager({ XPC_SERVICE_NAME: '0' }, 77), null);
  assert.equal(daemon.getServiceManager({}, 77), null);

  let polls = 0;
  const sleeps = [];
  await daemon.waitForPidExit(OTHER_PID, {
    isAlive: () => ++polls < 4,
    sleep: async (ms) => sleeps.push(ms),
    intervalMs: 10000
  });
  assert.equal(polls, 4);
  assert.deepEqual(sleeps, [10000, 10000, 10000]);
});

test('--allow-default-port is off unless given', () => {
  assert.equal(daemon.parseCliArgs(['--quiet']).allowDefaultPort, false);
  assert.equal(daemon.parseCliArgs(['--quiet', '--allow-default-port']).allowDefaultPort, true);
});

// --- status file --------------------------------------------------------------------------------------

test('the status reporter writes the documented shape and adds the build once it is known', (t) => {
  const statusPath = path.join(makeTempDir(t), 'holiday-frost-status.json');
  const daemonStartedAt = '2026-01-02T03:04:05.678Z';
  const reporter = daemon.createStatusReporter({ statusPath, pid: 4242, daemonStartedAt });
  reporter.setBuildInfo({ version: '1.2.3', commit: 'abc1234', dirty: false });
  assert.equal(readDaemonStatus(statusPath), null, 'nothing is written before the bridge reported');

  const snapshot = {
    state: 'attached',
    port: 50001,
    portSource: 'DevToolsActivePort(stable)',
    appVersion: '2.43.0',
    attachedTargets: 1,
    lastInjectedAt: daemonStartedAt,
    lastError: null,
    hotReloadCount: 0,
    hotReloadedAt: null
  };
  reporter.onStatus(snapshot);
  const { updatedAt, ...rest } = readDaemonStatus(statusPath);
  assert.equal(new Date(updatedAt).toISOString(), updatedAt);
  assert.deepEqual(rest, {
    schema: 1,
    pid: 4242,
    daemonVersion: '1.2.3',
    daemonCommit: 'abc1234',
    daemonStartedAt,
    ...snapshot
  });
});

test('a daemon that lost the pid file does not touch the status of the running one', (t) => {
  const dir = makeTempDir(t);
  const pidFile = path.join(dir, 'daemon.pid');
  fs.writeFileSync(pidFile, '111', 'utf8');
  const written = [];
  const bridge = createCdpBridge({
    configPath: path.join(dir, 'holiday-frost.json'),
    probe: async () => ({ port: null, targets: [], endpoints: [] }),
    onStatus: (snapshot) => written.push(snapshot.state)
  });
  const run = daemon.startDaemon({ bridge, pidFile, lockOptions: { pid: 222, isAlive: () => true, isDaemon: () => true } });
  assert.equal(run.started, false);
  bridge.stop();
  bridge.reportError(new Error('late'));
  assert.deepEqual(written, []);
});

// --- cdp-9 / updater-installer-8: self-restart after an update ------------------------------------------

test('a self-restart keeps the options the daemon was started with', () => {
  const script = 'C:\\frost\\antigravity\\cdp-daemon.mjs';
  // What install.mjs writes: Run """<node>"" ""<script>"" --quiet"
  const vbsContent = `WshShell.Run """C:\\node.exe"" ""${script}"" --quiet", 0, False\r\n`;
  const build = (argv, options = {}) =>
    daemon.buildRespawnCommand(argv, { platform: 'win32', env: {}, vbsContent, script, ...options });

  // The installed launcher, only when nothing would be lost
  assert.deepEqual(build(['--quiet']), { launcher: 'vbs', args: ['--quiet'] });
  assert.equal(build(['--quiet'], { vbsContent: null }).launcher, 'node');
  assert.equal(build(['--quiet'], { platform: 'linux' }).launcher, 'node');
  assert.equal(build(['--quiet'], { script: 'D:\\other\\antigravity\\cdp-daemon.mjs' }).launcher, 'node', 'another checkout');
  assert.equal(build(['--quiet'], { env: { AG_HOLIDAY_FROST_CONFIG: 'D:\\work.json' } }).launcher, 'node', 'WMI drops it');

  const argv = ['--config', 'D:\\frost\\work.json', '--port', '9333', '--channel=insiders', '--allow-default-port'];
  for (const platform of ['win32', 'darwin', 'linux']) {
    assert.deepEqual(build(argv, { platform }), { launcher: 'node', args: [...argv, '--quiet'] }, platform);
  }
  assert.deepEqual(build(['--once', '--uninstall-live']).args, ['--quiet'], 'one-shot modes are never passed on');
});

test('a self-restart recognises the launcher file the installer writes', async (t) => {
  const { buildWinVbsContent, writeWinVbsLauncher } = await import('../antigravity/install.mjs');
  const script = 'C:\\使用者\\frost\\antigravity\\cdp-daemon.mjs';
  const vbsPath = path.join(makeTempDir(t), 'daemon.vbs');
  const launcherFor = () =>
    daemon.buildRespawnCommand(['--quiet'], {
      platform: 'win32',
      env: {},
      script,
      vbsContent: daemon.readWinLauncher(vbsPath)
    }).launcher;
  assert.equal(launcherFor(), 'node', 'no launcher installed');
  writeWinVbsLauncher(vbsPath, buildWinVbsContent('C:\\node.exe', script));
  assert.equal(launcherFor(), 'vbs');
  // Written by 1.6.0: Windows misreads non-ASCII paths in it and starts nothing
  fs.writeFileSync(vbsPath, buildWinVbsContent('C:\\node.exe', script), 'utf8');
  assert.equal(launcherFor(), 'node');
});

test('a daemon owned by launchd or systemd starts no copy of itself', () => {
  for (const serviceManager of ['launchd', 'systemd']) {
    assert.equal(daemon.buildRespawnCommand(['--quiet'], { env: {}, serviceManager }).launcher, 'service');
  }
});
