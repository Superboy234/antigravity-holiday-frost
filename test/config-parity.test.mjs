/**
 * Parity between the two hand-maintained copies of the configuration model:
 *   Node side    - src/config.mjs      (daemon, Studio server, installer)
 *   Browser side - src/engine-core.js  (injected renderer bundle, userscript, Studio page)
 *
 * engine-core.js has to stay a single dependency-free script, so defaults, theme palettes, option
 * lists, clamp bounds and the normaliser are written out twice. Whoever changes one copy and forgets
 * the other turns this file red.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inspect } from 'node:util';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, THEME_CATALOG, VALID_THEMES, normalizeConfig } from '../src/config.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;
const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG);

/** Same keys in the same order, and Object.is-equal values (so 0 vs -0 and array-vs-string count). */
function describeDifference(fromBrowser, fromNode) {
  const browserKeys = Object.keys(fromBrowser);
  const nodeKeys = Object.keys(fromNode);
  if (browserKeys.join() !== nodeKeys.join()) {
    return `key lists differ: browser [${browserKeys.join()}] vs node [${nodeKeys.join()}]`;
  }
  const diffs = [];
  for (const key of nodeKeys) {
    if (!Object.is(fromBrowser[key], fromNode[key])) {
      diffs.push(`${key}: browser ${inspect(fromBrowser[key])} vs node ${inspect(fromNode[key])}`);
    }
  }
  return diffs.join('; ');
}

function assertSameNormalization(raw) {
  const difference = describeDifference(CORE.normalizeConfig(raw), normalizeConfig(raw));
  if (difference) assert.fail(`normalizeConfig(${inspect(raw, { breakLength: Infinity })}) diverges -> ${difference}`);
}

/**
 * Every short quoted word in a source file. This is how the test learns each side's vocabulary
 * (theme ids, corner styles, particle shapes ...) without the option lists being exported: a value
 * that only one normaliser accepts is then found by probing every key with every word.
 */
function quotedWords(relativePath) {
  const text = fs.readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
  return [...text.matchAll(/'([A-Za-z][A-Za-z0-9-]{1,31})'/g)].map((match) => match[1]);
}

const WORD_PROBES = [...new Set([...quotedWords('../src/config.mjs'), ...quotedWords('../src/engine-core.js')])];

const JUNK_PROBES = [
  undefined,
  null,
  true,
  false,
  'true',
  'false',
  'TRUE',
  '',
  ' ',
  '0',
  '1',
  '1.5',
  ' 2 ',
  '1e1',
  '0x10',
  '-0',
  'abc',
  'NaN',
  'Infinity',
  [],
  [1],
  ['aurora-ice'],
  ['true'],
  {},
  { valueOf: () => 1 },
  1n,
  Symbol('probe'),
  () => 1
];

const NUMBER_PROBES = [
  // -1 ... 5 in 0.05 steps: every fractional range and its bounds.
  ...Array.from({ length: 121 }, (_, i) => Number((-1 + i * 0.05).toFixed(2))),
  // 5 ... 405 in 0.5 steps: the integer-rounded keys (meltCharCount, gradientAngle) and far out of range.
  ...Array.from({ length: 801 }, (_, i) => 5 + i / 2),
  -0,
  0.004,
  0.005,
  0.015,
  0.3349,
  1.005,
  1.23456,
  1.999,
  2.4999,
  Number.EPSILON,
  Number.MIN_VALUE,
  Number.MAX_VALUE,
  1e9,
  -1e9,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY
];

const COLOR_PROBES = ['#abc', '#ABC', '#aabbcc', '#AABBCC', ' #a1b2c3 ', '#AABBCCDD', '#12345', '#ggg', 'aabbcc', 'red', 'rgb(1,2,3)'];

test('DEFAULT_CONFIG is identical on the Node and browser side', () => {
  assert.deepStrictEqual({ ...CORE.DEFAULT_CONFIG }, { ...DEFAULT_CONFIG });
  assert.deepStrictEqual(Object.keys(CORE.DEFAULT_CONFIG), CONFIG_KEYS, 'key order decides the layout of saved files');

  // The defaults are a fixed point of both normalisers (this also pins the "version" each one stamps).
  assert.deepStrictEqual(normalizeConfig(DEFAULT_CONFIG), { ...DEFAULT_CONFIG });
  assert.deepStrictEqual(CORE.normalizeConfig(CORE.DEFAULT_CONFIG), { ...DEFAULT_CONFIG });
  assert.deepStrictEqual(normalizeConfig(), { ...DEFAULT_CONFIG });
  assert.deepStrictEqual(CORE.normalizeConfig(), { ...DEFAULT_CONFIG });
});

test('the theme catalogue (ids, labels, palettes) is identical on the Node and browser side', () => {
  assert.deepStrictEqual(Object.keys(CORE.THEMES), [...VALID_THEMES], 'theme ids and their order');
  assert.deepStrictEqual(Object.keys(THEME_CATALOG), [...VALID_THEMES]);
  for (const themeId of VALID_THEMES) {
    assert.deepStrictEqual(CORE.THEMES[themeId], THEME_CATALOG[themeId], `theme "${themeId}" differs`);
  }
  // Same serialisation as well, i.e. the same property order inside every palette.
  assert.equal(JSON.stringify(CORE.THEMES), JSON.stringify(THEME_CATALOG));
});

test('both normalisers accept exactly the same option values for every key', () => {
  assert.ok(WORD_PROBES.length > 50, 'vocabulary extraction found too few words to be meaningful');
  for (const themeId of VALID_THEMES) {
    assert.ok(WORD_PROBES.includes(themeId), `vocabulary is missing theme id "${themeId}"`);
  }
  for (const key of CONFIG_KEYS) {
    for (const word of WORD_PROBES) assertSameNormalization({ [key]: word });
  }
});

test('both normalisers clamp, round and reject the same numbers, colours and junk for every key', () => {
  for (const key of CONFIG_KEYS) {
    for (const probe of [...JUNK_PROBES, ...NUMBER_PROBES, ...COLOR_PROBES]) assertSameNormalization({ [key]: probe });
  }
});

test('both normalisers agree on whole configs and on non-object input', () => {
  for (const raw of [undefined, null, 'winter-frost', 42, true, [], [{ theme: 'aurora-ice' }], () => ({}), new Map([['theme', 'aurora-ice']])]) {
    assertSameNormalization(raw);
  }

  const everyJunk = [...JUNK_PROBES, ...COLOR_PROBES, 0.3349, 1.005, 23.5, 999, -999];
  for (const probe of everyJunk) {
    assertSameNormalization(Object.fromEntries(CONFIG_KEYS.map((key) => [key, probe])));
  }

  for (const themeId of VALID_THEMES) {
    assertSameNormalization({
      ...DEFAULT_CONFIG,
      theme: themeId,
      customColorEnabled: true,
      colorMode: 'gradient',
      primaryColor: '#f08',
      gradientType: 'rainbow',
      gradientAngle: 359.5,
      gradientShiftSpeed: 1.999,
      fallSpeed: 2.4999,
      windSway: 0.004,
      particleScale: 0.5049,
      meltCharCount: 79.5,
      unknownKey: 'is dropped by both'
    });
  }
});
