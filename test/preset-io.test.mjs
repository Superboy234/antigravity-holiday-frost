import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESET_SCHEMA_ID,
  MAX_PRESET_BYTES,
  exportPresetJson,
  importPresetJson
} from '../src/preset-io.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;

const CODECS = [
  { name: 'node:src/preset-io.mjs', exportFn: exportPresetJson, importFn: importPresetJson },
  { name: 'browser:src/engine-core.js', exportFn: CORE.exportPresetJson, importFn: CORE.importPresetJson }
];

for (const codec of CODECS) {
  test(`[${codec.name}] round-trips custom RGB, gradient, styles, and speed cleanly`, () => {
    const exported = codec.exportFn(
      {
        theme: 'sakura-drift',
        customColorEnabled: true,
        colorMode: 'gradient',
        primaryColor: '#ff4488',
        secondaryColor: '#66ccff',
        accentColor: '#ffee88',
        gradientType: 'rainbow',
        gradientAngle: 210,
        gradientShiftSpeed: 1.25,
        cornerStyle: 'sparkle-burst',
        cornerLayout: 'all-corners',
        particleShape: 'heart',
        ridgeStyle: 'soft-mist',
        fallSpeed: 1.7,
        windSway: 1.4,
        particleScale: 1.2
      },
      { name: 'Sakura <script>x</script> Mix' }
    );

    const parsed = JSON.parse(exported);
    assert.equal(parsed.$schema, PRESET_SCHEMA_ID);
    assert.equal(parsed.meta.name.includes('<'), false);
    assert.equal(parsed.meta.name.includes('>'), false);

    const imported = codec.importFn(exported);
    assert.equal(imported.ok, true);
    assert.equal(imported.config.theme, 'sakura-drift');
    assert.equal(imported.config.customColorEnabled, true);
    assert.equal(imported.config.colorMode, 'gradient');
    assert.equal(imported.config.primaryColor, '#FF4488');
    assert.equal(imported.config.gradientType, 'rainbow');
    assert.equal(imported.config.cornerLayout, 'all-corners');
    assert.equal(imported.config.particleShape, 'heart');
    assert.equal(imported.config.fallSpeed, 1.7);
  });

  test(`[${codec.name}] blocks prototype pollution payloads`, () => {
    const payloads = [
      '{"__proto__":{"polluted":true},"theme":"winter-frost"}',
      `{"$schema":"${PRESET_SCHEMA_ID}","formatVersion":1,"settings":{"__proto__":{"isAdmin":true},"theme":"winter-frost"}}`,
      `{"$schema":"${PRESET_SCHEMA_ID}","formatVersion":1,"settings":{"constructor":{"prototype":{"polluted":1}}}}`
    ];
    for (const p of payloads) {
      const res = codec.importFn(p);
      assert.equal(res.ok, false, `Should reject prototype pollution: ${p}`);
      assert.equal(({}).polluted, undefined);
      assert.equal(({}).isAdmin, undefined);
    }
  });

  test(`[${codec.name}] blocks CSS injection, XSS, and RCE payloads in fields`, () => {
    const badColor = JSON.stringify({
      $schema: PRESET_SCHEMA_ID,
      formatVersion: 1,
      settings: { primaryColor: '#112233; } body { background: url(javascript:alert(1)) }' }
    });
    assert.equal(codec.importFn(badColor).ok, false);

    const badTheme = JSON.stringify({
      $schema: PRESET_SCHEMA_ID,
      formatVersion: 1,
      settings: { theme: '<script>alert(1)</script>' }
    });
    assert.equal(codec.importFn(badTheme).ok, false);

    const badNumber = JSON.stringify({
      $schema: PRESET_SCHEMA_ID,
      formatVersion: 1,
      settings: { fallSpeed: 99999 }
    });
    assert.equal(codec.importFn(badNumber).ok, false);
  });

  test(`[${codec.name}] strips unknown RCE-like keys and protects runtime-only keys`, () => {
    const sneaky = JSON.stringify({
      $schema: PRESET_SCHEMA_ID,
      formatVersion: 1,
      settings: {
        theme: 'winter-frost',
        command: 'calc.exe',
        exec: "$(whoami)",
        scriptUrl: 'https://evil.example/pwn.js',
        injectSettingsPanel: false
      }
    });
    const res = codec.importFn(sneaky);
    assert.equal(res.ok, true);
    assert.equal(res.config.injectSettingsPanel, true, 'Must not let preset lock out settings panel');
    assert.equal('command' in res.config, false);
    assert.equal('exec' in res.config, false);
    assert.equal('scriptUrl' in res.config, false);
    assert.ok(res.ignoredKeys.includes('command'));
    assert.ok(res.ignoredKeys.includes('injectSettingsPanel'));
  });

  test(`[${codec.name}] blocks oversized payloads, NUL bytes, arrays, and deep nesting DoS`, () => {
    const huge = '{"theme":"winter-frost","pad":"' + 'A'.repeat(MAX_PRESET_BYTES + 200) + '"}';
    assert.equal(codec.importFn(huge).ok, false);

    const withNul = '{"theme":"winter-frost\u0000"}';
    assert.equal(codec.importFn(withNul).ok, false);

    const arrRoot = '[{"theme":"winter-frost"}]';
    assert.equal(codec.importFn(arrRoot).ok, false);

    const deep = '{"a":{"b":{"c":{"d":{"e":{"f":1}}}}}}';
    assert.equal(codec.importFn(deep).ok, false);
  });
}

test('Node and browser preset importers return identical configs for the same preset text', () => {
  // The renderer keeps what the browser codec returns while the daemon persists what the Node side normalises,
  // so any difference here means the picture on screen drifts from the file on disk until the next restart.
  const presets = [
    '{"fallSpeed":1.23456,"frostIntensity":0.3349,"snowpackLevel":0.005}',
    '{"snowpackLevel":-0,"windSway":2.4999,"gradientShiftSpeed":1.001,"gradientAngle":-0}',
    '{"theme":"sakura-drift","particleScale":0.5049,"snowDensity":1.995,"meltCharCount":23.5}'
  ];
  for (const text of presets) {
    const fromNode = importPresetJson(text);
    const fromBrowser = CORE.importPresetJson(text);
    assert.equal(fromNode.ok, true);
    assert.equal(fromBrowser.ok, true);
    assert.deepStrictEqual(fromBrowser.config, fromNode.config, `diverged for ${text}`);
  }
});
