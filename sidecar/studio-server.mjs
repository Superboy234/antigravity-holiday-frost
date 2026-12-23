#!/usr/bin/env node
/**
 * Antigravity Holiday Frost — Official Sidecar Web-UI Server (sidecar/studio-server.mjs)
 *
 * Strictly adheres to the Antigravity managed Web-UI Sidecar contract:
 *   - Binds strictly to 127.0.0.1:<ANTIGRAVITY_SIDECAR_WEB_PORT> (or --port / 8791 standalone)
 *   - Protects mutating API endpoints using ANTIGRAVITY_SIDECAR_UI_TOKEN (constant-time compare)
 *   - Answers only requests addressed to a loopback Host name (DNS-rebinding guard) and refuses writes
 *     that carry a foreign Origin
 *   - Standalone, the page may not be framed; under Antigravity, which embeds it in a frame, it may
 *   - Minimal stdout logging to prevent task-log write amplification
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, THEME_CATALOG, normalizeConfig, normalizeHexColor } from '../src/config.mjs';
import { readConfig, writeConfig, resolveConfigPath } from '../src/config-store.mjs';
import { probeActiveTargets } from '../antigravity/cdp-discovery.mjs';
import { createCdpBridge } from '../antigravity/cdp-bridge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENGINE_CORE_PATH = path.join(ROOT_DIR, 'src', 'engine-core.js');
const LOOPBACK_HOST = '127.0.0.1';
const DEFAULT_STANDALONE_PORT = 8791;
// A full config is under 1 KB. Bodies up to the hard cap are drained so the client can read a 413;
// anything longer (or declared longer) is cut off.
const MAX_BODY_BYTES = 64 * 1024;
const HARD_BODY_CAP_BYTES = 4 * 1024 * 1024;
// Server-side failures go to stderr, at most one line per interval (the file header's promise of
// minimal logging: a save that keeps failing during a slider drag must not flood the task log).
const ERROR_LOG_INTERVAL_MS = 5000;

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * True for the names a browser resolves to this machine without asking DNS: 127.0.0.1, localhost,
 * [::1] and anything under the reserved .localhost TLD. A DNS-rebinding page always arrives under the
 * attacker's own hostname, so this is what tells it apart from the Studio's real users.
 */
function isLoopbackHostname(hostname) {
  const name = String(hostname || '').toLowerCase().replace(/\.$/, '');
  return LOOPBACK_HOSTNAMES.has(name) || name.endsWith('.localhost');
}

/**
 * Host header check. Only the hostname is compared, never the port: Antigravity reaches the sidecar
 * through its plugin:// proxy as http://localhost:<port> or http://127.0.0.1:<port>, and a forwarded or
 * proxied port must not lock the Studio out. Anything that is not a bare `name[:port]` is refused.
 */
export function isTrustedHostHeader(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\[[0-9a-f:.]+\]|[a-z0-9._-]+)(?::\d{1,5})?$/i.exec(value.trim());
  return Boolean(match) && isLoopbackHostname(match[1]);
}

/**
 * Origin header check for state-changing requests. No Origin (non-browser clients), a loopback http(s)
 * origin (the Studio opened in a browser) and plugin://<authority> (the frame Antigravity embeds the
 * sidecar page in) are accepted; every other origin, including the opaque "null", is refused.
 */
export function isTrustedOriginHeader(value) {
  if (value === undefined) return true;
  let origin;
  try {
    origin = new URL(String(value));
  } catch {
    return false;
  }
  if (origin.protocol === 'plugin:') return true;
  if (origin.protocol === 'http:' || origin.protocol === 'https:') return isLoopbackHostname(origin.hostname);
  return false;
}

/**
 * How the config file is named to HTTP clients: `~/...` when it lives under the home directory, the
 * bare file name otherwise. The absolute path carries the OS account name and GET /api/config needs no
 * token, so it never leaves the process.
 */
export function describeConfigPath(configPath, homeDir = os.homedir()) {
  const resolved = path.resolve(String(configPath || ''));
  const relative = homeDir ? path.relative(path.resolve(homeDir), resolved) : '';
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    return `~/${relative.split(path.sep).join('/')}`;
  }
  return path.basename(resolved);
}

