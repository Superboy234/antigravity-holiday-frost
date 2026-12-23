#!/usr/bin/env node
/**
 * Antigravity Holiday Frost — Standalone CLI CDP Injector Daemon (antigravity/cdp-daemon.mjs)
 *
 * Supports automatic source-file hot reload, config hot sync, and self-restart after GitHub updates.
 *
 * Usage:
 *   node antigravity/cdp-daemon.mjs [--once] [--uninstall-live] [--port 9222] [--channel auto] [--quiet]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveConfigPath } from '../src/config-store.mjs';
import { createCdpBridge, removeLiveOverlay } from './cdp-bridge.mjs';

const __filename = fileURLToPath(import.meta.url);
export const PID_FILE_PATH = path.join(os.homedir(), '.gemini', 'antigravity', 'holiday-frost-daemon.pid');
const WIN_VBS_PATH = path.join(os.homedir(), '.gemini', 'antigravity', 'holiday-frost-daemon.vbs');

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

function parseCliArgs(argv = process.argv.slice(2)) {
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
    channel: get('--channel', 'auto'),
    configPath: get('--config', '')
  };
}

function respawnDaemonSelf() {
  if (process.platform === 'win32' && fs.existsSync(WIN_VBS_PATH)) {
    const escaped = WIN_VBS_PATH.replace(/'/g, "''");
    const psCmd = `Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'wscript.exe //B //NoLogo "${escaped}"' } | Out-Null`;
    const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5000
    });
    if (res.status === 0) return;
  }
  const child = spawn(process.execPath, [__filename, '--quiet'], {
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
    const res = await removeLiveOverlay({ channel: opts.channel, explicitPort: opts.port });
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
  const cleanupAndExit = (respawn = false) => {
    bridge?.stop();
    try {
      if (fs.existsSync(PID_FILE_PATH) && fs.readFileSync(PID_FILE_PATH, 'utf8').trim() === String(process.pid)) {
        fs.unlinkSync(PID_FILE_PATH);
      }
    } catch {}
    if (respawn) {
      respawnDaemonSelf();
    }
    process.exit(0);
  };

  bridge = createCdpBridge({
    configPath,
    channel: opts.channel,
    explicitPort: opts.port,
    onRestartRequested: () => cleanupAndExit(true),
    logger: log
  });

  if (opts.once) {
    const count = await bridge.syncTargets();
    log?.(`[holiday-frost] One-shot inject completed (${count} target(s) updated).`);
    bridge.stop();
    return;
  }

  try {
    fs.mkdirSync(path.dirname(PID_FILE_PATH), { recursive: true });
    fs.writeFileSync(PID_FILE_PATH, String(process.pid), 'utf8');
  } catch {}

  process.on('SIGINT', () => cleanupAndExit(false));
  process.on('SIGTERM', () => cleanupAndExit(false));
  process.on('unhandledRejection', () => {});

  bridge.start();
  setInterval(() => {}, 3600000);
}

if (isMainModule(process.argv[1], __filename)) {
  main().catch((err) => {
    console.error(`[holiday-frost] Fatal error: ${err.message}`);
    process.exit(1);
  });
}
