/**
 * Cross-platform local CDP discovery for Antigravity App (antigravity/cdp-discovery.mjs).
 * Read-only discovery: inspects DevToolsActivePort & argv.json without modifying any app files.
 *
 * Only ports that belong to Antigravity are contacted: an explicit --port / AG_HOLIDAY_FROST_CDP_PORT,
 * else the ports its own files name. The conventional 9222 / 9223 are a guess (any Chromium uses them)
 * and need an opt-in. Every port that was not given explicitly must identify itself as Antigravity in
 * /json/version before its page list is read.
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

export function getChannelCandidates(channel = 'auto', platform = process.platform, homeDir = os.homedir(), env = process.env) {
  const channels = channel === 'stable' || channel === 'insiders' ? [channel] : ['stable', 'insiders'];
  return channels.map((ch) => {
    const isInsiders = ch === 'insiders';
    const appDirName = isInsiders ? 'Antigravity - Insiders' : 'Antigravity';
    let portFile;
    if (platform === 'darwin') {
      portFile = path.join(homeDir, 'Library', 'Application Support', appDirName, 'DevToolsActivePort');
    } else if (platform === 'win32') {
      const appData = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
      portFile = path.join(appData, appDirName, 'DevToolsActivePort');
    } else {
      const xdg = env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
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

/** Opt-in for the 9222 / 9223 guess: --allow-default-port, or AG_HOLIDAY_FROST_ALLOW_DEFAULT_PORT=1. */
export function isDefaultPortAllowed(option = false, env = process.env) {
  return option === true || (env.AG_HOLIDAY_FROST_ALLOW_DEFAULT_PORT || '').trim() === '1';
}

/**
 * Ports to try, in order: [{ port, source, trust }].
 *   trust 'explicit' - given by the user (cli, env). When there is one, nothing else is tried.
 *   trust 'app'      - named by a file in Antigravity's own directories; may be stale.
 *   trust 'default'  - the opt-in 9222 / 9223 guess, after everything else.
 */
export function discoverCandidatePorts({
  channel = 'auto',
  explicitPort = null,
  allowDefaultPort = false,
  env = process.env,
  platform = process.platform,
  homeDir = os.homedir()
} = {}) {
  const ports = [];
  const addPort = (port, source, trust) => {
    const p = Number(port);
    if (!Number.isInteger(p) || p <= 0 || p > 65535) return;
    if (!ports.some((item) => item.port === p)) {
      ports.push({ port: p, source, trust });
    }
  };

  if (explicitPort) addPort(explicitPort, 'cli', 'explicit');
  const envPort = Number.parseInt(env.AG_HOLIDAY_FROST_CDP_PORT || '', 10);
  if (Number.isFinite(envPort)) addPort(envPort, 'env', 'explicit');
  if (ports.length > 0) return ports;

  const candidates = getChannelCandidates(channel, platform, homeDir, env);
  for (const cand of candidates) {
    const activePort = readPortFile(cand.portFile);
    if (activePort) addPort(activePort, `DevToolsActivePort(${cand.channel})`, 'app');
    if (fs.existsSync(cand.argvFile)) {
      try {
        const argvPort = extractJsoncPort(fs.readFileSync(cand.argvFile, 'utf8'));
        if (argvPort) addPort(argvPort, `argv.json(${cand.channel})`, 'app');
      } catch {}
    }
  }
  if (isDefaultPortAllowed(allowDefaultPort, env)) {
    for (const cand of candidates) addPort(cand.fallbackPort, `default(${cand.channel})`, 'default');
  }
  return ports;
}

// A real /json/list is a few hundred bytes per target; anything near this size is not a DevTools endpoint
const MAX_REPLY_CHARS = 2 * 1024 * 1024;