function safeTokenEqual(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  if (!expected || expected.length !== provided.length) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** An error the client caused; the catch-all in the request handler answers with its status. */
function httpError(statusCode, message, { closeConnection = false } = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.closeConnection = closeConnection;
  return err;
}

/** A failure on our side. `message` is what the client may see; `cause` only ever reaches the log. */
function serverError(message, cause) {
  const err = new Error(message, { cause });
  err.statusCode = 500;
  return err;
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES, hardCapBytes = HARD_BODY_CAP_BYTES) {
  return new Promise((resolve, reject) => {
    const tooLarge = (closeConnection) => httpError(413, 'Payload too large', { closeConnection });
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > hardCapBytes) {
      reject(tooLarge(true));
      return;
    }
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= maxBytes) {
        chunks.push(chunk);
        return;
      }
      // Over the limit: keep nothing, but let the upload finish. Answering (or dropping the socket)
      // while the client is still sending shows up there as a connection reset instead of a 413.
      chunks.length = 0;
      if (size > hardCapBytes) {
        req.pause();
        reject(tooLarge(true));
      }
    });
    req.on('end', () => {
      if (size > maxBytes) {
        reject(tooLarge(false));
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(httpError(400, 'Invalid JSON'));
      }
    });
    // The client went away mid-upload: its problem, not a server failure.
    req.on('error', () => reject(httpError(400, 'Request body could not be read')));
  });
}

/**
 * Whether `value` is something normalizeConfig really honours for `key`, and the value to store.
 * normalizeConfig silently replaces anything invalid with the DEFAULT, which is right for a config file
 * read from disk but would let one bad field of a request reset a setting the user had chosen.
 */
function acceptConfigValue(key, value) {
  const fallback = DEFAULT_CONFIG[key];
  if (typeof fallback === 'boolean') {
    if (typeof value === 'boolean') return { ok: true, value };
    if (value === 'true' || value === 'false') return { ok: true, value: value === 'true' };
    return { ok: false };
  }
  if (typeof fallback === 'number') {
    const num = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
    return Number.isFinite(num) ? { ok: true, value: num } : { ok: false }; // out-of-range values are clamped later
  }
  if (typeof fallback === 'string' && typeof value === 'string') {
    const valid = /^#[0-9a-f]{6}$/i.test(fallback)
      ? normalizeHexColor(value, null) !== null
      : normalizeConfig({ [key]: value })[key] === value; // an enumeration keeps a valid value verbatim
    return valid ? { ok: true, value } : { ok: false };
  }
  return { ok: false };
}

/**
 * Splits a request body into the fields that can be stored and the names of known settings whose
 * value is invalid. Each field stands alone: an invalid one is left out and never drags a valid one
 * down with it. Keys that are not settings (a newer page, preset metadata, `version`) are skipped.
 */
export function sanitizeConfigPatch(body) {
  const patch = {};
  const rejected = [];
  for (const key of Object.keys(body)) {
    if (key === 'version' || !Object.hasOwn(DEFAULT_CONFIG, key)) continue;
    const verdict = acceptConfigValue(key, body[key]);
    if (verdict.ok) patch[key] = verdict.value;
    else rejected.push(key);
  }
  return { patch, rejected };
}

