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

export function readConfig(configPath = resolveConfigPath()) {
  try {
    if (!fs.existsSync(configPath)) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = fs.readFileSync(configPath, 'utf8');
    const cleaned = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    return normalizeConfig(JSON.parse(cleaned));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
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