/**
 * GET http://127.0.0.1:<port><path> as JSON. Always settles, with undefined on any failure:
 *   - `timeoutMs` is the socket idle timeout (connect / no bytes flowing);
 *   - the whole exchange is capped at 3 x timeoutMs, for a peer that keeps trickling bytes;
 *   - a response cut after the headers ('aborted' / 'close' without 'end') counts as a failure
 *     instead of leaving the promise pending, which used to wedge the bridge's target poll for good.
 */
function fetchJson(port, path, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    let req = null;
    let deadline = null;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolve(value);
    };
    const fail = () => {
      if (settled) return;
      finish(undefined);
      try {
        req?.destroy();
      } catch {}
    };

    // Not unref'ed on purpose: a one-shot caller (--once, status) must stay alive until this settles
    deadline = setTimeout(fail, Math.max(1, timeoutMs) * 3);

    try {
      req = http.get({ host: '127.0.0.1', port, path, timeout: timeoutMs }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          finish(undefined);
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > MAX_REPLY_CHARS) fail();
        });
        res.on('end', () => {
          if (!res.complete) {
            fail();
            return;
          }
          try {
            finish(JSON.parse(body));
          } catch {
            finish(undefined);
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

async function fetchTargetList(port, timeoutMs = 600) {
  const list = await fetchJson(port, '/json/list', timeoutMs);
  return Array.isArray(list) ? list : null;
}

/** /json/list of a DevTools endpoint; [] when it cannot be read. */
export async function fetchJsonTargets(port, timeoutMs = 600) {
  return (await fetchTargetList(port, timeoutMs)) || [];
}

/** /json/version of a DevTools endpoint; null when it cannot be read. */
export async function fetchJsonVersion(port, timeoutMs = 600) {
  const info = await fetchJson(port, '/json/version', timeoutMs);
  return info && typeof info === 'object' && !Array.isArray(info) ? info : null;
}

/**
 * App version when /json/version describes Antigravity, else null. Electron puts "<app name>/<version>"
 * (spaces removed) into the User-Agent; Chrome and other Electron apps have no such token.
 */
export function parseAntigravityVersion(versionInfo) {
  for (const key of ['User-Agent', 'Browser']) {
    const match = /(?:^|\s)Antigravity(?:-Insiders)?\/(\S+)/.exec(String(versionInfo?.[key] || ''));
    if (match) return match[1].slice(0, 40);
  }
  return null;
}

export function isEligibleAntigravityTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.type !== 'page') return false;
  if (!target.webSocketDebuggerUrl || typeof target.webSocketDebuggerUrl !== 'string') return false;
  return isAllowedTargetUrl(target.url);
}

/**
 * Probe every candidate port in parallel.
 *
 * `endpoints` lists each port that answered as [{ port, source, trust, appVersion, targets }], also with
 * no eligible page: "listed, but this page is not there" is evidence, "not reachable" is not. `targets`
 * is the union over all endpoints; port / source / trust / appVersion describe the first endpoint that has
 * an eligible page (null when there is none).
 * `fetchVersion` and `fetchList` (null = not reachable) are test seams.
 */
export async function probeActiveTargets({
  fetchVersion = fetchJsonVersion,
  fetchList = fetchTargetList,
  ...options
} = {}) {
  const probed = await Promise.all(
    discoverCandidatePorts(options).map(async (cand) => {
      const appVersion = parseAntigravityVersion(await fetchVersion(cand.port));
      // A port file outlives the app, and its port may belong to another program by now
      if (!appVersion && cand.trust !== 'explicit') return null;
      const list = await fetchList(cand.port);
      return list ? { ...cand, appVersion, targets: list.filter(isEligibleAntigravityTarget) } : null;
    })
  );
  const endpoints = probed.filter(Boolean);
  const first = endpoints.find((endpoint) => endpoint.targets.length > 0);
  return {
    port: first?.port ?? null,
    source: first?.source ?? null,
    trust: first?.trust ?? null,
    appVersion: first?.appVersion ?? null,
    targets: endpoints.flatMap((endpoint) => endpoint.targets),
    endpoints
  };
}
