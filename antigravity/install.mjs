#!/usr/bin/env node
/**
 * Antigravity Holiday Frost — Cross-Platform Daemon Service Installer (antigravity/install.mjs)
 *
 * Follows the same clean, zero-sidebar-clutter architecture as antigravity-codex-theme:
 *   - Default `install`: registers a silent background CDP daemon service
 *     (Windows Task Scheduler + silent .vbs, macOS LaunchAgent, Linux systemd --user)
 *     and injects native-style Settings sidebar tab ("節慶點綴 / Seasonal Touches") with NO left-sidebar clutter.
 *   - Optional `--with-sidecar`: also installs the optional Sidecar Web-UI Studio panel.
 *
 * Commands:
 *   node antigravity/install.mjs status
 *   node antigravity/install.mjs install [--with-sidecar]
 *   node antigravity/install.mjs uninstall
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveConfigPath, readConfig, writeConfig } from '../src/config-store.mjs';
import { probeActiveTargets } from './cdp-discovery.mjs';
import { PID_FILE_PATH, decodeWinLauncher } from './cdp-daemon.mjs';
import { getDaemonStatusPath, readDaemonStatus } from './daemon-status.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const WIN_RUN_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const WIN_TASK_NAME = 'AntigravityHolidayFrostDaemon';
const MAC_LABEL = 'com.antigravity.holiday-frost';
const LINUX_UNIT = 'antigravity-holiday-frost.service';

const RUNTIME_DATA_DIR = path.join(os.homedir(), '.gemini', 'antigravity');
const WIN_VBS_PATH = path.join(RUNTIME_DATA_DIR, 'holiday-frost-daemon.vbs');
const SIDECAR_PLUGIN_DIR = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'antigravity-holiday-frost');
const DAEMON_SCRIPT = path.join(REPO_ROOT, 'antigravity', 'cdp-daemon.mjs');

/** Same floor as package.json "engines"; test/install.test.mjs keeps the two in step. */
export const MIN_NODE_VERSION = '22.13.0';

function parseNodeVersion(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? '').trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/**
 * Whether a Node runtime can run the daemon: at least MIN_NODE_VERSION and with the built-in WebSocket
 * client the CDP bridge connects through. The launchers pin the installing Node, so this is the runtime
 * the daemon will get.
 */
export function isSupportedNode(
  version = process.versions.node,
  hasWebSocket = typeof globalThis.WebSocket === 'function'
) {
  const have = parseNodeVersion(version);
  const need = parseNodeVersion(MIN_NODE_VERSION);
  if (!have || !hasWebSocket) return false;
  for (let i = 0; i < need.length; i++) {
    if (have[i] !== need[i]) return have[i] > need[i];
  }
  return true;
}

/** Empty for a supported runtime, otherwise the reason `install` refuses to continue. */
export function describeNodeRequirement(
  version = process.versions.node,
  hasWebSocket = typeof globalThis.WebSocket === 'function'
) {
  if (isSupportedNode(version, hasWebSocket)) return '';
  const cause = hasWebSocket ? '' : ' with the built-in WebSocket client enabled';
  return (
    `Node.js ${version} cannot run the Holiday Frost daemon: it requires Node.js >= ${MIN_NODE_VERSION}${cause}. ` +
    `The daemon would start but could never attach to Antigravity. Install a supported Node.js and run the installer with it (this one is ${process.execPath}).`
  );
}

/**
 * Path of this Node to write into launchers. process.execPath is a real path, for Homebrew a versioned
 * `<prefix>/Cellar/<formula>/<version>` folder that the next upgrade deletes; `<prefix>/opt/<formula>` is
 * Homebrew's stable link to it. Other aliases on PATH are not used: some, such as fnm's per-shell links, are
 * gone at the next login.
 */
export function resolvePinnedNodePath(execPath = process.execPath, realpath = fs.realpathSync) {
  const cellar = /^(.*)\/Cellar\/([^/]+)\/[^/]+(\/bin\/node)$/.exec(execPath);
  if (!cellar) return execPath;
  const stable = `${cellar[1]}/opt/${cellar[2]}${cellar[3]}`;
  try {
    return realpath(stable) === execPath ? stable : execPath;
  } catch {
    return execPath;
  }
}

function getWindowsStartupVbsPath() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(
    appData,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
    'AntigravityHolidayFrostDaemon.vbs'
  );
}

function getMacLaunchAgentPath() {
  return path.join(os.homedir(), 'Library', 'LaunchAgents', `${MAC_LABEL}.plist`);
}

function getLinuxUnitPath() {
  return path.join(os.homedir(), '.config', 'systemd', 'user', LINUX_UNIT);
}

function isPidAlive(pid) {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

/** PID recorded in the daemon's pid file, or null when the content is not a positive integer. */
export function parsePidFileContent(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!/^\d+$/.test(text)) return null;
  const pid = Number.parseInt(text, 10);
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
}