/** Every response is written here, so all of them carry the same headers. */
function sendBody(res, statusCode, contentType, body, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    // The declared type is final: a browser must not guess a JSON or error body into HTML or script.
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders,
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendJson(res, statusCode, payload) {
  sendBody(res, statusCode, 'application/json; charset=utf-8', JSON.stringify(payload));
}

/**
 * Reads a text file again only when its mtime or size changed: an update (git pull) can replace
 * engine-core.js while the server runs. When the file cannot be read, git being halfway through
 * replacing it for example, the last good copy is returned.
 */
function createFileReader(filePath) {
  let text = null;
  let signature = '';
  return () => {
    try {
      const { mtimeMs, size } = fs.statSync(filePath);
      const current = `${mtimeMs}:${size}`;
      if (current !== signature) {
        text = fs.readFileSync(filePath, 'utf8');
        signature = current;
      }
    } catch (err) {
      if (text === null) throw err;
    }
    return text;
  };
}

function renderStudioHtml({ csrfToken, isSidebar }) {
  const safeToken = String(csrfToken).replace(/["'<>]/g, '');
  const themesJson = JSON.stringify(Object.values(THEME_CATALOG));

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="sidecar-token" content="${safeToken}" />
  <title>Holiday Frost Studio</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0f131a;
      --surface: #171d27;
      --surface-2: #1e2634;
      --border: rgba(148, 163, 184, 0.2);
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #60a5fa;
    }
    body.preview-light {
      --preview-bg: #f1f5f9;
      --preview-card: #ffffff;
      --preview-border: rgba(100, 116, 139, 0.3);
      --preview-text: #0f172a;
    }
    body:not(.preview-light) {
      --preview-bg: #0b0f17;
      --preview-card: #181f2c;
      --preview-border: rgba(148, 163, 184, 0.25);
      --preview-text: #f1f5f9;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: ${isSidebar ? '12px' : '20px 24px'};
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
      font-size: 13px;
      line-height: 1.45;
    }
    .wrap {
      max-width: ${isSidebar ? '100%' : '820px'};
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .title {
      font-size: ${isSidebar ? '15px' : '18px'};
      font-weight: 650;
      margin: 0;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .badge {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--muted);
    }
    .badge.ok {
      border-color: rgba(52, 211, 153, 0.45);
      color: #6ee7b7;
    }
    .stage {
      background: var(--preview-bg);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 96px 18px 20px;
      transition: background 180ms ease;
    }
    .demo-composer {
      position: relative;
      border-radius: 18px;
      padding: 1px;
      background: var(--preview-border);
      max-width: 600px;
      margin: 0 auto;
    }
    .demo-card {
      position: relative;
      z-index: 1;
      border-radius: 17px;
      background: var(--preview-card);
      color: var(--preview-text);
      padding: 12px 14px 10px;
      transition: background 180ms ease, color 180ms ease;
    }
    .demo-input {
      width: 100%;
      min-height: 44px;
      border: none;
      outline: none;
      resize: none;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 13.5px;
    }
    .demo-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 6px;
      padding-top: 6px;
      border-top: 1px solid var(--preview-border);
      font-size: 11.5px;
      opacity: 0.85;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px 14px;
    }
    .section-title {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      margin: 0 0 10px;
    }
    .themes {
      display: grid;
      grid-template-columns: repeat(${isSidebar ? 2 : 4}, minmax(0, 1fr));
      gap: 8px;
    }
    .theme-btn {
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      cursor: pointer;
      text-align: left;
      transition: border-color 140ms ease, background 140ms ease;
    }
    .theme-btn[data-active="true"] {
      border-color: var(--accent);
      background: rgba(96, 165, 250, 0.16);
    }
    .theme-btn strong { display: block; font-size: 12.5px; }
    .theme-btn span { font-size: 11px; color: var(--muted); }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 7px 0;
    }
    .row + .row { border-top: 1px solid rgba(148, 163, 184, 0.12); }
    .row label { font-size: 12.5px; }
    .row small { display: block; color: var(--muted); font-size: 11px; }
    .btn {
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      cursor: pointer;
      font-size: 12px;
    }
    .btn:hover { border-color: var(--accent); }
    .btn-primary {
      background: rgba(96, 165, 250, 0.2);
      border-color: rgba(96, 165, 250, 0.55);
    }
    .btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
    input[type="range"] { width: ${isSidebar ? '105px' : '150px'}; accent-color: var(--accent); }
    .status-line {
      font-size: 11.5px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <h1 class="title">❄ Holiday Frost Studio</h1>
      <span id="cdpBadge" class="badge">Checking CDP…</span>
    </div>

    <div class="stage">
      <div id="demoComposer" class="demo-composer">
        <div id="demoCard" class="demo-card">
          <textarea id="demoInput" class="demo-input" placeholder="在這裡打字測試「體溫融霜」與「打字揚雪」，按 Enter 體驗送出雪爆！"></textarea>
          <div class="demo-footer">
            <span id="charStat">0 chars · Frost 100%</span>
            <div class="btn-row">
              <button id="togglePreviewSurface" class="btn" type="button">切換預覽深/淺色</button>
              <button id="sendBtn" class="btn btn-primary" type="button">送出 (雪爆)</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="section-title">季節主題 Themes</div>
      <div id="themeGrid" class="themes"></div>
    </div>

    <div class="card">
      <div class="section-title">主開關與視覺調整 Controls</div>
      <div class="row">
        <div><label for="optEnabled">啟用節日特效</label><small>儲存後即熱同步到主視窗</small></div>
        <input id="optEnabled" type="checkbox" />
      </div>
      <div class="row">
        <div><label for="optFrost">角落冰晶結霜 (Frost)</label><small>微粒晶體、霜蕨與圓角冰緣微光</small></div>
        <input id="optFrost" type="checkbox" />
      </div>
      <div class="row">
        <div><label for="optSnow">頂部飄雪與積雪脊 (Snow)</label><small>飄落粒子與自然堆積雪丘</small></div>
        <input id="optSnow" type="checkbox" />
      </div>
      <div class="row">
        <div><label for="optFrostIntensity">冰霜濃郁度 <span id="valFrostIntensity"></span></label></div>
        <input id="optFrostIntensity" type="range" min="0.2" max="1.8" step="0.05" />
      </div>
      <div class="row">
        <div><label for="optSnowDensity">飄雪密度 <span id="valSnowDensity"></span></label></div>
        <input id="optSnowDensity" type="range" min="0.2" max="2.0" step="0.1" />
      </div>
      <div class="row">
        <div><label for="optSnowpack">積雪厚度 <span id="valSnowpack"></span></label></div>
        <input id="optSnowpack" type="range" min="0" max="1" step="0.05" />
      </div>
      <div class="row">
        <div><label for="optFollowCtx">跟隨上下文濃度 (Ctx %)</label><small>依對話容量自動加深積雪與飄雪</small></div>
        <input id="optFollowCtx" type="checkbox" />
      </div>
      <div class="row">
        <div><label for="optTypingMelt">打字體溫融霜</label></div>
        <input id="optTypingMelt" type="checkbox" />
      </div>
      <div class="row">
        <div><label for="optTypingPuffs">打字揚雪與送出雪爆</label></div>
        <input id="optTypingPuffs" type="checkbox" />
      </div>
    </div>

    <div class="btn-row">
      <button id="avalancheBtn" class="btn" type="button">測試雪崩動畫</button>
      <button id="resetBtn" class="btn" type="button">還原預設設定</button>
    </div>

    <div class="status-line">
      <span id="saveStatus">Ready</span>
      <span id="cfgPathInfo"></span>
    </div>
  </div>

  <script src="/engine-core.js"></script>
  <script>
    (function bootStudio() {
      const CORE = window.__AG_HOLIDAY_FROST_CORE__;
      const THEMES = ${themesJson};
      const TOKEN = document.querySelector('meta[name="sidecar-token"]')?.content || '';

      let cfg = CORE.normalizeConfig(CORE.DEFAULT_CONFIG);
      let saveTimer = null;
      // Fields edited on this page that the server has not accepted yet. Only these are ever POSTed:
      // the server merges them into the file, so a setting changed elsewhere (the in-app settings tab,
      // the other Studio view) is never written back from this page's older copy.
      let pending = {};
      let saving = false;
      let resendAfterSave = false;
      let editCount = 0;

      const demoComposer = document.getElementById('demoComposer');
      const demoCard = document.getElementById('demoCard');
      const demoInput = document.getElementById('demoInput');
      const charStat = document.getElementById('charStat');
      const saveStatus = document.getElementById('saveStatus');
      const cdpBadge = document.getElementById('cdpBadge');
      const cfgPathInfo = document.getElementById('cfgPathInfo');

      const controller = CORE.attachHolidayFrost({
        outerEl: demoComposer,
        cardEl: demoCard,
        inputEl: demoInput,
        config: cfg,
        getSurfaceMode: () => (document.body.classList.contains('preview-light') ? 'light' : 'dark'),
        onDismiss: () => updateField({ enabled: false })
      });

      function updateCharStat() {
        const len = demoInput.value.trim().length;
        const retention = CORE.computeWarmthRetention(len, cfg.meltCharCount, cfg.typingMelt);
        charStat.textContent = len + ' chars · Frost ' + Math.round(retention * 100) + '%';
      }

      demoInput.addEventListener('input', updateCharStat);
      demoInput.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return; // this Enter confirms an input method candidate
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          demoInput.value = '';
          controller.setTextLength(0);
          updateCharStat();
        }
      });

      document.getElementById('sendBtn').addEventListener('click', () => {
        if (demoInput.value.trim().length < 2) {
          controller.triggerBurst(22, false);
        } else {
          demoInput.value = '';
          controller.setTextLength(0);
          updateCharStat();
        }
      });

      document.getElementById('togglePreviewSurface').addEventListener('click', () => {
        document.body.classList.toggle('preview-light');
        controller.refreshTheme();
      });

      document.getElementById('avalancheBtn').addEventListener('click', () => {
        controller.triggerBurst(28, true);
      });

      document.getElementById('resetBtn').addEventListener('click', () => {
        updateField({ ...CORE.DEFAULT_CONFIG });
      });

      const themeButtons = [];

      function createThemeButtons() {
        const grid = document.getElementById('themeGrid');
        THEMES.forEach((t) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'theme-btn';
          btn.innerHTML = '<strong>' + t.labelZh + '</strong><span>' + t.label + '</span>';
          btn.addEventListener('click', () => {
            const patch = { theme: t.id, enabled: true };
            // Same rule as the theme cards of the in-app settings tab: under 'yield' the app's own effect
            // hides the plugin for the whole official window, so a custom theme needs 'replace' to be seen.
            // The rest of the look belongs to the theme too; old custom colours would cover it completely.
            if (cfg.theme !== t.id) {
              patch.nativeBehavior = t.source === 'official' ? 'yield' : 'replace';
              patch.customColorEnabled = false;
              patch.cornerStyle = CORE.THEMES[t.id].cornerStyle || 'frost-ferns';
              patch.particleShape = 'auto';
              patch.ridgeStyle = 'snow-ridge';
            }
            updateField(patch);
          });
          grid.appendChild(btn);
          themeButtons.push(btn);
        });
      }

      function renderControls() {
        // The buttons are created once and only updated afterwards. A render can fall between mouse down
        // and mouse up (pressing in an unfocused view triggers the focus refresh), and the browser sends
        // no click to a button that was replaced in between.
        if (themeButtons.length === 0) createThemeButtons();
        THEMES.forEach((t, i) => themeButtons[i].setAttribute('data-active', String(cfg.theme === t.id)));

        document.getElementById('optEnabled').checked = cfg.enabled;
        document.getElementById('optFrost').checked = cfg.frostEnabled;
        document.getElementById('optSnow').checked = cfg.snowEnabled;
        document.getElementById('optFrostIntensity').value = String(cfg.frostIntensity);
        document.getElementById('valFrostIntensity').textContent = Math.round(cfg.frostIntensity * 100) + '%';
        document.getElementById('optSnowDensity').value = String(cfg.snowDensity);
        document.getElementById('valSnowDensity').textContent = Math.round(cfg.snowDensity * 100) + '%';
        document.getElementById('optSnowpack').value = String(cfg.snowpackLevel);
        document.getElementById('valSnowpack').textContent = Math.round(cfg.snowpackLevel * 100) + '%';
        document.getElementById('optFollowCtx').checked = cfg.followContextUsage;
        document.getElementById('optTypingMelt').checked = cfg.typingMelt;
        document.getElementById('optTypingPuffs').checked = cfg.typingPuffs;
        updateCharStat();
      }

      // What the server holds, plus the edits still on their way there (so a control that was touched
      // during a save does not jump back when the response of that save arrives).
      function applyServerConfig(serverCfg, snap) {
        cfg = CORE.normalizeConfig({ ...serverCfg, ...pending });
        controller.updateConfig(cfg);
        controller.setSnowpack(cfg.snowpackLevel, { snap: snap });
        renderControls();
      }

      async function persistPending() {
        saveTimer = null;
        if (saving) {
          // One request at a time keeps saves in order; this one goes out when the open one ends.
          resendAfterSave = true;
          return;
        }
        const payload = pending;
        if (Object.keys(payload).length === 0) return;
        pending = {};
        saving = true;
        try {
          const res = await fetch('/api/config', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Sidecar-Token': TOKEN
            },
            body: JSON.stringify(payload)
          });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const data = await res.json();
          if (data && data.config) applyServerConfig(data.config, false);
          // A value this server does not accept (page and server versions can differ) was left out.
          const ignored = data && Array.isArray(data.rejected) ? data.rejected : [];
          saveStatus.textContent = ignored.length ? 'Synced ✓ (ignored: ' + ignored.join(', ') + ')' : 'Synced ✓';
        } catch (err) {
          // Not saved: keep it for the next request. Anything edited since then wins.
          pending = { ...payload, ...pending };
          saveStatus.textContent = 'Save failed: ' + err.message;
        }
        saving = false;
        if (resendAfterSave) {
          resendAfterSave = false;
          persistPending();
        }
      }

      function schedulePersist() {
        if (saveTimer) clearTimeout(saveTimer);
        saveStatus.textContent = 'Saving…';
        saveTimer = setTimeout(persistPending, 120);
      }

      function updateField(partial) {
        editCount++;
        pending = { ...pending, ...partial };
        cfg = CORE.normalizeConfig({ ...cfg, ...partial });
        controller.updateConfig(cfg);
        controller.setSnowpack(cfg.snowpackLevel, { snap: false });
        renderControls();
        schedulePersist();
      }

      document.getElementById('optEnabled').addEventListener('change', (e) => updateField({ enabled: e.target.checked }));
      document.getElementById('optFrost').addEventListener('change', (e) => updateField({ frostEnabled: e.target.checked }));
      document.getElementById('optSnow').addEventListener('change', (e) => updateField({ snowEnabled: e.target.checked }));
      document.getElementById('optFrostIntensity').addEventListener('input', (e) => updateField({ frostIntensity: Number(e.target.value) }));
      document.getElementById('optSnowDensity').addEventListener('input', (e) => updateField({ snowDensity: Number(e.target.value) }));
      document.getElementById('optSnowpack').addEventListener('input', (e) => updateField({ snowpackLevel: Number(e.target.value) }));
      document.getElementById('optFollowCtx').addEventListener('change', (e) => updateField({ followContextUsage: e.target.checked }));
      document.getElementById('optTypingMelt').addEventListener('change', (e) => updateField({ typingMelt: e.target.checked }));
      document.getElementById('optTypingPuffs').addEventListener('change', (e) =>
        updateField({ typingPuffs: e.target.checked, submitBurst: e.target.checked })
      );

      async function loadInitial() {
        try {
          const [cfgRes, statusRes] = await Promise.all([fetch('/api/config'), fetch('/api/status')]);
          if (cfgRes.ok) {
            const data = await cfgRes.json();
            cfgPathInfo.textContent = data.configPath || '';
            applyServerConfig(data.config || CORE.DEFAULT_CONFIG, true);
          }
          if (statusRes.ok) {
            const st = await statusRes.json();
            if (st.cdpPort) {
              cdpBadge.textContent = 'CDP Active :' + st.cdpPort;
              cdpBadge.classList.add('ok');
            } else {
              cdpBadge.textContent = 'Preview Mode (No CDP)';
            }
          }
        } catch {}
        renderControls();
      }

      // Another writer may have changed the file while this view was in the background: show its
      // values instead of the copy read at load time.
      async function refreshFromServer() {
        if (saving || saveTimer) return; // a save is under way and its response carries the fresh config
        const seenEdits = editCount;
        try {
          const res = await fetch('/api/config');
          if (!res.ok) return;
          const data = await res.json();
          if (data && data.config && seenEdits === editCount && !saving && !saveTimer) {
            applyServerConfig(data.config, false);
          }
        } catch {}
      }

      window.addEventListener('focus', refreshFromServer);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) refreshFromServer();
      });

      loadInitial();
    })();
  </script>
