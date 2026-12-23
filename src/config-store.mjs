/**
 * Persistent JSON store for Antigravity Holiday Frost.
 * Defaults to ~/.gemini/antigravity/holiday-frost.json so the CDP injector
 * and the official Sidecar Studio share one hot-reloaded configuration file.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CONFIG_VERSION, DEFAULT_CONFIG, normalizeConfig } from './config.mjs';

export function resolveConfigPath(overridePath = '') {
  if (overridePath && typeof overridePath === 'string') {
    return path.resolve(overridePath);
  }
  const envPath = (process.env.AG_HOLIDAY_FROST_CONFIG || '').trim();
  if (envPath) {
    return path.resolve(envPath);
  }
  return path.join(os.homedir(), '.gemini', 'antigravity', 'holiday-frost.json');
}

/**
 * Read the file once and classify the outcome. Never throws.
 * `bytes` is what was on disk (null when nothing could be read), `raw` the parsed object (only with 'ok').
 */
function loadConfigFile(configPath) {
  let bytes;
  try {
    bytes = fs.readFileSync(configPath);
  } catch (error) {
    // ENOTDIR: a parent of the path is a file, so the config file cannot exist either.
    const missing = error?.code === 'ENOENT' || error?.code === 'ENOTDIR';
    return {
      status: missing ? 'missing' : 'unreadable',
      config: { ...DEFAULT_CONFIG },
      bytes: null,
      error: missing ? null : error
    };
  }
  try {
    const text = bytes.toString('utf8');
    const parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new TypeError('The config file does not hold a JSON object');
    }
    return { status: 'ok', config: normalizeConfig(parsed), raw: parsed, bytes, error: null };
  } catch (error) {
    return { status: 'corrupt', config: { ...DEFAULT_CONFIG }, bytes, error };
  }
}

/**
 * Read the config and say how that went. Never throws. Returns `{ config, status, error }`:
 *   'ok'         - the file holds a JSON object; `config` is its normalised content.
 *   'missing'    - there is no file (first run, or deleted to reset); `config` is the defaults.
 *   'corrupt'    - the file exists but is not a JSON object: syntax error, half-written, wrong encoding ...
 *   'unreadable' - the file exists but could not be read: locked by another program, a directory, no permission.
 * For 'corrupt' and 'unreadable' `config` is the defaults as well and `error` holds the cause (its message can
 * quote the path or a piece of the file, so log it rather than send it to a web client). A caller that keeps a
 * last known good config should keep it in these two cases instead of adopting the defaults.
 */
export function readConfigDetailed(configPath = resolveConfigPath()) {
  const { config, status, error } = loadConfigFile(configPath);
  return { config, status, error };
}

/** The normalised config, or the defaults when the file is missing, damaged or unreadable. Never throws. */
export function readConfig(configPath = resolveConfigPath()) {
  return loadConfigFile(configPath).config;
}

// On Windows a rename onto the config file fails with EPERM (sometimes EBUSY / EACCES) for as long as any
// other process has that file open: the daemon or the Studio re-reading it, antivirus, a search indexer.
// Such handles usually live for milliseconds, so the save waits and tries again. writeConfig is synchronous
// and blocks its caller's event loop while it waits, hence the small budget; and when a save has used up
// the whole budget (read-only file, a program keeping the file open) the saves that follow do not wait
// again until the cool-down is over or a save succeeds: a slider drag sends dozens of saves per second.
const LOCK_ERROR_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const LOCK_RETRY_BUDGET_MS = 250;
const LOCK_RETRY_STEP_MS = 15; // waits grow by this much: 15, 30, 45 ... ms
const LOCK_COOLDOWN_MS = 2000;
const lockCooldownUntil = new Map(); // configPath -> performance.now() until which saves do not wait
const sleepCell = new Int32Array(new SharedArrayBuffer(4));

function isLockError(err) {
  return LOCK_ERROR_CODES.has(err?.code);
}

/**
 * Run `operation`; while it fails with a lock error, wait and repeat until `budget.ms` has been spent waiting.
 * Only the waits count: a slow disk or virus scan must not eat the retries.
 */