/** True when a process command line runs the daemon entry script (antigravity/cdp-daemon.mjs). */
export function isFrostDaemonCommandLine(commandLine) {
  return typeof commandLine === 'string' && /(^|[\\/"'\s])cdp-daemon\.mjs(["'\s]|$)/.test(commandLine);
}

/**
 * Decide what the PID in the daemon's pid file really is. The file outlives the daemon whenever it is
 * killed without its signal handlers running (always the case on Windows), and the PID is then reused.
 *   none     no usable PID in the file
 *   stale    that process is gone
 *   running  alive, and its command line is the daemon
 *   foreign  alive, but it is some other program: the PID was reused
 *   unknown  alive, but its command line could not be read and it may be a Node.js program
 * `queryCommandLine` answers with the command line, or with { name, commandLine } where the platform can
 * tell the program name even if the command line is withheld. `isAlive` and `queryCommandLine` are injected so the decision can be tested without touching a process.
 */
export function classifyDaemonPid(rawPidFileContent, { isAlive, queryCommandLine }) {
  const pid = parsePidFileContent(rawPidFileContent);
  if (pid === null) return { state: 'none', pid: null };
  if (!isAlive(pid)) return { state: 'stale', pid };
  let answer = null;
  try {
    answer = queryCommandLine(pid);
  } catch {}
  const { name = '', commandLine } = answer && typeof answer === 'object' ? answer : { commandLine: answer };
  if (typeof commandLine !== 'string' || !commandLine.trim()) {
    return { state: name && !/^node/i.test(name) ? 'foreign' : 'unknown', pid };
  }
  return { state: isFrostDaemonCommandLine(commandLine) ? 'running' : 'foreign', pid };
}

/** Which PID `install`/`uninstall` may signal, and what to tell the user when they must not. */
export function planDaemonStop(inspection) {
  if (inspection.state === 'running') return { signalPid: inspection.pid, warning: '' };
  if (inspection.state === 'foreign') {
    return {
      signalPid: null,
      warning: `PID ${inspection.pid} from the daemon pid file now belongs to another process; it was left alone and the stale pid file was discarded.`
    };
  }
  if (inspection.state === 'unknown') {
    return {
      signalPid: null,
      warning: `Could not verify that PID ${inspection.pid} from the daemon pid file is the Holiday Frost daemon (its command line is unavailable), so it was not stopped.`
    };
  }
  return { signalPid: null, warning: '' };
}

/** The "Daemon service" part of the status output. */
export function describeDaemonState(inspection) {
  if (inspection.state === 'running') return `running (PID ${inspection.pid})`;
  if (inspection.state === 'foreign') {
    return `stopped (stale pid file: PID ${inspection.pid} now belongs to another process)`;
  }
  if (inspection.state === 'unknown') {
    return `unverified (PID ${inspection.pid} is alive, but its command line could not be read)`;
  }
  return 'stopped';
}

function readPidFile() {
  try {
    return fs.readFileSync(PID_FILE_PATH, 'utf8');
  } catch {
    return '';
  }
}

/** Name and command line from the query below: two lines, the second one empty when Windows withholds it. */
export function parseWinProcessInfo(stdout) {
  const [name = '', ...rest] = String(stdout ?? '').split(/\r?\n/);
  return { name: name.trim(), commandLine: rest.join(' ').trim() };
}

/** The program name from `tasklist /FO CSV /NH`; it never tells the command line. */
export function parseTasklistInfo(stdout) {
  return { name: /^\s*"([^"]+)","\d+"/.exec(String(stdout ?? ''))?.[1] ?? '', commandLine: '' };
}

/** What the platform tells about a live process, in the form classifyDaemonPid() takes; null for nothing. */
function queryProcessCommandLine(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  const capture = { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] };
  try {
    if (process.platform === 'linux') {
      try {
        const raw = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
        if (raw) return raw.split('\0').filter(Boolean).join(' ');
      } catch {}
    }
    if (process.platform === 'win32') {
      // Starting PowerShell and CIM can take several seconds on a busy machine
      const cim = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $p = Get-CimInstance -ClassName Win32_Process -Filter 'ProcessId = ${pid}'; $p.Name; $p.CommandLine`
        ],
        { ...capture, timeout: 20000 }
      );
      const info = parseWinProcessInfo(cim.status === 0 ? cim.stdout : '');
      if (info.name) return info;
      // PowerShell is blocked or timed out
      const list = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { ...capture, timeout: 8000 });
      return list.status === 0 ? parseTasklistInfo(list.stdout) : null;
    }
    const res = spawnSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { ...capture, timeout: 5000 });
    if (res.status !== 0 || typeof res.stdout !== 'string') return null;
    return res.stdout.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Verified state of the daemon behind the pid file (one process lookup, slow on Windows). `trustedPid` is a
 * PID this very run has just watched appear after clearing the pid file, which needs no second lookup.
 */
function inspectDaemonPidFile({ trustedPid = null } = {}) {
  return classifyDaemonPid(readPidFile(), {
    isAlive: isPidAlive,
    queryCommandLine: (pid) => (pid === trustedPid ? DAEMON_SCRIPT : queryProcessCommandLine(pid))
  });
}

function readRunningDaemonPid() {
  const inspection = inspectDaemonPidFile();
  return inspection.state === 'running' ? inspection.pid : null;
}

/** Cheap liveness-only read for the post-launch poll, where the pid file was removed just before starting. */
function readLivePidFromFile() {
  const pid = parsePidFileContent(readPidFile());
  return pid !== null && isPidAlive(pid) ? pid : null;
}

function waitForDaemonPid(timeoutMs = 3500) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    const poll = () => {
      const pid = readLivePidFromFile();
      if (pid || Date.now() >= deadline) {
        resolve(pid);
        return;
      }
      setTimeout(poll, 120);
    };
    poll();
  });
}

function sleepSyncMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Stop the daemon behind the pid file and discard the file. When that process may still be the daemon
 * afterwards (it could not be identified, or it survived the signal), the file stays: it is the only trace
 * of a daemon that would otherwise run on, unseen, next to the next one. Returns { stopped, message }.
 */
export function stopTrackedDaemon({
  pidFile = PID_FILE_PATH,
  inspection = inspectDaemonPidFile(),
  kill = (pid) => process.kill(pid, 'SIGTERM'),
  isAlive = isPidAlive,
  sleepSync = sleepSyncMs
} = {}) {
  const plan = planDaemonStop(inspection);
  let stopped = inspection.state !== 'unknown';
  if (plan.signalPid) {
    try {
      kill(plan.signalPid);
    } catch {}
    for (let waited = 0; isAlive(plan.signalPid) && waited < 3000; waited += 100) sleepSync(100);
    stopped = !isAlive(plan.signalPid);
  }
  if (!stopped) {
    const reason = plan.warning || `The Holiday Frost daemon (PID ${inspection.pid}) could not be stopped.`;
    return {
      stopped,
      message: `${reason} End PID ${inspection.pid} yourself and run this command again; if it is some other program, delete ${pidFile} instead.`
    };
  }
  try {
    const recorded = parsePidFileContent(fs.readFileSync(pidFile, 'utf8'));
    if (recorded === null || recorded === inspection.pid) fs.unlinkSync(pidFile);
  } catch {}
  return { stopped, message: plan.warning };
}

/** End the service job and the tracked daemon; see stopTrackedDaemon() for the result. */
function stopDaemonProcesses() {
  if (process.platform === 'win32') {
    spawnSync('schtasks', ['/End', '/TN', WIN_TASK_NAME], { stdio: 'ignore', windowsHide: true, timeout: 4000 });
  } else if (process.platform === 'darwin') {
    const uid = typeof process.getuid === 'function' ? process.getuid() : 501;
    spawnSync('launchctl', ['bootout', `gui/${uid}/${MAC_LABEL}`], { stdio: 'ignore', timeout: 4000 });
  } else {
    spawnSync('systemctl', ['--user', 'stop', LINUX_UNIT], { stdio: 'ignore', timeout: 4000 });
  }

  // The pid file may be stale and its PID reused, so only a process verified to be the daemon is signalled.
  return stopTrackedDaemon();
}

export function buildWinVbsContent(nodeExePath = process.execPath, scriptPath = DAEMON_SCRIPT) {
  // Inside a VBScript string literal a double quote is written twice.
  const nodeExe = String(nodeExePath).replace(/"/g, '""');
  const script = String(scriptPath).replace(/"/g, '""');
  return `Set WshShell = CreateObject("WScript.Shell")\r\nWshShell.Run """${nodeExe}"" ""${script}"" --quiet", 0, False\r\n`;
}

/**
 * Launcher bytes that Windows Script Host decodes the same way on every machine: UTF-16LE with a BOM.
 * A BOM-less file is read in the system ANSI code page, which turns the UTF-8 bytes of a non-ASCII path
 * (user name, clone folder, Node directory) into a different path; `wscript //B` then fails without a
 * message and the daemon never starts. UTF-8 with a BOM is not an option: wscript rejects it outright.
 */
export function encodeWinVbs(content) {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(String(content), 'utf16le')]);
}

export function writeWinVbsLauncher(vbsPath, content) {
  fs.writeFileSync(vbsPath, encodeWinVbs(content));
}

/**
 * WshShell.Run expands %NAME% sequences and offers no way to escape them, so a launcher path that contains
 * one cannot be started reliably whatever the file encoding.
 */
export function winPathHasEnvExpansion(value) {
  return /%[^%\\/:]+%/.test(String(value));
}

/** Character data of a plist <string>: `&`, `<` and `>` must be written as entities or the plist is rejected. */
export function escapeXmlText(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildMacPlist(nodeExePath = resolvePinnedNodePath(), scriptPath = DAEMON_SCRIPT) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${MAC_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXmlText(nodeExePath)}</string>
    <string>${escapeXmlText(scriptPath)}</string>
    <string>--quiet</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
`;
}

/**
 * One double-quoted word of a systemd ExecStart= line. Inside the quotes systemd applies C-style escapes
 * (so `\` and `"` are escaped), expands `%x` specifiers (a literal percent sign is `%%`) and, in arguments,
 * substitutes `${NAME}` (a literal dollar sign is `$$`). The executable path itself is not subject to
 * environment substitution, so its dollar signs stay single.
 */
export function quoteSystemdExecWord(value, { isExecutable = false } = {}) {
  let word = String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%');
  if (!isExecutable) word = word.replace(/\$/g, () => '$$');
  return `"${word}"`;
}

export function buildLinuxUnit(nodeExePath = resolvePinnedNodePath(), scriptPath = DAEMON_SCRIPT) {
  return `[Unit]
Description=Antigravity Holiday Frost CDP Daemon
After=default.target

[Service]
ExecStart=${quoteSystemdExecWord(nodeExePath, { isExecutable: true })} ${quoteSystemdExecWord(scriptPath)} --quiet
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
`;
}

/** [node, script] that a launcher written by this installer starts, or null for any other content. */
function readLauncherPaths(platform, bytes) {
  if (platform === 'win32') {
    return /WshShell\.Run """([^"]+)"" ""([^"]+)""/.exec(decodeWinLauncher(bytes))?.slice(1, 3) ?? null;
  }
  const text = bytes.toString('utf8');
  if (platform === 'darwin') {
    const found = /<key>ProgramArguments<\/key>\s*<array>\s*<string>([^<]*)<\/string>\s*<string>([^<]*)<\/string>/.exec(text);
    const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    return found ? found.slice(1, 3).map(unescape) : null;
  }
  const found = /^ExecStart="((?:[^"\\]|\\.)*)" "((?:[^"\\]|\\.)*)"/m.exec(text);
  if (!found) return null;
  const [node, script] = found.slice(1, 3).map((word) => word.replace(/\\(.)/g, '$1').replace(/%%/g, '%'));
  return [node, script.replace(/\$\$/g, () => '$')];
}

/**
 * Why an autostart launcher cannot start the daemon although it is registered, or '' when nothing is wrong
 * with it. Launchers pin absolute paths, so replacing Node or moving the checkout breaks them, and neither
 * wscript nor launchd reports that anywhere.
 */
export function describeLauncherProblem(platform, bytes, exists = fs.existsSync) {
  const paths = readLauncherPaths(platform, bytes);
  if (!paths) return '';
  const gone = paths.filter((file) => !exists(file));
  if (gone.length > 0) return `the launcher points to a missing file (${gone.join(', ')}); run install again`;
  if (platform === 'win32' && bytes[0] !== 0xff && bytes.some((byte) => byte > 0x7f)) {
    return 'the launcher was written by an older version and Windows misreads its non-ASCII path; run install again';
  }
  return '';
}

// The wait ends as soon as the daemon's pid file shows a live PID, so the full time is only spent on a failure.
const DAEMON_START_TIMEOUT_MS = 10000;

/**
 * What `install` reports after registering autostart and launching the daemon. The daemon writes its pid
 * file first thing, so a live PID is the one piece of evidence that it started; the service managers' exit
 * codes are not (launchctl can fail while the previous instance is still being torn down, and the Windows
 * launcher exits 0 even when it started nothing).
 */
export function describeDaemonStart({ platform, pid, target, waitedMs = DAEMON_START_TIMEOUT_MS }) {
  if (pid) {
    if (platform === 'win32') return { ok: true, message: `Started silent background CDP daemon (PID ${pid}).` };
    if (platform === 'darwin') return { ok: true, message: `Registered & started macOS LaunchAgent: ${target}` };
    return { ok: true, message: `Registered & started Linux user service: ${target}` };
  }
  const launcher =
    platform === 'win32' ? 'Windows launcher' : platform === 'darwin' ? 'macOS LaunchAgent' : 'Linux user service';
  return {
    ok: false,
    message:
      `The background daemon did not start: no live PID appeared within ${Math.round(waitedMs / 1000)} s. ` +
      `The ${launcher} was left in place (${target}). ` +
      'Run the status command to re-check, or run antigravity/cdp-daemon.mjs in a terminal to see its error.'
  };
}

function reportDaemonStart(outcome) {
  if (outcome.ok) {
    console.log(`[holiday-frost] ${outcome.message}`);
    return;
  }
  console.error(`[holiday-frost] ${outcome.message}`);
  process.exitCode = 1;
}

function launchWinDaemonDetached(vbsPath) {
  // Prefer WMI Win32_Process.Create so the daemon breaks away cleanly from parent Job Objects
  const escaped = vbsPath.replace(/'/g, "''");
  const psCmd = `Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'wscript.exe //B //NoLogo "${escaped}"' } | Out-Null`;
  const wmiRes = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 6000
  });
  if (wmiRes.status !== 0) {
    spawn('wscript.exe', ['//B', '//NoLogo', vbsPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    }).unref();
  }
}

async function installAndStartDaemonService() {
  const stop = stopDaemonProcesses();
  if (!stop.stopped) {
    throw new Error(`Not installed, because two daemons would run side by side. ${stop.message}`);
  }
  if (stop.message) console.warn(`[holiday-frost] ${stop.message}`);
  fs.mkdirSync(RUNTIME_DATA_DIR, { recursive: true });

  if (process.platform === 'win32') {
    const vbsContent = buildWinVbsContent();
    writeWinVbsLauncher(WIN_VBS_PATH, vbsContent);
    for (const pinned of [process.execPath, DAEMON_SCRIPT]) {
      if (winPathHasEnvExpansion(pinned)) {
        console.warn(
          `[holiday-frost] Warning: "${pinned}" contains a %NAME% sequence that Windows Script Host expands; ` +
            'the daemon may not start from this location. Move it to a path without percent signs and re-run install.'
        );
      }
    }

    // Clean up any legacy Startup folder shortcut to prevent duplicate launches
    const startupVbs = getWindowsStartupVbsPath();
    if (fs.existsSync(startupVbs)) {
      try {
        fs.unlinkSync(startupVbs);
      } catch {}
    }

    const launchCmd = `wscript.exe //B //NoLogo "${WIN_VBS_PATH}"`;
    const regRes = spawnSync(
      'reg',
      ['add', WIN_RUN_REG_KEY, '/v', WIN_TASK_NAME, '/t', 'REG_SZ', '/d', launchCmd, '/f'],
      { stdio: 'ignore', windowsHide: true, timeout: 5000 }
    );
    if (regRes.status === 0) {
      console.log(`[holiday-frost] Registered Windows auto-start (HKCU Run): ${WIN_TASK_NAME}`);
    } else {
      fs.mkdirSync(path.dirname(startupVbs), { recursive: true });
      writeWinVbsLauncher(startupVbs, vbsContent);
      console.log(`[holiday-frost] Registered Windows Startup launcher: ${startupVbs}`);
    }

    launchWinDaemonDetached(WIN_VBS_PATH);
    const pid = await waitForDaemonPid(DAEMON_START_TIMEOUT_MS);
    reportDaemonStart(
      describeDaemonStart({ platform: 'win32', pid, target: WIN_VBS_PATH, waitedMs: DAEMON_START_TIMEOUT_MS })
    );
    return pid;
  }

  if (process.platform === 'darwin') {
    const plistPath = getMacLaunchAgentPath();
    fs.mkdirSync(path.dirname(plistPath), { recursive: true });
    fs.writeFileSync(plistPath, buildMacPlist(), 'utf8');
    const uid = typeof process.getuid === 'function' ? process.getuid() : 501;
    spawnSync('launchctl', ['bootstrap', `gui/${uid}`, plistPath], { stdio: 'ignore', timeout: 6000 });
    const pid = await waitForDaemonPid(DAEMON_START_TIMEOUT_MS);
    reportDaemonStart(
      describeDaemonStart({ platform: 'darwin', pid, target: plistPath, waitedMs: DAEMON_START_TIMEOUT_MS })
    );
    return pid;
  }

  // Linux systemd --user service
  const unitPath = getLinuxUnitPath();
  fs.mkdirSync(path.dirname(unitPath), { recursive: true });
  fs.writeFileSync(unitPath, buildLinuxUnit(), 'utf8');
  spawnSync('systemctl', ['--user', 'daemon-reload'], { stdio: 'ignore', timeout: 5000 });
  const en = spawnSync('systemctl', ['--user', 'enable', '--now', LINUX_UNIT], { stdio: 'ignore', timeout: 5000 });
  if (en.status !== 0) {
    spawn(process.execPath, [DAEMON_SCRIPT, '--quiet'], { detached: true, stdio: 'ignore' }).unref();
  }
  const pid = await waitForDaemonPid(DAEMON_START_TIMEOUT_MS);
  reportDaemonStart(
    describeDaemonStart({ platform: 'linux', pid, target: unitPath, waitedMs: DAEMON_START_TIMEOUT_MS })
  );
  return pid;
}

function uninstallDaemonService() {
  const stop = stopDaemonProcesses();
  if (stop.message) console.warn(`[holiday-frost] ${stop.message}`);
  if (!stop.stopped) {
    process.exitCode = 1; // autostart is removed all the same, so at the latest the next login ends it
  }
  if (process.platform === 'win32') {
    spawnSync('reg', ['delete', WIN_RUN_REG_KEY, '/v', WIN_TASK_NAME, '/f'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5000
    });
    spawnSync('schtasks', ['/Delete', '/TN', WIN_TASK_NAME, '/F'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5000
    });
    for (const p of [WIN_VBS_PATH, getWindowsStartupVbsPath()]) {
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {}
      }
    }
    console.log(`[holiday-frost] Removed Windows daemon service (${WIN_TASK_NAME}).`);
  } else if (process.platform === 'darwin') {
    const plistPath = getMacLaunchAgentPath();
    if (fs.existsSync(plistPath)) fs.unlinkSync(plistPath);
    console.log(`[holiday-frost] Removed macOS LaunchAgent (${MAC_LABEL}).`);
  } else {
    spawnSync('systemctl', ['--user', 'disable', '--now', LINUX_UNIT], { stdio: 'ignore', timeout: 5000 });
    const unitPath = getLinuxUnitPath();
    if (fs.existsSync(unitPath)) fs.unlinkSync(unitPath);
    console.log(`[holiday-frost] Removed Linux user service (${LINUX_UNIT}).`);
  }
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (!entry.name.endsWith('.template')) {
      fs.copyFileSync(s, d);
    }
  }
}

