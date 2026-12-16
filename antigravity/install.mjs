#!/usr/bin/env node
/**
 * Antigravity Holiday Frost — Cross-Platform Installer & Manager (antigravity/install.mjs)
 *
 * Commands:
 *   node antigravity/install.mjs status
 *   node antigravity/install.mjs install [--cdp] [--sidecar] [--all] [--autostart]
 *   node antigravity/install.mjs uninstall [--cdp] [--sidecar] [--all]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveConfigPath, readConfig, writeConfig } from '../src/config-store.mjs';
import { probeActiveTargets } from './cdp-discovery.mjs';
import { PID_FILE_PATH } from './cdp-daemon.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const SIDECAR_PLUGIN_DIR = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'antigravity-holiday-frost');
const DAEMON_SCRIPT = path.join(REPO_ROOT, 'antigravity', 'cdp-daemon.mjs');

function getWindowsStartupLauncherPath() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(
    appData,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
    'AntigravityHolidayFrost.vbs'
  );
}

function getMacLaunchAgentPath() {
  return path.join(os.homedir(), 'Library', 'LaunchAgents', 'io.github.superboy234.antigravity-holiday-frost.plist');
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

function readRunningDaemonPid() {
  try {
    if (!fs.existsSync(PID_FILE_PATH)) return null;
    const pid = Number.parseInt(fs.readFileSync(PID_FILE_PATH, 'utf8').trim(), 10);
    return isPidAlive(pid) ? pid : null;
  } catch {
    return null;
  }
}

function stopDaemon() {
  const pid = readRunningDaemonPid();
  if (pid) {
    try {
      process.kill(pid, 'SIGTERM');
      console.log(`[holiday-frost] Stopped CDP daemon (PID ${pid}).`);
    } catch {}
  }
  try {
    if (fs.existsSync(PID_FILE_PATH)) fs.unlinkSync(PID_FILE_PATH);
  } catch {}
}

function waitForDaemonPid(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    const poll = () => {
      const pid = readRunningDaemonPid();
      if (pid || Date.now() >= deadline) {
        resolve(pid);
        return;
      }
      setTimeout(poll, 100);
    };
    poll();
  });
}

function startDaemonDetached() {
  const existing = readRunningDaemonPid();
  if (existing) {
    console.log(`[holiday-frost] CDP daemon is already running (PID ${existing}).`);
    return existing;
  }
  const child = spawn(process.execPath, [DAEMON_SCRIPT, '--quiet'], {
    cwd: REPO_ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  });
  child.unref();
  console.log(`[holiday-frost] Started background CDP daemon (PID ${child.pid}).`);
  return child.pid;
}

function installAutostart() {
  if (process.platform === 'win32') {
    const vbsPath = getWindowsStartupLauncherPath();
    fs.mkdirSync(path.dirname(vbsPath), { recursive: true });
    const nodeExe = process.execPath.replace(/"/g, '""');
    const script = DAEMON_SCRIPT.replace(/"/g, '""');
    const vbs = [
      'Set WshShell = CreateObject("WScript.Shell")',
      `WshShell.Run """${nodeExe}"" ""${script}"" --quiet", 0, False`
    ].join('\r\n');
    fs.writeFileSync(vbsPath, vbs + '\r\n', 'utf8');
    console.log(`[holiday-frost] Registered Windows startup launcher: ${vbsPath}`);
  } else if (process.platform === 'darwin') {
    const plistPath = getMacLaunchAgentPath();
    fs.mkdirSync(path.dirname(plistPath), { recursive: true });
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>io.github.superboy234.antigravity-holiday-frost</string>
  <key>ProgramArguments</key>
  <array>
    <string>${process.execPath}</string>
    <string>${DAEMON_SCRIPT}</string>
    <string>--quiet</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
`;
    fs.writeFileSync(plistPath, plist, 'utf8');
    console.log(`[holiday-frost] Registered macOS LaunchAgent: ${plistPath}`);
  } else {
    console.log('[holiday-frost] Tip: add a systemd --user service running `node antigravity/cdp-daemon.mjs --quiet`.');
  }
}

function removeAutostart() {
  if (process.platform === 'win32') {
    const vbsPath = getWindowsStartupLauncherPath();
    if (fs.existsSync(vbsPath)) {
      fs.unlinkSync(vbsPath);
      console.log(`[holiday-frost] Removed Windows startup launcher: ${vbsPath}`);
    }
  } else if (process.platform === 'darwin') {
    const plistPath = getMacLaunchAgentPath();
    if (fs.existsSync(plistPath)) {
      fs.unlinkSync(plistPath);
      console.log(`[holiday-frost] Removed macOS LaunchAgent: ${plistPath}`);
    }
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

function installSidecarPlugin() {
  const srcSidecar = path.join(REPO_ROOT, 'sidecar');
  const dstPlugin = SIDECAR_PLUGIN_DIR;

  fs.mkdirSync(dstPlugin, { recursive: true });
  fs.copyFileSync(path.join(srcSidecar, 'plugin.json'), path.join(dstPlugin, 'plugin.json'));
  copyDirRecursive(path.join(srcSidecar, 'assets'), path.join(dstPlugin, 'assets'));

  // Place server inside sidecar/ so relative imports (../src, ../antigravity) match repo layout
  const dstServerDir = path.join(dstPlugin, 'sidecar');
  fs.mkdirSync(dstServerDir, { recursive: true });
  fs.copyFileSync(path.join(srcSidecar, 'studio-server.mjs'), path.join(dstServerDir, 'studio-server.mjs'));

  const dstSrc = path.join(dstPlugin, 'src');
  fs.mkdirSync(dstSrc, { recursive: true });
  for (const file of ['config.mjs', 'config-store.mjs', 'engine-core.js']) {
    fs.copyFileSync(path.join(REPO_ROOT, 'src', file), path.join(dstSrc, file));
  }
  const dstAg = path.join(dstPlugin, 'antigravity');
  fs.mkdirSync(dstAg, { recursive: true });
  for (const file of ['cdp-discovery.mjs', 'cdp-bridge.mjs', 'runtime-bootstrap.js']) {
    fs.copyFileSync(path.join(REPO_ROOT, 'antigravity', file), path.join(dstAg, file));
  }

  // Materialize sidecar.json from template with local Node executable & server path
  const templatePath = path.join(srcSidecar, 'sidecars', 'studio', 'sidecar.json.template');
  const outSidecarJson = path.join(dstPlugin, 'sidecars', 'studio', 'sidecar.json');
  fs.mkdirSync(path.dirname(outSidecarJson), { recursive: true });

  const tpl = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
  tpl.command = process.execPath;
  tpl.args = [path.join(dstServerDir, 'studio-server.mjs'), '--with-cdp'];
  fs.writeFileSync(outSidecarJson, JSON.stringify(tpl, null, 2) + '\n', 'utf8');

  console.log(`[holiday-frost] Installed unified Sidecar Studio + live CDP bridge -> ${dstPlugin}`);
  console.log('[holiday-frost] Antigravity manages the sidecar lifecycle automatically (no extra background daemon needed).');
}

function uninstallSidecarPlugin() {
  if (fs.existsSync(SIDECAR_PLUGIN_DIR)) {
    fs.rmSync(SIDECAR_PLUGIN_DIR, { recursive: true, force: true });
    console.log(`[holiday-frost] Removed official Sidecar plugin: ${SIDECAR_PLUGIN_DIR}`);
  } else {
    console.log('[holiday-frost] Official Sidecar plugin is not installed.');
  }
}

async function printStatus() {
  const cfgPath = resolveConfigPath();
  const cfg = readConfig(cfgPath);
  const pid = readRunningDaemonPid();
  const probe = await probeActiveTargets();
  const sidecarJsonPath = path.join(SIDECAR_PLUGIN_DIR, 'sidecars', 'studio', 'sidecar.json');
  const sidecarInstalled = fs.existsSync(sidecarJsonPath);
  let sidecarHasCdp = false;
  if (sidecarInstalled) {
    try {
      const sj = JSON.parse(fs.readFileSync(sidecarJsonPath, 'utf8'));
      sidecarHasCdp = Array.isArray(sj.args) && sj.args.includes('--with-cdp');
    } catch {}
  }

  console.log('=== Antigravity Holiday Frost Status ===');
  console.log(`Config file     : ${cfgPath} (${fs.existsSync(cfgPath) ? 'exists' : 'using defaults'})`);
  console.log(`Enabled / Theme : ${cfg.enabled ? 'ON' : 'OFF'} / ${cfg.theme}`);
  console.log(
    `Live CDP bridge : ${
      pid
        ? `standalone daemon running (PID ${pid})`
        : sidecarHasCdp
          ? 'managed inside official Sidecar plugin'
          : 'stopped'
    }`
  );
  console.log(
    `CDP endpoint    : ${probe.port ? `127.0.0.1:${probe.port} (${probe.source}, ${probe.targets.length} page target(s))` : 'not detected'}`
  );
  console.log(`Sidecar plugin  : ${sidecarInstalled ? `installed (${SIDECAR_PLUGIN_DIR})` : 'not installed'}`);
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'status';
  const explicitCdp = args.includes('--cdp');
  const explicitSidecar = args.includes('--sidecar');
  const wantAll = args.includes('--all') || (!explicitCdp && !explicitSidecar);
  const wantSidecar = wantAll || explicitSidecar;
  const wantStandaloneCdp = explicitCdp;
  const wantAutostart = args.includes('--autostart');

  if (cmd === 'status') {
    await printStatus();
    return;
  }

  if (cmd === 'install') {
    const cfgPath = resolveConfigPath();
    if (!fs.existsSync(cfgPath)) {
      writeConfig({}, cfgPath);
    }
    if (wantSidecar) {
      installSidecarPlugin();
      // Immediately inject into any already-open window while Antigravity reloads the sidecar
      spawnSync(process.execPath, [DAEMON_SCRIPT, '--once', '--quiet'], { stdio: 'ignore' });
    }
    if (wantStandaloneCdp) {
      startDaemonDetached();
      if (wantAutostart) installAutostart();
      await waitForDaemonPid(1500);
    }
    await printStatus();
    return;
  }

  if (cmd === 'uninstall') {
    if (wantAll || explicitCdp) {
      stopDaemon();
      removeAutostart();
    }
    if (wantSidecar) {
      uninstallSidecarPlugin();
    }
    spawnSync(process.execPath, [DAEMON_SCRIPT, '--uninstall-live'], { stdio: 'inherit' });
    return;
  }

  console.log('Usage: node antigravity/install.mjs <status|install|uninstall> [--cdp] [--sidecar] [--all] [--autostart]');
  process.exit(1);
}

main().catch((err) => {
  console.error(`[holiday-frost] Error: ${err.message}`);
  process.exit(1);
});
