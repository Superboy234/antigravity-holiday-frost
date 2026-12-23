/**
 * Cross-platform local CDP discovery for Antigravity App (antigravity/cdp-discovery.mjs).
 * Read-only discovery: inspects DevToolsActivePort & argv.json without modifying any app files.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * True for a page URL that can be the Antigravity UI: vscode-file: (older workbench builds) or http(s)
 * on exactly 127.0.0.1, localhost or [::1]. The URL is parsed, never compared as a string prefix:
 * http://localhost.evil.example/ and http://localhost@evil.example/ are remote pages.
 * This is necessary, not sufficient: a dev server in the built-in browser is a loopback page too.
 */
export function isAllowedTargetUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === 'vscode-file:') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  // The parser already lower-cased the host; a trailing dot stays and is refused
  return LOOPBACK_HOSTNAMES.has(url.hostname);
}

export function stripUtf8Bom(raw) {
  if (typeof raw !== 'string') return '';
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

/**
 * Extract a positive integer property from a JSONC file (supports // and /* comments).
 */
export function extractJsoncPort(raw, keyName = 'remote-debugging-port') {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const text = stripUtf8Bom(raw);
  // Strip block & line comments while preserving string literals
  let stripped = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = i + 1 < text.length ? text[i + 1] : '';
    if (ch === '"') {
      stripped += ch;
      i++;
      while (i < text.length) {
        if (text[i] === '\\' && i + 1 < text.length) {
          stripped += text.slice(i, i + 2);
          i += 2;
        } else if (text[i] === '"') {
          stripped += '"';
          i++;
          break;
        } else {
          stripped += text[i++];
        }
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < text.length && text[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    stripped += ch;
    i++;
  }

  const escapedKey = keyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`"${escapedKey}"\\s*:\\s*(\\d+)`);
  const match = re.exec(stripped);
  if (!match) return null;
  const port = Number.parseInt(match[1], 10);
  return Number.isFinite(port) && port > 0 && port <= 65535 ? port : null;
}

export function readPortFile(portFilePath) {
  try {
    if (!fs.existsSync(portFilePath)) return null;
    const firstLine = stripUtf8Bom(fs.readFileSync(portFilePath, 'utf8'))
      .trim()
      .split(/\r?\n/)[0];
    const port = Number.parseInt(firstLine, 10);
    return Number.isFinite(port) && port > 0 && port <= 65535 ? port : null;
  } catch {
    return null;
  }
}

export function getChannelCandidates(channel = 'auto', platform = process.platform, homeDir = os.homedir()) {
  const channels = channel === 'stable' || channel === 'insiders' ? [channel] : ['stable', 'insiders'];
  return channels.map((ch) => {
    const isInsiders = ch === 'insiders';
    const appDirName = isInsiders ? 'Antigravity - Insiders' : 'Antigravity';
    let portFile;
    if (platform === 'darwin') {
      portFile = path.join(homeDir, 'Library', 'Application Support', appDirName, 'DevToolsActivePort');
    } else if (platform === 'win32') {
      const appData = process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
      portFile = path.join(appData, appDirName, 'DevToolsActivePort');
    } else {
      const xdg = process.env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
      portFile = path.join(xdg, appDirName, 'DevToolsActivePort');
    }
    const argvFile = path.join(homeDir, isInsiders ? '.antigravity-insiders' : '.antigravity', 'argv.json');
    return {
      channel: ch,
      portFile,
      argvFile,
      fallbackPort: isInsiders ? 9223 : 9222
    };
  });
}

export function discoverCandidatePorts({ channel = 'auto', explicitPort = null } = {}) {
  const ports = [];
  const addPort = (port, source) => {
    const p = Number(port);
    if (!Number.isFinite(p) || p <= 0 || p > 65535) return;
    if (!ports.some((item) => item.port === p)) {
      ports.push({ port: p, source });
    }
  };

  if (explicitPort) addPort(explicitPort, 'cli');
  const envPort = Number.parseInt(process.env.AG_HOLIDAY_FROST_CDP_PORT || '', 10);
  if (Number.isFinite(envPort) && envPort > 0) addPort(envPort, 'env');

  for (const cand of getChannelCandidates(channel)) {
    const activePort = readPortFile(cand.portFile);
    if (activePort) addPort(activePort, `DevToolsActivePort(${cand.channel})`);
    if (fs.existsSync(cand.argvFile)) {
      try {
        const argvPort = extractJsoncPort(fs.readFileSync(cand.argvFile, 'utf8'));
        if (argvPort) addPort(argvPort, `argv.json(${cand.channel})`);
      } catch {}
    }
    addPort(cand.fallbackPort, `default(${cand.channel})`);
  }
  return ports;
}

// A real /json/list is a few hundred bytes per target; anything near this size is not a DevTools endpoint
const MAX_TARGET_LIST_CHARS = 2 * 1024 * 1024;

/**
 * GET http://127.0.0.1:<port>/json/list. Always settles, with [] on any failure:
 *   - `timeoutMs` is the socket idle timeout (connect / no bytes flowing);
 *   - the whole exchange is capped at 3 x timeoutMs, for a peer that keeps trickling bytes;
 *   - a response cut after the headers ('aborted' / 'close' without 'end') counts as a failure
 *     instead of leaving the promise pending, which used to wedge the bridge's target poll for good.
 */
export function fetchJsonTargets(port, timeoutMs = 600) {
  return new Promise((resolve) => {
    let settled = false;
    let req = null;
    let deadline = null;
    const finish = (targets) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolve(targets);
    };
    const fail = () => {
      if (settled) return;
      finish([]);
      try {
        req?.destroy();
      } catch {}
    };

    // Not unref'ed on purpose: a one-shot caller (--once, status) must stay alive until this settles
    deadline = setTimeout(fail, Math.max(1, timeoutMs) * 3);

    try {
      req = http.get({ host: '127.0.0.1', port, path: '/json/list', timeout: timeoutMs }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          finish([]);
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > MAX_TARGET_LIST_CHARS) fail();
        });
        res.on('end', () => {
          if (!res.complete) {
            fail();
            return;
          }
          try {
            const parsed = JSON.parse(body);
            finish(Array.isArray(parsed) ? parsed : []);
          } catch {
            finish([]);
          }
        });
        res.on('aborted', fail);
        res.on('error', fail);
        res.on('close', fail);
      });
      req.on('error', fail);
      req.on('timeout', fail);
      req.on('close', fail);
    } catch {
      fail();
    }
  });
}

export function isEligibleAntigravityTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.type !== 'page') return false;
  if (!target.webSocketDebuggerUrl || typeof target.webSocketDebuggerUrl !== 'string') return false;
  return isAllowedTargetUrl(target.url);
}

export async function probeActiveTargets(options = {}) {
  const candidates = discoverCandidatePorts(options);
  for (const cand of candidates) {
    const list = await fetchJsonTargets(cand.port);
    const eligible = list.filter(isEligibleAntigravityTarget);
    if (eligible.length > 0) {
      return {
        port: cand.port,
        source: cand.source,
        targets: eligible
      };
    }
  }
  return { port: null, source: null, targets: [] };
}