/**
 * Everything the installed Sidecar Studio needs at runtime: `from` is relative to the repo root, `to` is
 * relative to the plugin directory (a directory entry is copied recursively, minus *.template files).
 * It is data so that test/install.test.mjs can install into a temp directory and walk the import graph of
 * the copy: when a copied module gains a relative import, that test fails until the file is listed here.
 */
export const SIDECAR_COPY_MANIFEST = Object.freeze(
  [
    { from: 'sidecar/plugin.json', to: 'plugin.json' },
    { from: 'sidecar/assets', to: 'assets' },
    { from: 'sidecar/studio-server.mjs', to: 'sidecar/studio-server.mjs' },
    { from: 'src/config.mjs', to: 'src/config.mjs' },
    { from: 'src/config-store.mjs', to: 'src/config-store.mjs' },
    { from: 'src/engine-core.js', to: 'src/engine-core.js' },
    { from: 'antigravity/cdp-discovery.mjs', to: 'antigravity/cdp-discovery.mjs' },
    { from: 'antigravity/cdp-bridge.mjs', to: 'antigravity/cdp-bridge.mjs' },
    { from: 'antigravity/updater.mjs', to: 'antigravity/updater.mjs' },
    { from: 'antigravity/runtime-bootstrap.js', to: 'antigravity/runtime-bootstrap.js' }
  ].map((entry) => Object.freeze(entry))
);

