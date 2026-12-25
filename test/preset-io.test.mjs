import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESET_SCHEMA_ID,
  MAX_PRESET_BYTES,
  exportPresetJson,
  importPresetJson,
  sanitizeMetaText
} from '../src/preset-io.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;

const CODECS = [
  { name: 'node:src/preset-io.mjs', exportFn: exportPresetJson, importFn: importPresetJson, sanitizeFn: sanitizeMetaText },
  {
    name: 'browser:src/engine-core.js',
    exportFn: CORE.exportPresetJson,
    importFn: CORE.importPresetJson,
    sanitizeFn: CORE.sanitizeMetaText
  }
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

// Per-machine accessibility / scope preferences. A preset is a shared "look": it must never switch off
// someone's reduced-motion protection, and the settings tab has no control to put two of these back.
const PERSONAL_KEYS = ['respectReducedMotion', 'targetScope', 'surfaceMode'];

for (const codec of CODECS) {
  test(`[${codec.name}] a shared preset cannot override accessibility / scope preferences`, () => {
    const hostile = { theme: 'aurora-ice', respectReducedMotion: false, targetScope: 'primary', surfaceMode: 'light' };
    const wrapped = JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 1, settings: hostile });
    const rawBackup = JSON.stringify(hostile);

    for (const text of [wrapped, rawBackup]) {
      const res = codec.importFn(text, { respectReducedMotion: true, targetScope: 'all', surfaceMode: 'auto' });
      assert.equal(res.ok, true, 'presets from older versions that still carry these keys must keep importing');
      assert.equal(res.config.theme, 'aurora-ice');
      assert.equal(res.acceptedCount, 1);
      assert.equal(res.config.respectReducedMotion, true, 'reduced-motion protection must survive an import');
      assert.equal(res.config.targetScope, 'all');
      assert.equal(res.config.surfaceMode, 'auto');
      for (const key of PERSONAL_KEYS) {
        assert.ok(res.ignoredKeys.includes(key), `${key} should be reported as ignored`);
      }
    }

    // The importer's own choice is kept in the other direction too.
    const kept = codec.importFn(
      JSON.stringify({ theme: 'aurora-ice', respectReducedMotion: true, targetScope: 'all', surfaceMode: 'auto' }),
      { respectReducedMotion: false, targetScope: 'primary', surfaceMode: 'dark' }
    );
    assert.equal(kept.ok, true);
    assert.equal(kept.config.respectReducedMotion, false);
    assert.equal(kept.config.targetScope, 'primary');
    assert.equal(kept.config.surfaceMode, 'dark');

    // Junk in a key that is no longer read does not block the rest of the preset ...
    const junk = codec.importFn('{"theme":"aurora-ice","surfaceMode":"neon","respectReducedMotion":"no","targetScope":7}');
    assert.equal(junk.ok, true);
    assert.equal(junk.config.theme, 'aurora-ice');
    // ... and a preset holding nothing but these keys has nothing to import.
    assert.equal(codec.importFn('{"respectReducedMotion":false,"targetScope":"primary","surfaceMode":"light"}').ok, false);
  });

  test(`[${codec.name}] exported presets do not carry accessibility / scope preferences`, () => {
    const settings = JSON.parse(
      codec.exportFn({ theme: 'aurora-ice', respectReducedMotion: false, targetScope: 'primary', surfaceMode: 'light' })
    ).settings;
    for (const key of PERSONAL_KEYS) {
      assert.equal(Object.hasOwn(settings, key), false, `export must not contain ${key}`);
    }
    assert.equal(settings.theme, 'aurora-ice');
    assert.equal(Object.keys(settings).length, 35);

    // What is exported is exactly what an import takes back.
    const back = codec.importFn(codec.exportFn({ theme: 'aurora-ice', fallSpeed: 1.7 }));
    assert.equal(back.ok, true);
    assert.deepEqual(back.ignoredKeys, []);
    assert.equal(back.acceptedCount, 35);
  });
}

