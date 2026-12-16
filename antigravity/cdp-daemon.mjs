#!/usr/bin/env node
/**
 * Antigravity Holiday Frost — Standalone CLI CDP Injector Daemon (antigravity/cdp-daemon.mjs)
 *
 * Usage:
 *   node antigravity/cdp-daemon.mjs [--once] [--uninstall-live] [--port 9222] [--channel auto] [--quiet]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfigPath } from '../src/config-store.mjs';
import { createCdpBridge, removeLiveOverlay } from './cdp-bridge.mjs';

const __filename = fileURLToPath(import.meta.url);
export const PID_FILE_PATH = path.join(os.homedir(), '.gemini', 'antigravity', 'holiday-frost-daemon.pid');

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

  const bridge = createCdpBridge({
    configPath,
    channel: opts.channel,
    explicitPort: opts.port,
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

  const cleanupAndExit = () => {
    bridge.stop();
    try {
      if (fs.existsSync(PID_FILE_PATH) && fs.readFileSync(PID_FILE_PATH, 'utf8').trim() === String(process.pid)) {
        fs.unlinkSync(PID_FILE_PATH);
      }
    } catch {}
    process.exit(0);
  };

  process.on('SIGINT', cleanupAndExit);
  process.on('SIGTERM', cleanupAndExit);
  process.on('unhandledRejection', () => {});

  bridge.start();
  // Keep standalone daemon event loop alive while bridge timers are unref'd
  setInterval(() => {}, 60000);
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[holiday-frost] Fatal error: ${err.message}`);
    process.exit(1);
  });
}
