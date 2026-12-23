#!/usr/bin/env node
/**
 * Antigravity Holiday Frost — Standalone CLI CDP Injector Daemon (antigravity/cdp-daemon.mjs)
 *
 * Supports automatic source-file hot reload, config hot sync, and self-restart after GitHub updates.
 *
 * Usage:
 *   node antigravity/cdp-daemon.mjs [--once] [--uninstall-live] [--port 9222] [--channel auto] [--quiet]
 *                                   [--config <file>] [--pid-file <file>] [--allow-default-port]
 *
 * The debugging port comes from Antigravity's own files; --port (or AG_HOLIDAY_FROST_CDP_PORT) names it
 * instead. --allow-default-port (or AG_HOLIDAY_FROST_ALLOW_DEFAULT_PORT=1) also tries 9222 / 9223 when
 * they identify themselves as Antigravity; in-app updates stay disabled on a port found that way.
 *
 * Only one long-running daemon runs per pid file: a second one exits (or, under launchd / systemd,
 * stands by) instead of taking over the pid file. `--pid-file` gives a deliberately separate instance
 * (another port or config) its own file; install.mjs only tracks the default one.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveConfigPath } from '../src/config-store.mjs';
import { createCdpBridge, removeLiveOverlay } from './cdp-bridge.mjs';
import { getDaemonStatusPath, writeDaemonStatus } from './daemon-status.mjs';
import { getLocalBuildInfo } from './updater.mjs';

const __filename = fileURLToPath(import.meta.url);
export const PID_FILE_PATH = path.join(os.homedir(), '.gemini', 'antigravity', 'holiday-frost-daemon.pid');
const WIN_VBS_PATH = path.join(os.homedir(), '.gemini', 'antigravity', 'holiday-frost-daemon.vbs');
// Must stay equal to MAC_LABEL in install.mjs (launchd exports it to the job as XPC_SERVICE_NAME)
const LAUNCHD_LABEL = 'com.antigravity.holiday-frost';

export function resolvePidFilePath(overridePath = '') {
  return overridePath && typeof overridePath === 'string' ? path.resolve(overridePath) : PID_FILE_PATH;
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

/** The pid recorded in a pid file, or null. The file holds a bare decimal pid (install.mjs reads it too). */
export function readPidFile(pidFile) {
  try {
    const pid = Number.parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

/** Command line of a running process, or null when it cannot be determined. Never throws. */
export function readProcessCommandLine(
  pid,
  { platform = process.platform, run = spawnSync, readFile = fs.readFileSync } = {}
) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  const clean = (text) => String(text || '').replace(/\0/g, ' ').trim() || null;
  try {
    if (platform === 'win32') {
      const res = run(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `(Get-CimInstance -ClassName Win32_Process -Filter 'ProcessId = ${pid}').CommandLine`
        ],
        // A cold PowerShell + CIM start takes several seconds; it only runs when the pid file names a
        // live process other than this one, and a timeout just means "unknown"
        { encoding: 'utf8', windowsHide: true, timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      return res && res.status === 0 ? clean(res.stdout) : null;
    }
    if (platform === 'linux') {
      try {
        const viaProc = clean(readFile(`/proc/${pid}/cmdline`, 'utf8'));
        if (viaProc) return viaProc;
      } catch {}
    }
    const res = run('ps', ['-p', String(pid), '-o', 'args='], {
      encoding: 'utf8',
      timeout: 4000,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return res && res.status === 0 ? clean(res.stdout) : null;
  } catch {
    return null;
  }
}

/** True for the command line of a long-running frost daemon (not --once / --uninstall-live one-shots). */
export function isFrostDaemonCommandLine(commandLine) {
  if (typeof commandLine !== 'string') return false;
  if (!/(?:^|[\\/"'\s])cdp-daemon\.mjs(?=$|["'\s])/i.test(commandLine)) return false;
  return !/\s--(?:once|uninstall-live)(?=$|[\s=])/.test(commandLine);
}

/** The program name from `tasklist /FO CSV /NH`; it never tells the command line. */
export function parseTasklistInfo(stdout) {
  return { name: /^\s*"([^"]+)","\d+"/.exec(String(stdout ?? ''))?.[1] ?? '', commandLine: '' };
}

/**
 * Whether a live process is a frost daemon: true, false, or null when that cannot be told (query timed
 * out, denied, or an elevated Node.js program). A pid left over from a previous boot often belongs to
 * another program by now; on Windows its name settles that without the slow command line query.
 */
export function identifyFrostDaemon(pid, { platform = process.platform, run = spawnSync, readFile = fs.readFileSync } = {}) {
  if (platform === 'win32') {
    try {
      const res = run('tasklist.exe', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 8000,
        stdio: ['ignore', 'pipe', 'ignore']
      });
      const { name } = parseTasklistInfo(res?.status === 0 ? res.stdout : '');
      if (name && !/^node/i.test(name)) return false;
    } catch {}
  }
  const commandLine = readProcessCommandLine(pid, { platform, run, readFile });
  return commandLine === null ? null : isFrostDaemonCommandLine(commandLine);
}

function isEmptyFile(file) {
  try {
    return fs.statSync(file).size === 0;
  } catch {
    return false;
  }
}

function sleepSyncMs(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {}
}

/**
 * Single-instance lock on the pid file. Returns { acquired, holderPid }, plus uncertain: true when the
 * recorded process is alive and could not be identified. The file is kept then: replacing it would leave
 * a daemon running that nobody can find any more.
 *
 * The file is created exclusively, so two daemons starting together cannot both win. An existing file
 * only blocks when its pid is alive AND that process is a frost daemon; anything else (dead pid, pid
 * recycled by another program, unreadable content) is stale and replaced. Throws on file-system errors
 * other than "already exists".
 */
export function acquirePidLock(
  pidFile,
  { pid = process.pid, isAlive = isPidAlive, isDaemon = identifyFrostDaemon, sleepSync = sleepSyncMs } = {}
) {
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    let fd = null;
    try {
      fd = fs.openSync(pidFile, 'wx');
    } catch (err) {
      if (!err || err.code !== 'EEXIST') throw err;
    }
    if (fd !== null) {
      try {
        fs.writeSync(fd, String(pid));
      } finally {
        fs.closeSync(fd);
      }
      return { acquired: true, holderPid: pid };
    }

    let holder = readPidFile(pidFile);
    // Another instance may be between creating the file and writing its pid; an empty file gets longer
    for (let naps = 0; holder === null && (naps === 0 || (naps < 20 && isEmptyFile(pidFile))); naps++) {
      sleepSync(60);
      holder = readPidFile(pidFile);
    }
    if (holder === pid) return { acquired: true, holderPid: pid };
    if (holder !== null && isAlive(holder)) {
      const verdict = isDaemon(holder);
      if (verdict === true) return { acquired: false, holderPid: holder };
      if (verdict === null && isAlive(holder)) return { acquired: false, holderPid: holder, uncertain: true };
    }
    // isDaemon() can take seconds. If another instance replaced the file meanwhile, it is not stale any more.
    if (readPidFile(pidFile) !== holder) continue;
    try {
      fs.unlinkSync(pidFile);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
  }
  return { acquired: false, holderPid: readPidFile(pidFile) };
}

/** Remove the pid file, but only when it still records `pid`. Returns whether it was removed. */
export function releasePidLock(pidFile, { pid = process.pid } = {}) {
  try {
    if (readPidFile(pidFile) !== pid) return false;
    fs.unlinkSync(pidFile);
    return true;
  } catch {
    return false;
  }
}

/**
 * 'launchd' / 'systemd' when this very process is the job a service manager keeps alive, else null.
 * Both variables are inherited by children, so the launchd label must be ours and SYSTEMD_EXEC_PID
 * must name this process (a shell inside a terminal that is itself a systemd unit does not count).
 */
export function getServiceManager(env = process.env, pid = process.pid) {
  if (env.XPC_SERVICE_NAME === LAUNCHD_LABEL) return 'launchd';
  if (env.INVOCATION_ID && env.SYSTEMD_EXEC_PID === String(pid)) return 'systemd';
  return null;
}

export async function waitForPidExit(
  pid,
  { isAlive = isPidAlive, intervalMs = 10000, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}
) {
  while (isAlive(pid)) {
    await sleep(intervalMs);
  }
}

/**
 * Repeat a start while its result is uncertain, after 10 s, 20 s, ... at most 5 minutes. The query mostly
 * fails because the computer is busy, so the next one usually settles it.
 */
export async function waitForCertainty(
  run,
  startAgain,
  { sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}
) {
  for (let delay = 10000; run.uncertain; delay = Math.min(delay * 2, 300000)) {
    await sleep(delay);
    run = startAgain();
  }
  return run;
}

/**
 * Take the single-instance lock and start the bridge. When another daemon owns the pid file nothing
 * is started and release() is a no-op, so the loser can neither overwrite nor delete the owner's file.
 * An unwritable pid file does not stop the daemon (it runs untracked, as it always did).
 */
export function startDaemon({ bridge, pidFile = PID_FILE_PATH, log = null, lockOptions = {} } = {}) {
  const ownPid = lockOptions.pid ?? process.pid;
  let lock = null;
  try {
    lock = acquirePidLock(pidFile, lockOptions);
  } catch (err) {
    log?.(`[holiday-frost] PID file unavailable (${err?.code || err?.message || 'error'}); running untracked.`);
  }
  if (lock && !lock.acquired) {
    const uncertain = Boolean(lock.uncertain);
    log?.(
      uncertain
        ? `[holiday-frost] PID ${lock.holderPid} from ${pidFile} could not be identified and may be a running daemon; not starting yet.`
        : `[holiday-frost] Another daemon is already running (PID ${lock.holderPid}); not starting a second one.`
    );
    return { started: false, uncertain, holderPid: lock.holderPid, release() {} };
  }
  let owned = Boolean(lock);
  bridge.start();
  return {
    started: true,
    uncertain: false,
    holderPid: ownPid,
    release() {
      if (!owned) return;
      owned = false;
      releasePidLock(pidFile, { pid: ownPid });
    }
  };
}

/**
 * Adds what only the process knows (pid, start time, the build it was started from) to the bridge's
 * status snapshots and writes them. The build is the one in memory: after a git update that needs a
 * restart, `daemonCommit` stays the old one until the daemon was really replaced.
 */
export function createStatusReporter({
  statusPath,
  pid = process.pid,
  daemonStartedAt = new Date().toISOString(),
  write = writeDaemonStatus
}) {
  let snapshot = null;
  let build = null;
  const flush = () => {
    if (!snapshot) return;
    write(statusPath, {
      pid,
      daemonVersion: build?.version ?? null,
      daemonCommit: build?.commit ?? null,
      daemonStartedAt,
      updatedAt: new Date().toISOString(),
      ...snapshot
    });
  };
  return {
    onStatus(next) {
      snapshot = next;
      flush();
    },
    setBuildInfo(info) {
      build = info;
      flush();
    }
  };
}

/**
 * True when `argv1` (process.argv[1]) names this module file. Node resolves symlinks and junctions for
 * import.meta.url but not for argv[1], so both sides are compared as real paths; a plain string
 * comparison made the daemon exit silently when started through a linked directory.
 * Falls back to the resolved path when realpath fails; Windows paths compare case-insensitively.
 */
export function isMainModule(argv1, moduleFile, { realpath = fs.realpathSync, platform = process.platform } = {}) {
  if (!argv1 || typeof argv1 !== 'string' || !moduleFile) return false;
  let modulePath;
  try {
    modulePath =
      moduleFile instanceof URL || /^file:/i.test(String(moduleFile)) ? fileURLToPath(moduleFile) : String(moduleFile);
  } catch {
    return false;
  }
  const canonical = (p) => {
    const resolved = path.resolve(p);
    let real = resolved;
    try {
      real = String(realpath(resolved));
    } catch {}
    return platform === 'win32' ? real.toLowerCase() : real;
  };
  return canonical(argv1) === canonical(modulePath);
}

export function parseCliArgs(argv = process.argv.slice(2)) {
  const has = (flag) => argv.includes(flag);
  const get = (flag, fallback = null) => {
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === flag && i + 1 < argv.length) return argv[i + 1];
      if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1);
    }
    return fallback;
  };
  const rawPort = get('--port', null);
  return {
    once: has('--once'),
    uninstallLive: has('--uninstall-live'),
    quiet: has('--quiet'),
    port: rawPort ? Number.parseInt(rawPort, 10) : null,
    allowDefaultPort: has('--allow-default-port'),
    channel: get('--channel', 'auto'),
    configPath: get('--config', ''),
    pidFile: get('--pid-file', '')
  };
}

/**
 * How to replace this daemon after an update: { launcher, args }.
 *   'service' - launchd / systemd owns the process and restarts it; a copy started here would survive
 *               next to the restarted job.
 *   'vbs'     - the installed Windows launcher, started through WMI so that it leaves our job object. It
 *               hard-codes "--quiet" and does not get our environment, so it is only used when neither
 *               matters and when it starts this very script (it is shared by all checkouts).
 *   'node'    - a detached copy with the same options.
 */
export function buildRespawnCommand(
  argv,
  { platform = process.platform, env = process.env, vbsContent = null, script = __filename, serviceManager = null } = {}
) {
  const args = argv.filter((arg) => !['--quiet', '--once', '--uninstall-live'].includes(arg));
  args.push('--quiet'); // the replacement has no console
  if (serviceManager) return { launcher: 'service', args };
  const customEnv = Object.keys(env).some((key) => key.startsWith('AG_HOLIDAY_FROST_') && env[key]);
  const vbsStartsThisScript =
    typeof vbsContent === 'string' && vbsContent.toLowerCase().includes(`"${script}"`.toLowerCase());
  if (platform === 'win32' && args.length === 1 && !customEnv && vbsStartsThisScript) return { launcher: 'vbs', args };
  return { launcher: 'node', args };
}

/** Text of a Windows launcher: UTF-16LE with a BOM since 1.7.0, BOM-less UTF-8 before. */
export function decodeWinLauncher(bytes) {
  return bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.toString('utf16le', 2) : bytes.toString('utf8');
}

/** The installed launcher, or null when there is none that Windows Script Host reads correctly. */
export function readWinLauncher(vbsPath = WIN_VBS_PATH) {
  try {
    const bytes = fs.readFileSync(vbsPath);
    // Without a BOM it is read in the system code page, which garbles non-ASCII paths; nothing starts then
    if (bytes[0] !== 0xff && bytes.some((byte) => byte > 0x7f)) return null;
    return decodeWinLauncher(bytes);
  } catch {
    return null;
  }
}

function respawnDaemonSelf() {
  const { launcher, args } = buildRespawnCommand(process.argv.slice(2), {
    vbsContent: process.platform === 'win32' ? readWinLauncher() : null,
    serviceManager: getServiceManager()
  });
  if (launcher === 'service') return;
  if (launcher === 'vbs') {
    const escaped = WIN_VBS_PATH.replace(/'/g, "''");
    const psCmd = `Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'wscript.exe //B //NoLogo "${escaped}"' } | Out-Null`;
    const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5000
    });
    if (res.status === 0) return;
  }
  const child = spawn(process.execPath, [__filename, ...args], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  });
  child.unref();
}