export const SIDECAR_JSON_TEMPLATE = 'sidecar/sidecars/studio/sidecar.json.template';
export const SIDECAR_JSON_OUTPUT = 'sidecars/studio/sidecar.json';
export const SIDECAR_SERVER_ENTRY = 'sidecar/studio-server.mjs';
const SIDECAR_CDP_FLAG = '--with-cdp';

/**
 * Template fields that are passed on to sidecar.json, all part of Antigravity's own sidecar schema. The
 * schema also has `agent_permissions` and `arguments`, but a plugin whose sidecar declares either starts
 * disabled until the user reviews it, and the Studio needs neither (it spawns no agents and takes no input).
 */
const SIDECAR_JSON_FIELDS = new Set([
  'display_name',
  'description',
  'command',
  'args',
  'env',
  'restart_policy',
  'has_web_ui',
  'ui_config'
]);

export function buildSidecarJson(template, { command, args }) {
  const kept = Object.entries(template).filter(([field]) => SIDECAR_JSON_FIELDS.has(field));
  return { ...Object.fromEntries(kept), command, args };
}

/**
 * Whether the installed Studio must run its own CDP bridge. The background daemon normally injects the
 * overlay and syncs the config; `--sidecar-only` installs none, so unless one is already there the Studio
 * is the only process that can reach the app. With a daemon present the flag stays off: two injectors on
 * the same windows would both push bundles and config.
 */