// With nativeBehavior "yield" (the default) the runtime hides the plugin wherever the official Seasonal
// Touches overlay is visible. Every control in the settings tab that leaves the official look therefore also
// switches to "replace"; an imported custom look has to do the same or it reports success and stays invisible.
for (const codec of CODECS) {
  test(`[${codec.name}] importing a custom look without nativeBehavior takes over from the native overlay`, () => {
    const customLooks = [
      '{"theme":"sakura-drift"}',
      '{"theme":"winter-frost","customColorEnabled":true,"primaryColor":"#FF0000"}',
      '{"cornerStyle":"soft-glow"}',
      '{"cornerLayout":"all-corners"}',
      '{"particleShape":"heart"}',
      '{"ridgeStyle":"none"}',
      '{"hatPosition":"right"}',
      '{"hatColorMode":"theme"}',
      JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 1, settings: { theme: 'aurora-ice', snowDensity: 1.2 } })
    ];
    for (const text of customLooks) {
      const res = codec.importFn(text);
      assert.equal(res.ok, true, text);
      assert.equal(res.config.nativeBehavior, 'replace', `custom look should take over: ${text}`);
    }

    // The master switch is the user's: an import never turns the effect back on.
    const whileOff = codec.importFn('{"theme":"sakura-drift"}', { enabled: false });
    assert.equal(whileOff.ok, true);
    assert.equal(whileOff.config.nativeBehavior, 'replace');
    assert.equal(whileOff.config.enabled, false);
  });

  test(`[${codec.name}] import keeps "yield" for the official look, unrelated settings and an explicit choice`, () => {
    const officialLooks = [
      '{"theme":"winter-frost","typingMelt":false}',
      '{"theme":"santa-hat","hatEnabled":true,"hatPartyBurst":true}',
      '{"snowDensity":1.2,"fallSpeed":1.4}',
      '{"customColorEnabled":false,"cornerStyle":"frost-ferns","cornerLayout":"diagonal","particleShape":"auto","ridgeStyle":"snow-ridge"}',
      '{"primaryColor":"#FF0000"}'
    ];
    for (const text of officialLooks) {
      const res = codec.importFn(text);
      assert.equal(res.ok, true, text);
      assert.equal(res.config.nativeBehavior, 'yield', `official look should keep yielding: ${text}`);
    }

    // A preset that says what it wants is taken at its word.
    const explicit = codec.importFn('{"theme":"sakura-drift","nativeBehavior":"yield"}');
    assert.equal(explicit.ok, true);
    assert.equal(explicit.config.nativeBehavior, 'yield');

    // Only "yield" is promoted; "coexist" is a deliberate setting.
    const coexistBase = codec.importFn('{"theme":"sakura-drift"}', { nativeBehavior: 'coexist' });
    assert.equal(coexistBase.ok, true);
    assert.equal(coexistBase.config.nativeBehavior, 'coexist');

    // Someone who chose "yield" on a custom look keeps it when the preset does not touch the look.
    const deliberate = codec.importFn('{"snowDensity":1.2,"typingPuffs":false}', { theme: 'sakura-drift', nativeBehavior: 'yield' });
    assert.equal(deliberate.ok, true);
    assert.equal(deliberate.config.theme, 'sakura-drift');
    assert.equal(deliberate.config.nativeBehavior, 'yield');
  });
}

