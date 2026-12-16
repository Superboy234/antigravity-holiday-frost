import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_CONFIG, THEME_CATALOG, VALID_THEMES, normalizeConfig } from '../src/config.mjs';
import { readConfig, writeConfig, getConfigMtimeSignature } from '../src/config-store.mjs';

test('normalizeConfig clamps ranges and falls back on invalid inputs', () => {
  const cfg = normalizeConfig({
    enabled: 'false',
    theme: 'non-existent',
    surfaceMode: 'neon',
    frostIntensity: 99,
    snowDensity: -5,
    snowpackLevel: 2.5,
    meltCharCount: 3,
    targetScope: 'unknown',
    nativeBehavior: 'hack'
  });

  assert.equal(cfg.enabled, false);
  assert.equal(cfg.theme, DEFAULT_CONFIG.theme);
  assert.equal(cfg.surfaceMode, 'auto');
  assert.equal(cfg.frostIntensity, 1.8);
  assert.equal(cfg.snowDensity, 0.2);
  assert.equal(cfg.snowpackLevel, 1);
  assert.equal(cfg.meltCharCount, 6);
  assert.equal(cfg.targetScope, 'all');
  assert.equal(cfg.nativeBehavior, 'replace');
});

test('all seasonal themes define complete dark and light palettes', () => {
  const requiredKeys = [
    'hazeRgb',
    'hazeAlphaInner',
    'hazeAlphaMid',
    'speckRgb',
    'speckAlphaScale',
    'fernRgb',
    'fernAlphaScale',
    'rimRgb',
    'rimAlpha',
    'flakeRgb',
    'flakeAlphaScale',
    'puffRgb',
    'puffAlphaScale',
    'ridgeTopRgba',
    'ridgeBottomRgba'
  ];

  for (const themeId of VALID_THEMES) {
    const theme = THEME_CATALOG[themeId];
    assert.ok(theme, `Missing theme ${themeId}`);
    for (const mode of ['dark', 'light']) {
      assert.ok(theme[mode], `Missing ${mode} palette on ${themeId}`);
      for (const key of requiredKeys) {
        assert.notEqual(theme[mode][key], undefined, `Missing ${themeId}.${mode}.${key}`);
      }
    }
  }
});

test('config-store persists and reloads normalized config atomically', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-cfg-'));
  const cfgPath = path.join(tmpDir, 'holiday-frost.json');
  try {
    assert.equal(getConfigMtimeSignature(cfgPath), 'missing');
    const initial = readConfig(cfgPath);
    assert.deepEqual(initial, DEFAULT_CONFIG);

    const saved = writeConfig({ theme: 'sakura-drift', snowpackLevel: 0.72 }, cfgPath);
    assert.equal(saved.theme, 'sakura-drift');
    assert.equal(saved.snowpackLevel, 0.72);
    assert.notEqual(getConfigMtimeSignature(cfgPath), 'missing');

    const reloaded = readConfig(cfgPath);
    assert.equal(reloaded.theme, 'sakura-drift');
    assert.equal(reloaded.snowpackLevel, 0.72);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