function retryWhileLocked(operation, budget) {
  for (let attempt = 1; ; attempt++) {
    try {
      return operation();
    } catch (err) {
      if (!isLockError(err) || budget.ms <= 0) throw err;
      const wait = Math.min(budget.ms, LOCK_RETRY_STEP_MS * attempt);
      budget.ms -= wait;
      Atomics.wait(sleepCell, 0, 0, wait);
    }
  }
}

function removeQuietly(filePath) {
  try {
    fs.rmSync(filePath, { force: true });
  } catch {}
}

/**
 * Keep the bytes of a damaged config file that is about to be replaced, as `<config>.corrupt-<time>.bak`.
 * Best effort: a backup that cannot be written must not block the save. Returns its path, or '' without one.
 */
function backUpDamagedFile(configPath, bytes) {
  if (bytes.length === 0) return '';
  const backupPath = `${configPath}.corrupt-${Date.now()}.bak`;
  try {
    fs.writeFileSync(backupPath, bytes);
    return backupPath;
  } catch {
    removeQuietly(backupPath);
    return '';
  }
}

/** The stored config as the base of a save. Throws when there is a file but it cannot be read. */
function loadConfigForSave(configPath) {
  const stored = loadConfigFile(configPath);
  // Its settings are unknown, not absent: merging onto the defaults would wipe a healthy file.
  if (stored.status === 'unreadable') throw stored.error;
  return stored;
}

const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * What goes on disk: the normalised config plus whatever a newer release has stored in the same file. An older
 * copy of the plugin (sidecar, second checkout) may share it and must not delete settings it does not know.
 * `raw` is the stored object, so unknown keys passed in by a caller never get here.
 */
function withNewerSettings(config, raw = {}) {
  const out = { ...config };
  for (const key of Object.keys(raw)) {
    if (!Object.hasOwn(config, key) && !PROTOTYPE_KEYS.has(key)) out[key] = raw[key];
  }
  if (Number.isSafeInteger(raw.version) && raw.version > CONFIG_VERSION) out.version = raw.version;
  return out;
}

/**
 * Merge `partialOrFull` onto the stored config and save the result atomically (temp file + rename).
 * Returns the normalised config; the file additionally keeps the keys and version stamp of a newer release.
 * Throws the underlying fs error (with its `code`) when the file could not be read or replaced; the previous
 * file is then left as it was and no temp file remains.
 * A damaged file is replaced as well (the merge then starts from the defaults), after its bytes were copied to
 * a `.corrupt-<time>.bak` file next to it.
 */
export function writeConfig(partialOrFull, configPath = resolveConfigPath()) {
  const coolingDown = performance.now() < (lockCooldownUntil.get(configPath) ?? 0);
  const budget = { ms: coolingDown ? 0 : LOCK_RETRY_BUDGET_MS };
  const tmpPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
  let backupPath = '';
  let merged;
  try {
    const stored = retryWhileLocked(() => loadConfigForSave(configPath), budget);
    merged = normalizeConfig({ ...stored.config, ...(partialOrFull || {}) });
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(tmpPath, JSON.stringify(withNewerSettings(merged, stored.raw), null, 2) + '\n', 'utf8');
    if (stored.status === 'corrupt') backupPath = backUpDamagedFile(configPath, stored.bytes);
    retryWhileLocked(() => fs.renameSync(tmpPath, configPath), budget);
  } catch (err) {
    removeQuietly(tmpPath);
    if (backupPath) removeQuietly(backupPath); // the damaged original is still in place
    if (isLockError(err)) lockCooldownUntil.set(configPath, performance.now() + LOCK_COOLDOWN_MS);
    throw err;
  }
  lockCooldownUntil.delete(configPath);
  return merged;
}

export function getConfigMtimeSignature(configPath = resolveConfigPath()) {
  try {
    const stat = fs.statSync(configPath, { throwIfNoEntry: false });
    if (!stat) return 'missing';
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return 'missing';
  }
}