</body>
</html>`;
}

export function createStudioServer({
  configPath = resolveConfigPath(),
  authToken = '',
  enableCdp = false,
  embedded = false,
  createBridge = enableCdp ? createCdpBridge : null,
  onRestartRequested = null,
  enginePath = ENGINE_CORE_PATH,
  logError = (line) => console.error(line),
  errorLogIntervalMs = ERROR_LOG_INTERVAL_MS
} = {}) {
  const token = authToken || crypto.randomBytes(24).toString('hex');
  let lastFailureLogAt = -Infinity;
  let unreportedFailures = 0;
  const reportFailure = (route, cause) => {
    const now = Date.now();
    if (now - lastFailureLogAt < errorLogIntervalMs) {
      unreportedFailures++;
      return;
    }
    const detail = (cause && cause.message) || String(cause);
    const more = unreportedFailures ? ` (${unreportedFailures} more since the last report)` : '';
    lastFailureLogAt = now;
    unreportedFailures = 0;
    try {
      logError(`[sidecar] ${route} failed: ${detail}${more}`);
    } catch {}
  };
  // The page carries its own write token, so one click in a hostile frame would be an authenticated save.
  // Antigravity legitimately frames it from an origin that is not known here: `embedded` sends no rule.
  const pageHeaders = embedded ? {} : { 'Content-Security-Policy': "frame-ancestors 'none'" };
  const readEngine = createFileReader(enginePath);
  readEngine(); // a missing engine is a start-up failure, not a broken page later
  // The real bridge is built only when enableCdp is set; tests pass their own `createBridge` instead.
  // onRestartRequested is called when an in-app update replaced modules this process has loaded.
  const cdpBridge = createBridge ? createBridge({ configPath, onRestartRequested }) : null;

  const server = http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    let route = method;
    try {
      let url;
      try {
        url = new URL(req.url || '/', `http://${LOOPBACK_HOST}`);
      } catch {
        throw httpError(400, 'Bad request');
      }
      const pathname = url.pathname;
      route = `${method} ${pathname}`;

      // DNS-rebinding guard: the page embeds the write token, so nothing at all is served to a request
      // that was addressed to a non-loopback name.
      if (!isTrustedHostHeader(req.headers.host)) {
        sendJson(res, 403, { error: 'Forbidden: unexpected Host header' });
        return;
      }
      if (method !== 'GET' && method !== 'HEAD' && !isTrustedOriginHeader(req.headers.origin)) {
        sendJson(res, 403, { error: 'Forbidden: unexpected Origin header' });
        return;
      }

      if (method === 'GET' && pathname === '/') {
        const isSidebar = url.searchParams.get('view') === 'sidebar';
        const html = renderStudioHtml({ csrfToken: token, isSidebar });
        sendBody(res, 200, 'text/html; charset=utf-8', html, pageHeaders);
        return;
      }

      if (method === 'GET' && pathname === '/engine-core.js') {
        sendBody(res, 200, 'application/javascript; charset=utf-8', readEngine(), { 'Cache-Control': 'no-cache' });
        return;
      }

      if (method === 'GET' && pathname === '/api/config') {
        sendJson(res, 200, {
          config: readConfig(configPath),
          configPath: describeConfigPath(configPath),
          defaults: DEFAULT_CONFIG
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/status') {
        const bridgeStatus = cdpBridge ? cdpBridge.getStatus() : null;
        if (bridgeStatus && bridgeStatus.port) {
          sendJson(res, 200, {
            cdpPort: bridgeStatus.port,
            cdpSource: bridgeStatus.source,
            targetCount: bridgeStatus.connectedTargets,
            managedBridge: true
          });
          return;
        }
        const probe = await probeActiveTargets();
        sendJson(res, 200, {
          cdpPort: probe.port,
          cdpSource: probe.source,
          targetCount: probe.targets.length,
          managedBridge: Boolean(cdpBridge)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/config') {
        const headerToken = String(req.headers['x-sidecar-token'] || '');
        if (!safeTokenEqual(token, headerToken)) {
          sendJson(res, 403, { error: 'Invalid or missing X-Sidecar-Token' });
          return;
        }
        const body = await readJsonBody(req);
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          throw httpError(400, 'Config payload must be a JSON object');
        }
        const { patch, rejected } = sanitizeConfigPatch(body);
        if (Object.keys(patch).length === 0) {
          // Nothing to store: answer with the current config and leave the file (and its watchers) alone.
          sendJson(res, 200, { ok: true, config: readConfig(configPath), rejected });
          return;
        }
        let saved;
        try {
          saved = writeConfig(patch, configPath);
        } catch (cause) {
          throw serverError('Could not save configuration', cause);
        }
        if (cdpBridge) {
          await cdpBridge.broadcastConfig(saved);
        }
        sendJson(res, 200, { ok: true, config: saved, rejected });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      // Errors raised with httpError()/serverError() carry a status and a message written in this file.
      // Anything else is an unexpected failure whose text may hold local paths: the client gets a
      // generic 500 and the detail goes to the log only.
      const known = Boolean(err && err.statusCode);
      const status = known ? err.statusCode : 500;
      if (status >= 500) reportFailure(route, (err && err.cause) || err);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (err && err.closeConnection) {
        // The rest of an oversized upload is not read: say so and end the connection after the reply.
        res.setHeader('Connection', 'close');
      }
      sendJson(res, status, { error: known ? err.message : 'Internal server error' });
    }
  });

  // The bridge attaches to the running app, so it starts only once the port is really ours: a process
  // that cannot bind (EADDRINUSE) ends without ever having touched the app.
  if (cdpBridge) {
    server.once('listening', () => cdpBridge.start());
  }
  server.on('close', () => {
    cdpBridge?.stop();
  });

  return { server, token, cdpBridge };
}