async function main() {
  const opts = parseCliArgs();
  const configPath = resolveConfigPath(opts.configPath);
  const log = opts.quiet ? null : (msg) => console.log(msg);

  if (opts.uninstallLive) {
    const res = await removeLiveOverlay({
      channel: opts.channel,
      explicitPort: opts.port,
      allowDefaultPort: opts.allowDefaultPort
    });
    if (log) {
      if (res.port) {
        log(`[holiday-frost] Removed live overlay from ${res.cleaned} target(s) on port ${res.port}.`);
      } else {
        log('[holiday-frost] No active Antigravity CDP targets found.');
      }
    }
    return;
  }

  let bridge;
  let run = null;
  const cleanupAndExit = (respawn = false) => {
    bridge?.stop();
    // Only the instance that took the lock removes the pid file
    run?.release();
    if (respawn) {
      respawnDaemonSelf();
    }
    process.exit(0);
  };

  // Written by the instance that really runs: a bridge that was never started reports nothing, so a
  // second daemon, a stand-by one and --once leave the owner's status file alone
  const daemonStartedAt = new Date().toISOString();
  const reporter = createStatusReporter({ statusPath: getDaemonStatusPath(configPath), daemonStartedAt });

  bridge = createCdpBridge({
    configPath,
    daemonStartedAt,
    onStatus: reporter.onStatus,
    channel: opts.channel,
    explicitPort: opts.port,
    allowDefaultPort: opts.allowDefaultPort,
    onRestartRequested: () => cleanupAndExit(true),
    logger: log
  });

  if (opts.once) {
    const count = await bridge.syncTargets();
    log?.(`[holiday-frost] One-shot inject completed (${count} target(s) updated).`);
    bridge.stop();
    return;
  }

  process.on('SIGINT', () => cleanupAndExit(false));
  process.on('SIGTERM', () => cleanupAndExit(false));
  process.on('unhandledRejection', (reason) => {
    log?.(`[holiday-frost] Unhandled rejection: ${reason?.stack || reason}`);
    bridge.reportError(reason);
  });
  void getLocalBuildInfo().then(reporter.setBuildInfo, () => {});

  const pidFile = resolvePidFilePath(opts.pidFile);
  const start = () => startDaemon({ bridge, pidFile, log });
  run = await waitForCertainty(start(), start);
  while (!run.started) {
    const manager = getServiceManager();
    if (!manager) {
      bridge.stop();
      return;
    }
    // Exiting would make launchd (KeepAlive) / systemd (Restart=always) relaunch this job in a loop:
    // wait for the other instance to go away, then take over.
    log?.(`[holiday-frost] Managed by ${manager}: standing by until PID ${run.holderPid} exits.`);
    if (run.holderPid) {
      await waitForPidExit(run.holderPid);
    } else {
      await new Promise((resolve) => setTimeout(resolve, 10000));
    }
    run = await waitForCertainty(start(), start);
  }
  setInterval(() => {}, 3600000);
}

if (isMainModule(process.argv[1], __filename)) {
  main().catch((err) => {
    console.error(`[holiday-frost] Fatal error: ${err.message}`);
    process.exit(1);
  });
}
