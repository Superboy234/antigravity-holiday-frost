/**
 * Persistent JSON store for Antigravity Holiday Frost.
 * Defaults to ~/.gemini/antigravity/holiday-frost.json so the CDP injector
 * and the official Sidecar Studio share one hot-reloaded configuration file.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_CONFIG, normalizeConfig } from './config.mjs';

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
 * `bytes` is what was on disk (null when nothing could be read).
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
    return { status: 'ok', config: normalizeConfig(parsed), bytes, error: null };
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

export function writeConfig(partialOrFull, configPath = resolveConfigPath()) {
  const current = readConfig(configPath);
  const merged = normalizeConfig({ ...current, ...(partialOrFull || {}) });
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, configPath);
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