/**
 * Whether Antigravity started this process as a managed sidecar (it hands over the port and the UI token
 * through the environment), as opposed to `npm run studio` in a terminal.
 */
export function isManagedSidecar(env = {}) {
  const present = (name) => String(env[name] ?? '').trim() !== '';
  return present('ANTIGRAVITY_SIDECAR_WEB_PORT') || present('ANTIGRAVITY_SIDECAR_UI_TOKEN');
}

function parsePort(raw, min) {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,5}$/.test(text)) return null;
  const port = Number(text);
  return port >= min && port <= 65535 ? port : null;
}

/**
 * Which port the entrypoint listens on, as a pure function of argv and the environment:
 *   1. ANTIGRAVITY_SIDECAR_WEB_PORT (1-65535): the port Antigravity allocated and will look at.
 *   2. `--port <n>` or `--port=<n>` (0-65535; 0 lets the OS pick a free one).
 *   3. 8791.
 * Nothing unusable is skipped silently: a bad environment value falls through with a `warning`, and
 * a bad --port is an `error` (with `port: null`) instead of a quiet start on 8791.
 */
export function resolveStudioPort({ argv = [], env = {} } = {}) {
  const result = { port: DEFAULT_STANDALONE_PORT, source: 'default', warning: null, error: null };

  const envRaw = String(env.ANTIGRAVITY_SIDECAR_WEB_PORT ?? '').trim();
  if (envRaw) {
    const envPort = parsePort(envRaw, 1);
    if (envPort !== null) return { ...result, port: envPort, source: 'env' };
    result.warning = `ignoring ANTIGRAVITY_SIDECAR_WEB_PORT=${JSON.stringify(envRaw)}: not a port number (1-65535)`;
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i]);
    let raw;
    if (arg === '--port') raw = argv[i + 1] ?? '';
    else if (arg.startsWith('--port=')) raw = arg.slice('--port='.length);
    else continue;
    const flagPort = parsePort(raw, 0);
    if (flagPort === null) {
      return {
        ...result,
        port: null,
        source: 'flag',
        error: `invalid --port value ${JSON.stringify(String(raw))}: expected a number from 0 to 65535`
      };
    }
    return { ...result, port: flagPort, source: 'flag' };
  }
  return result;
}