export function shouldSidecarManageCdp({ sidecarOnly = false, daemonPresent = false } = {}) {
  return Boolean(sidecarOnly) && !daemonPresent;
}

/**
 * Copy the Sidecar Studio into `pluginDir` and write its sidecar.json. The destination is decided by the
 * caller alone (no default), so tests can target a temp directory and never the real plugins folder.
 */
export function installSidecarTo(
  pluginDir,
  { repoRoot = REPO_ROOT, nodeExe = resolvePinnedNodePath(), withCdp = false } = {}
) {
  if (typeof pluginDir !== 'string' || !pluginDir.trim()) {
    throw new TypeError('installSidecarTo: a destination plugin directory is required');
  }
  const dstPlugin = path.resolve(pluginDir);
  // Never copy the Sidecar over a checkout (files would land on themselves) or over someone else's plugin.
  const existing = inspectSidecarPluginDir(dstPlugin, { repoRoot });
  if (['contains-this-checkout', 'git-checkout', 'other-plugin', 'not-a-directory'].includes(existing.reason)) {
    throw new Error(
      `Refusing to install the Sidecar Studio into ${dstPlugin}: ${describeUnownedPluginDir(existing)}.`
    );
  }
  fs.mkdirSync(dstPlugin, { recursive: true });

  for (const { from, to } of SIDECAR_COPY_MANIFEST) {
    const src = path.join(repoRoot, from);
    const dst = path.join(dstPlugin, to);
    if (fs.statSync(src).isDirectory()) {
      copyDirRecursive(src, dst);
    } else {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
  }

  const sidecarJsonPath = path.join(dstPlugin, SIDECAR_JSON_OUTPUT);
  fs.mkdirSync(path.dirname(sidecarJsonPath), { recursive: true });

  const template = JSON.parse(fs.readFileSync(path.join(repoRoot, SIDECAR_JSON_TEMPLATE), 'utf8'));
  const sidecarJson = buildSidecarJson(template, {
    command: nodeExe,
    args: [path.join(dstPlugin, SIDECAR_SERVER_ENTRY), ...(withCdp ? [SIDECAR_CDP_FLAG] : [])]
  });
  fs.writeFileSync(sidecarJsonPath, JSON.stringify(sidecarJson, null, 2) + '\n', 'utf8');

  return { pluginDir: dstPlugin, sidecarJsonPath, sidecarJson };
}

function installOptionalSidecar({ withCdp = false } = {}) {
  const { pluginDir } = installSidecarTo(SIDECAR_PLUGIN_DIR, { withCdp });
  console.log(`[holiday-frost] Installed optional Sidecar Studio panel -> ${pluginDir}`);
  if (withCdp) {
    console.log(
      `[holiday-frost] No background daemon found: the Studio sidecar runs its own CDP bridge (${SIDECAR_CDP_FLAG}).`
    );
  }
}

const PLUGIN_NAME = 'antigravity-holiday-frost';

/** Top-level names this installer has ever created inside the plugin directory. */
const SIDECAR_TOP_LEVEL_NAMES = new Set([
  ...SIDECAR_COPY_MANIFEST.map((entry) => entry.to.split('/')[0]),
  SIDECAR_JSON_OUTPUT.split('/')[0]
]);

/** Files that Finder and Explorer add to a folder on their own; they say nothing about who made it. */
const OS_METADATA_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

function isSameOrInside(parentDir, candidate) {
  const rel = path.relative(parentDir, candidate);
  if (rel === '') return true;
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

/**
 * Whether `pluginDir` is a Sidecar copy made by this installer, i.e. something it may delete. The plugin
 * directory is only identified by its name, which is also the default `git clone` folder name, so a checkout
 * (or anything else) can be sitting there. Returns { owned, reason[, detail] }:
 *   missing                 nothing there
 *   not-a-directory         a file or a dangling link
 *   contains-this-checkout  it is, or contains, the repo this installer runs from
 *   git-checkout            it has a .git entry
 *   other-plugin            its plugin.json names a different plugin
 *   unreadable-plugin-json  its plugin.json cannot be parsed
 *   unknown-content         it holds top-level entries the installer never creates
 *   link                    a symlink/junction (the installer only creates real directories)
 *   installer-copy          owned: only installer-made entries (possibly none, or leftovers of a removal)
 */
export function inspectSidecarPluginDir(pluginDir, { repoRoot = REPO_ROOT } = {}) {
  if (typeof pluginDir !== 'string' || !pluginDir.trim()) {
    throw new TypeError('inspectSidecarPluginDir: a plugin directory is required');
  }
  const dir = path.resolve(pluginDir);
  let linkStat;
  try {
    linkStat = fs.lstatSync(dir);
  } catch {
    return { owned: false, reason: 'missing' };
  }
  const realDir = realpathOrNull(dir);
  let isDirectory = false;
  try {
    isDirectory = Boolean(realDir) && fs.statSync(realDir).isDirectory();
  } catch {}
  if (!isDirectory) return { owned: false, reason: 'not-a-directory' };

  if (isSameOrInside(realDir, realpathOrNull(repoRoot) || path.resolve(repoRoot))) {
    return { owned: false, reason: 'contains-this-checkout' };
  }
  const entries = fs.readdirSync(realDir);
  if (entries.includes('.git')) return { owned: false, reason: 'git-checkout' };
  if (entries.includes('plugin.json')) {
    let name;
    try {
      name = JSON.parse(fs.readFileSync(path.join(realDir, 'plugin.json'), 'utf8').replace(/^\uFEFF/, '')).name;
    } catch {
      return { owned: false, reason: 'unreadable-plugin-json' };
    }
    if (name !== PLUGIN_NAME) return { owned: false, reason: 'other-plugin', detail: String(name) };
  }
  const foreign = entries.filter((name) => !SIDECAR_TOP_LEVEL_NAMES.has(name) && !OS_METADATA_NAMES.has(name));
  if (foreign.length > 0) {
    return { owned: false, reason: 'unknown-content', detail: foreign.slice(0, 5).join(', ') };
  }
  if (linkStat.isSymbolicLink()) return { owned: false, reason: 'link' };
  return { owned: true, reason: 'installer-copy' };
}

function describeUnownedPluginDir(verdict) {
  switch (verdict.reason) {
    case 'contains-this-checkout':
      return 'it is, or contains, the checkout this installer is running from';
    case 'git-checkout':
      return 'it is a git checkout, not a Sidecar copy made by this installer';
    case 'other-plugin':
      return `its plugin.json belongs to another plugin (${verdict.detail})`;
    case 'unreadable-plugin-json':
      return 'its plugin.json cannot be read';
    case 'unknown-content':
      return `it contains entries this installer did not create (${verdict.detail})`;
    case 'link':
      return 'it is a symlink or junction, which this installer never creates';
    default:
      return 'it is not a directory';
  }
}

/**
 * Delete `target` and everything below it, going on past entries that cannot be deleted (fs.rmSync stops at
 * the first one and so leaves the unlocked rest behind). Links are deleted, never followed. Returns the
 * error codes of what is left; empty means the target is gone.
 */
function removeTree(target, fsImpl) {
  const codes = [];
  try {
    if (fsImpl.lstatSync(target).isDirectory()) {
      for (const name of fsImpl.readdirSync(target)) codes.push(...removeTree(path.join(target, name), fsImpl));
      // With something left inside, rmdir could only add a misleading ENOTEMPTY.
      if (codes.length === 0) fsImpl.rmdirSync(target);
    } else {
      fsImpl.unlinkSync(target);
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') codes.push(err?.code || 'unknown error');
  }
  return codes;
}

// About 6 s in total: the app needs a moment to notice that sidecar.json is gone and to stop the process.
const REMOVE_RETRY_DELAYS_MS = [200, 400, 800, 1600, 3200];

/**
 * Remove a Sidecar copy made by this installer, and nothing else. The directory is decided by the caller
 * alone (no default). Resolves to { removed, reason, message }; nothing is printed here.
 *
 * On Windows a running app can hold the files and, before 2.42, its file watcher locks the folders too.
 * Such a lock may last until the app quits, so after the retries whatever is not locked is gone.
 */
export async function removeSidecarPluginAt(
  pluginDir,
  { repoRoot = REPO_ROOT, retryDelaysMs = REMOVE_RETRY_DELAYS_MS, fsImpl = fs } = {}
) {
  const verdict = inspectSidecarPluginDir(pluginDir, { repoRoot });
  const dir = path.resolve(pluginDir);
  if (verdict.reason === 'missing') return { removed: false, reason: 'missing', message: '' };
  if (!verdict.owned) {
    return {
      removed: false,
      reason: verdict.reason,
      message: `Left ${dir} untouched: ${describeUnownedPluginDir(verdict)}.`
    };
  }

  const sidecarJson = path.join(dir, SIDECAR_JSON_OUTPUT);
  let codes = [];
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, retryDelaysMs[attempt - 1]));
    // Remove sidecar.json first so Antigravity unloads the sidecar process cleanly before folder removal
    removeTree(sidecarJson, fsImpl);
    codes = removeTree(dir, fsImpl);
    if (codes.length === 0) {
      return { removed: true, reason: verdict.reason, message: `Removed optional Sidecar plugin: ${dir}` };
    }
  }
  const unloaded = fsImpl.existsSync(sidecarJson) ? '' : ' The panel no longer loads, only leftovers remain.';
  return {
    removed: false,
    reason: 'in-use',
    message:
      `Could not fully delete ${dir}: still in use (${[...new Set(codes)].join(', ')}).${unloaded} ` +
      'Quit Antigravity and run the same command again to delete the rest.'
  };
}