// Text taken from a preset file ends up in the import notice of the settings tab. It is rendered as plain
// text, so this is not about markup: it is about length, line breaks and invisible / direction-changing characters.
for (const codec of CODECS) {
  const wrap = (extra) => JSON.stringify({ $schema: PRESET_SCHEMA_ID, settings: { theme: 'winter-frost' }, ...extra });

  test(`[${codec.name}] the version error never echoes long, multi-line or free-form preset text`, () => {
    const resLong = codec.importFn(wrap({ formatVersion: 'A'.repeat(15000) }));
    assert.equal(resLong.ok, false);
    assert.ok(resLong.error.length < 100, `error text is ${resLong.error.length} chars long`);

    const spoofText = '1）\n\n已安全導入 32 項設定 · 官方設定檔';
    const resSpoof = codec.importFn(wrap({ formatVersion: spoofText }));
    assert.equal(resSpoof.ok, false);
    assert.equal(/[\r\n]/.test(resSpoof.error), false, 'error text must stay on one line');
    assert.equal(resSpoof.error.includes('已安全導入'), false, 'preset-supplied sentences must not appear in the notice');
    assert.ok(resSpoof.error.length < 100);

    // JSON literals for other versions nobody should see echoed: bidi override, markup, wrong types, Infinity.
    for (const literal of ['"\\u202E1"', '"2 "', '"<b>2</b>"', '""', '{}', 'null', 'true', '1e999']) {
      const res = codec.importFn(`{"$schema":"${PRESET_SCHEMA_ID}","formatVersion":${literal},"settings":{"theme":"winter-frost"}}`);
      assert.equal(res.ok, false, literal);
      assert.match(res.error, /^[^\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069<>]{1,99}$/u, literal);
    }
    assert.equal(codec.importFn(wrap({})).ok, false, 'a wrapped preset without formatVersion is still rejected');

    // An ordinary unsupported version is still named, so the user can tell it is a newer file.
    assert.ok(codec.importFn(wrap({ formatVersion: 2 })).error.includes('formatVersion=2'));
    assert.ok(codec.importFn(wrap({ formatVersion: '1.1-beta' })).error.includes('formatVersion=1.1-beta'));
  });

  test(`[${codec.name}] meta.name drops invisible / bidi / control characters and is never cut mid-character`, () => {
    const res = codec.importFn(wrap({ formatVersion: 1, meta: { name: '\u202Eab\u2066c\u200B\u0085\u2069\uFEFF\u00AD\u{E0041}\u2028' } }));
    assert.equal(res.ok, true);
    assert.equal(res.meta.name, 'abc');

    // Truncation counts characters (code points) and never leaves half of a surrogate pair behind.
    const cut = codec.sanitizeFn('x'.repeat(47) + '\u{1F600}' + 'tail', 48);
    assert.equal(cut, 'x'.repeat(47) + '\u{1F600}');
    assert.equal(cut.isWellFormed(), true);
    assert.equal(codec.sanitizeFn('\u{1F600}'.repeat(60)), '\u{1F600}'.repeat(48));

    // A lone surrogate that arrives as a JSON escape is dropped instead of being shown as a replacement box.
    const lone = codec.importFn(wrap({ formatVersion: 1 }).replace('"settings"', '"meta":{"name":"Snow\\ud83d Night\\udc00"},"settings"'));
    assert.equal(lone.ok, true);
    assert.equal(lone.meta.name, 'Snow Night');

    // Ordinary names, including CJK and emoji, are untouched apart from trimming and the HTML-special strip.
    assert.equal(codec.sanitizeFn('  Winter Aurora 冬日極光 \u2744\uFE0F  '), 'Winter Aurora 冬日極光 \u2744\uFE0F');
    assert.equal(codec.sanitizeFn('Sakura <script>x</script> "Mix"'), 'Sakura scriptx/script Mix');
    assert.equal(codec.sanitizeFn(42), '');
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

// The preset codec is written out twice as well (src/preset-io.mjs and the tail of src/engine-core.js).
// These two tests fail as soon as one copy gets a key, option value, range or rule the other lacks.
test('Node and browser preset codecs export the same document', () => {
  const configs = [
    {},
    { theme: 'sakura-drift', customColorEnabled: true, colorMode: 'gradient', primaryColor: '#f08', fallSpeed: 1.23456 },
    { enabled: false, nativeBehavior: 'coexist', targetScope: 'primary', surfaceMode: 'light', respectReducedMotion: false },
    { theme: 'no-such-theme', snowDensity: null, meltCharCount: 79.5, ridgeStyle: 'none', particleShape: 'ember' }
  ];
  for (const cfg of configs) {
    for (const meta of [undefined, {}, { name: 'Aurora <b>Mix</b> 極光' }, { name: 42 }]) {
      const fromNode = JSON.parse(exportPresetJson(cfg, meta));
      const fromBrowser = JSON.parse(CORE.exportPresetJson(cfg, meta));
      assert.match(fromNode.exportedAt, /^\d{4}-\d\d-\d\dT/);
      assert.match(fromBrowser.exportedAt, /^\d{4}-\d\d-\d\dT/);
      delete fromNode.exportedAt;
      delete fromBrowser.exportedAt;
      // Compared as text so that the order of the exported settings is pinned too.
      assert.equal(JSON.stringify(fromBrowser), JSON.stringify(fromNode), `export diverged for ${JSON.stringify(cfg)}`);
    }
  }
});

/** A valid one-key preset padded with ASCII to exactly `bytes` bytes. */
function sizedPreset(bytes) {
  const shell = '{"theme":"aurora-ice","pad":""}';
  return shell.replace('""}', `"${'A'.repeat(bytes - shell.length)}"}`);
}

test('Node and browser preset codecs accept, reject and merge every input alike', () => {
  const settingKeys = [...Object.keys(CORE.DEFAULT_CONFIG), 'command', 'settings', 'meta'];
  const probes = [
    true,
    false,
    'true',
    null,
    // Numbers on both sides of every range bound (0, 0.1, 0.2, 0.5, 1, 1.8, 2, 2.5, 6, 80, 360).
    -1,
    -0.01,
    0,
    0.005,
    0.09,
    0.1,
    0.19,
    0.2,
    0.49,
    0.5,
    1,
    1.01,
    1.5,
    1.8,
    1.81,
    2,
    2.01,
    2.5,
    2.51,
    5.9,
    6,
    24.5,
    80,
    80.5,
    360,
    360.5,
    999,
    '1',
    'winter-frost',
    'aurora-ice',
    'auto',
    'dark',
    'primary',
    'all',
    'yield',
    'replace',
    'coexist',
    'solid',
    'gradient',
    'linear',
    'rainbow',
    'soft-glow',
    'all-corners',
    'heart',
    'soft-mist',
    'none',
    '#abc',
    '#AABBCC',
    ' #a1b2c3 ',
    '#12345G',
    [],
    {}
  ];

  const corpus = [
    '',
    ' ',
    '{}',
    'null',
    '[]',
    '"theme"',
    '{"theme":"aurora-ice",}',
    '\uFEFF{"theme":"aurora-ice"}',
    '{"theme":"aurora-ice\u0000"}',
    '{"__proto__":{"x":1},"theme":"aurora-ice"}',
    // Size limit: exactly at the limit, one byte over, and multi-byte text that is short in UTF-16 units only.
    sizedPreset(MAX_PRESET_BYTES),
    sizedPreset(MAX_PRESET_BYTES + 1),
    '{"theme":"aurora-ice","pad":"' + '雪'.repeat(6000) + '"}',
    // Nesting limit: deepest accepted shape and one level more.
    '{"theme":"aurora-ice","a":{"b":{"c":{"d":1}}}}',
    '{"theme":"aurora-ice","a":{"b":{"c":{"d":{"e":1}}}}}',
    '{"theme":"aurora-ice","list":[1,2]}',
    // Key-count limit: 64 keys in total and 65.
    JSON.stringify({ theme: 'aurora-ice', ...Object.fromEntries(Array.from({ length: 63 }, (_, i) => [`k${i}`, i])) }),
    JSON.stringify({ theme: 'aurora-ice', ...Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`k${i}`, i])) }),
    JSON.stringify({ $schema: 'something/else', formatVersion: 1, settings: { theme: 'aurora-ice' } }),
    JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 2, settings: { theme: 'aurora-ice' } }),
    JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: '1', settings: { theme: 'aurora-ice' } }),
    JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 1 }),
    JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 1, settings: [] }),
    JSON.stringify({ settings: { theme: 'aurora-ice' } }),
    JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 1, meta: 'x', settings: { theme: 'aurora-ice' } }),
    JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 1, meta: { name: 7 }, settings: { theme: 'aurora-ice' } }),
    JSON.stringify({
      $schema: PRESET_SCHEMA_ID,
      formatVersion: 1,
      meta: { name: '  <i>Night</i> "Glow" \u202Egnp.exe\u2066 ' + 'x'.repeat(60) + '\u{1F600}' },
      settings: { theme: 'aurora-ice' }
    })
  ];
  for (const key of settingKeys) {
    for (const probe of probes) {
      corpus.push(JSON.stringify({ [key]: probe }));
      corpus.push(JSON.stringify({ [key]: probe, theme: 'sakura-drift' }));
      corpus.push(JSON.stringify({ $schema: PRESET_SCHEMA_ID, formatVersion: 1, settings: { [key]: probe, snowEnabled: false } }));
    }
  }
  for (const exportFn of [exportPresetJson, CORE.exportPresetJson]) {
    corpus.push(exportFn({ theme: 'halloween-mist', customColorEnabled: true, nativeBehavior: 'replace', enabled: false }));
  }

  const bases = [
    undefined,
    { enabled: false, nativeBehavior: 'coexist', targetScope: 'primary', respectReducedMotion: false, injectSettingsPanel: false },
    { theme: 'solstice-gold', customColorEnabled: true, cornerStyle: 'minimal-rim', nativeBehavior: 'replace' }
  ];

  let accepted = 0;
  for (const text of corpus) {
    for (const base of bases) {
      const label = `${text.length > 160 ? `${text.slice(0, 160)}...` : text} on base ${JSON.stringify(base)}`;
      const fromNode = base === undefined ? importPresetJson(text) : importPresetJson(text, base);
      const fromBrowser = base === undefined ? CORE.importPresetJson(text) : CORE.importPresetJson(text, base);
      assert.equal(fromBrowser.ok, fromNode.ok, `accept/reject diverged for ${label}`);
      if (!fromNode.ok) {
        // The wording of the two error texts may differ; both must give one.
        assert.equal(typeof fromNode.error, 'string');
        assert.equal(typeof fromBrowser.error, 'string');
        continue;
      }
      accepted++;
      assert.deepStrictEqual(
        {
          config: fromBrowser.config,
          meta: fromBrowser.meta,
          ignoredKeys: fromBrowser.ignoredKeys,
          acceptedCount: fromBrowser.acceptedCount
        },
        {
          config: fromNode.config,
          meta: fromNode.meta,
          ignoredKeys: fromNode.ignoredKeys,
          acceptedCount: fromNode.acceptedCount
        },
        `result diverged for ${label}`
      );
    }
  }
  assert.ok(accepted > 500, `corpus should contain plenty of accepted presets, got ${accepted}`);
});