/** One line for stderr when the server cannot listen (instead of an uncaught-exception stack trace). */
export function describeListenError(err, port) {
  const where = `${LOOPBACK_HOST}:${port}`;
  const code = err && err.code;
  if (code === 'EADDRINUSE') {
    return `cannot listen on ${where}: the port is already in use (EADDRINUSE). Another Studio may be running; choose a different port with --port <n>.`;
  }
  if (code === 'EACCES') {
    return `cannot listen on ${where}: permission denied (EACCES). Choose a different port with --port <n>.`;
  }
  const reason = String((err && (err.code || err.message)) || err).split(/\r?\n/)[0];
  return `cannot listen on ${where}: ${reason}`;
}

/**
 * Stops the server now. server.close() alone waits for every open request, and a request that never
 * completes holds it for up to requestTimeout (300 s): Ctrl+C would appear to hang. All connections are
 * dropped instead. Resolves once the server has closed, also when it was never listening.
 */
export function closeStudioServer(server) {
  return new Promise((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
}

/**
 * What to do when an in-app update replaced modules this process has already loaded. Under Antigravity
 * a non-zero exit makes restart_policy "on-failure" start the new files. Nothing would bring a Studio
 * started in a terminal back, so that one keeps running and says what is needed.
 */
export function createRestartHandler({ managed, stop, logError = (line) => console.error(line) }) {
  return () => {
    if (managed) {
      logError('[sidecar] update installed: exiting so that Antigravity starts the new version');
      stop(1);
      return;
    }
    logError('[sidecar] update installed: restart the Studio to finish loading the new version');
  };
}

/**
 * Whether `argv1` (process.argv[1]) is this module file. Node resolves junctions and symlinks for
 * import.meta.url but not for argv[1], so real paths are compared: with a plain comparison the server
 * started through a linked directory exited with code 0 without listening.
 */
export function isEntryScript(argv1, moduleFile) {
  if (!argv1) return false;
  const canonical = (file) => {
    try {
      return fs.realpathSync.native(file); // also settles letter case on Windows
    } catch {
      return path.resolve(file);
    }
  };
  return canonical(argv1) === canonical(moduleFile);
}

if (isEntryScript(process.argv[1], __filename)) {
  const argv = process.argv.slice(2);
  // stdout stays quiet (see the header); problems go to stderr.
  const { port, warning, error } = resolveStudioPort({ argv, env: process.env });
  if (warning) console.error(`[sidecar] ${warning}`);
  if (error) {
    console.error(`[sidecar] ${error}`);
    process.exit(2);
  }
  const envToken = (process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '').trim();
  const enableCdp = argv.includes('--with-cdp') || process.env.AG_HOLIDAY_FROST_WITH_CDP === '1';
  const managed = isManagedSidecar(process.env);
  let shuttingDown = false;
  const stop = (exitCode) => {
    if (shuttingDown) process.exit(exitCode); // a second Ctrl+C never waits
    shuttingDown = true;
    setTimeout(() => process.exit(exitCode), 2000).unref(); // last resort if closing stalls
    closeStudioServer(server).then(() => process.exit(exitCode)); // 'close' also stops the CDP bridge
  };
  const { server } = createStudioServer({
    authToken: envToken,
    enableCdp,
    embedded: managed,
    onRestartRequested: createRestartHandler({ managed, stop })
  });
  // A failed bind (port taken, not permitted) is one clear line and a non-zero exit, so that
  // restart_policy "on-failure" still applies; the bridge has not been started at this point.
  server.on('error', (err) => {
    console.error(`[sidecar] ${describeListenError(err, port)}`);
    process.exit(1);
  });
  process.on('SIGINT', () => stop(0));
  process.on('SIGTERM', () => stop(0));
  process.on('unhandledRejection', () => {});
  server.listen(port, LOOPBACK_HOST, () => {
    const addr = server.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`[sidecar] listening on ${LOOPBACK_HOST}:${boundPort}`);
  });
}