async function removeSidecarPlugin() {
  const result = await removeSidecarPluginAt(SIDECAR_PLUGIN_DIR);
  if (!result.message) return;
  if (result.removed) {
    console.log(`[holiday-frost] ${result.message}`);
  } else {
    console.warn(`[holiday-frost] ${result.message}`);
  }
}

function isWinAutostartRegistered() {
  if (process.platform !== 'win32') return '';
  const qReg = spawnSync('reg', ['query', WIN_RUN_REG_KEY, '/v', WIN_TASK_NAME], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 4000
  });
  if (qReg.status === 0) return `HKCU Run (${WIN_TASK_NAME})`;
  const qTask = spawnSync('schtasks', ['/Query', '/TN', WIN_TASK_NAME], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 4000
  });
  if (qTask.status === 0) return `Task Scheduler (${WIN_TASK_NAME})`;
  if (fs.existsSync(getWindowsStartupVbsPath())) return 'Windows Startup (.vbs)';
  return 'not registered';
}

function describeAutostart() {
  if (process.platform === 'win32') return isWinAutostartRegistered();
  if (process.platform === 'darwin') {
    return fs.existsSync(getMacLaunchAgentPath()) ? `LaunchAgent (${MAC_LABEL})` : 'not registered';
  }
  return fs.existsSync(getLinuxUnitPath()) ? `systemd user (${LINUX_UNIT})` : 'not registered';
}

function findAutostartProblem() {
  const launcher =
    process.platform === 'win32'
      ? [WIN_VBS_PATH, getWindowsStartupVbsPath()].find((file) => fs.existsSync(file))
      : process.platform === 'darwin'
        ? getMacLaunchAgentPath()
        : getLinuxUnitPath();
  if (!launcher) return 'the launcher file is missing; run install again';
  try {
    return describeLauncherProblem(process.platform, fs.readFileSync(launcher));
  } catch {
    return '';
  }
}

function isDaemonPresent() {
  return describeAutostart() !== 'not registered' || Boolean(readRunningDaemonPid());
}

/** The "CDP endpoint" part of the status output: first line is the value, further lines are a hint. */
export function describeCdpEndpoint(probe) {
  if (probe && probe.port) {
    return [`127.0.0.1:${probe.port} (${probe.source}, ${probe.targets.length} page target(s))`];
  }
  // The installer never opens the port itself: Antigravity only listens when it is launched with the switch.
  return [
    'not detected',
    'Antigravity opens its DevTools port only when it is started with',
    '--remote-debugging-port=0 (0 picks a random free port). Quit Antigravity, start it',
    'with that switch, and the background daemon attaches on its next retry (seconds).',
    'Note: while that port is open, any program on this machine can control the app.',
    'The well-known ports 9222 / 9223 are only tried with --allow-default-port.'
  ];
}

function formatLocalTime(iso) {
  const date = typeof iso === 'string' ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const two = (n) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

/** Status text can quote a page URL or an error from the app: one line, no control characters, bounded. */
function toPlainLine(value, max = 200) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const line = String(value).replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/**
 * The "Daemon activity" part of the status output, from the daemon's own status file. The file only
 * changes on state transitions and a killed daemon leaves its last state behind, so it counts as current
 * only when the process in the pid file is alive and is the one that wrote it.
 */
export function describeDaemonActivity(status, inspection) {
  if (!status) return [];
  const current = ['running', 'unknown'].includes(inspection.state) && inspection.pid === status.pid;
  const updated = formatLocalTime(status.updatedAt);
  if (!current) {
    const when = updated ? ` at ${updated}` : '';
    if (status.state === 'stopped') return [`stopped normally${when}`];
    const state = toPlainLine(status.state, 20) || 'unknown';
    return [`stale: PID ${toPlainLine(status.pid, 20) || '?'} is gone; it last reported "${state}"${when}`];
  }

  const lines = [];
  const app = toPlainLine(status.appVersion, 40);
  const port = toPlainLine(status.port, 10);
  if (status.state === 'attached') {
    const count = Number.isInteger(status.attachedTargets) ? status.attachedTargets : 0;
    const source = toPlainLine(status.portSource, 60);
    lines.push(
      [
        `attached to ${count} window${count === 1 ? '' : 's'}`,
        app && `Antigravity ${app}`,
        port && `port ${port}${source ? ` (${source})` : ''}`
      ]
        .filter(Boolean)
        .join(' · ')
    );
  } else {
    lines.push(`waiting for Antigravity${updated ? ` since ${updated}` : ''}`);
  }

  const version = toPlainLine(status.daemonVersion, 40);
  const commit = toPlainLine(status.daemonCommit, 40);
  const started = formatLocalTime(status.daemonStartedAt);
  const daemon = [version && `running version ${version}${commit ? ` (${commit})` : ''}`, started && `started ${started}`];
  const injected = formatLocalTime(status.lastInjectedAt);
  const reloaded = formatLocalTime(status.hotReloadedAt);
  const events = [injected && `last injection ${injected}`, reloaded && `last hot reload ${reloaded}`];
  for (const parts of [daemon, events]) {
    const line = parts.filter(Boolean).join(', ');
    if (line) lines.push(line);
  }

  const message = toPlainLine(status.lastError?.message);
  if (message) {
    const failedAt = formatLocalTime(status.lastError.at);
    const recovered = Date.parse(status.lastInjectedAt) > Date.parse(status.lastError.at);
    lines.push(`${recovered ? 'Recovered from an error' : 'Last error'}${failedAt ? ` (${failedAt})` : ''}: ${message}`);
  }
  return lines;
}

/** One status entry: "Label           : first line", continuation lines aligned under the value. */
export function formatStatusEntry(label, lines) {
  const [first = '', ...rest] = Array.isArray(lines) ? lines : [lines];
  return [`${String(label).padEnd(16)}: ${first}`, ...rest.map((line) => `${' '.repeat(18)}${line}`)].join('\n');
}

async function printStatus({ trustedDaemonPid = null } = {}) {
  const cfgPath = resolveConfigPath();
  const cfg = readConfig(cfgPath);
  const daemon = inspectDaemonPidFile({ trustedPid: trustedDaemonPid });
  const probe = await probeActiveTargets();
  const sidecarInstalled = fs.existsSync(path.join(SIDECAR_PLUGIN_DIR, 'sidecars', 'studio', 'sidecar.json'));
  const serviceInfo = describeAutostart();
  const autostartProblem = serviceInfo === 'not registered' ? '' : findAutostartProblem();

  console.log('=== Antigravity Holiday Frost Status ===');
  console.log(`Config file     : ${cfgPath} (${fs.existsSync(cfgPath) ? 'exists' : 'using defaults'})`);
  console.log(`Enabled / Theme : ${cfg.enabled ? 'ON' : 'OFF'} / ${cfg.theme} (native=${cfg.nativeBehavior})`);
  const daemonLines = [`${describeDaemonState(daemon)} · autostart: ${serviceInfo}`];
  if (autostartProblem) daemonLines.push(`Warning: ${autostartProblem}.`);
  console.log(formatStatusEntry('Daemon service', daemonLines));
  const activity = describeDaemonActivity(readDaemonStatus(getDaemonStatusPath(cfgPath)), daemon);
  if (activity.length) console.log(formatStatusEntry('Daemon activity', activity));
  console.log(formatStatusEntry('CDP endpoint', describeCdpEndpoint(probe)));
  console.log(`Left-bar Studio : ${sidecarInstalled ? 'installed (optional)' : 'none (Settings-only mode)'}`);
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'status';
  const withSidecar = args.includes('--with-sidecar') || args.includes('--sidecar');
  const sidecarOnly = args.includes('--sidecar-only');

  if (cmd === 'status') {
    await printStatus();
    return;
  }

  if (cmd === 'install') {
    // The launchers pin this very Node, so an unsupported one would yield a daemon that never injects.
    const nodeProblem = describeNodeRequirement();
    if (nodeProblem) {
      console.error(`[holiday-frost] ${nodeProblem}`);
      process.exit(1);
    }
    const cfgPath = resolveConfigPath();
    if (!fs.existsSync(cfgPath)) {
      writeConfig({}, cfgPath);
    }
    let startedDaemonPid = null;
    if (!sidecarOnly) {
      startedDaemonPid = await installAndStartDaemonService();
    }
    if (withSidecar || sidecarOnly) {
      // --sidecar-only skips the daemon above, so the Studio keeps its own bridge unless a daemon already exists.
      const withCdp = shouldSidecarManageCdp({ sidecarOnly, daemonPresent: sidecarOnly ? isDaemonPresent() : true });
      installOptionalSidecar({ withCdp });
    } else {
      // Keep default install clean with zero left-sidebar clutter (Codex Theme style)
      await removeSidecarPlugin();
    }
    await printStatus({ trustedDaemonPid: startedDaemonPid });
    return;
  }

  if (cmd === 'uninstall') {
    uninstallDaemonService();
    await removeSidecarPlugin();
    spawnSync(process.execPath, [DAEMON_SCRIPT, '--uninstall-live'], { stdio: 'inherit' });
    // The daemon's last report describes nothing once the daemon is gone. The settings file stays.
    try {
      fs.rmSync(getDaemonStatusPath(resolveConfigPath()), { force: true });
    } catch {
      // Held open by another program: harmless, status marks it as stale
    }
    return;
  }

  console.log('Usage: node antigravity/install.mjs <status|install|uninstall> [--with-sidecar]');
  process.exit(1);
}

function realpathOrNull(target) {
  // The native variant returns the on-disk case and resolves junctions; the JS one is the fallback for
  // volumes where the native call is unsupported (some RAM disks).
  for (const realpath of [fs.realpathSync.native, fs.realpathSync]) {
    try {
      return realpath(target);
    } catch {}
  }
  return null;
}

/**
 * True only when this file is the script Node was started with. Both sides go through realpath, so a
 * checkout reached through a symlink or junction (or typed in another case on Windows) still counts,
 * while a missing or unresolvable argv[1] (import from a test, `node -e`, REPL) never does.
 */
export function isEntrypoint(argv1 = process.argv[1], selfPath = __filename) {
  if (typeof argv1 !== 'string' || !argv1) return false;
  const invoked = realpathOrNull(argv1);
  const self = realpathOrNull(selfPath);
  if (!invoked || !self) return false;
  return process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self;
}

if (isEntrypoint()) {
  main().catch((err) => {
    console.error(`[holiday-frost] Error: ${err.message}`);
    process.exit(1);
  });
}
