/** Facts stated in README, the SVGs and the manifests that the code can contradict. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeConfig } from '../src/config.mjs';
import { IMPORTABLE_SETTING_KEYS, importPresetJson } from '../src/preset-io.mjs';
import '../src/engine-core.js';

const CORE = globalThis.__AG_HOLIDAY_FROST_CORE__;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const README = read('README.md');
const pkg = JSON.parse(read('package.json'));

test('every version string matches package.json', () => {
  assert.equal(CORE.version, pkg.version, 'src/engine-core.js CORE_VERSION');
  assert.equal(JSON.parse(read('sidecar/plugin.json')).version, pkg.version, 'sidecar/plugin.json');
  assert.equal(/^\/\/ @version\s+(\S+)$/m.exec(read('userscript/holiday-frost.user.js'))?.[1], pkg.version, 'userscript @version');
  assert.match(read('CHANGELOG.md'), new RegExp(`^## \\[${pkg.version.replaceAll('.', '\\.')}\\]`, 'm'), 'CHANGELOG entry');
  assert.ok(README.includes(`(\`v${pkg.version}\`)`), 'README capability table');
  for (const name of fs.readdirSync(path.join(ROOT, 'assets')).filter((f) => f.endsWith('.svg'))) {
    // "對照 vX" names the release a measurement is compared with.
    const versions = new Set([...read(`assets/${name}`).replace(/對照 v[\d.]+/g, '').matchAll(/\bv(\d+\.\d+\.\d+)\b/g)].map((m) => m[1]));
    versions.delete(pkg.version);
    assert.deepEqual([...versions], [], `assets/${name}`);
  }
});

test('README navigation links point at existing headings', () => {
  // GitHub slug: lower-case, drop everything but letters, digits, marks, "-" and spaces, spaces become "-".
  // An emoji variation selector is a mark: it survives, and silently breaks a link written without it.
  const slugs = new Set(
    [...README.matchAll(/^#{1,6} (.+)$/gm)].map((m) =>
      m[1].trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\- _]/gu, '').replace(/ /g, '-')
    )
  );
  const links = [...README.matchAll(/href="#([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));
  assert.ok(links.length >= 8);
  for (const link of links) assert.ok(slugs.has(link), `#${link}`);
});

test('README numeric ranges are the ones normalizeConfig enforces', () => {
  const rows = [...README.matchAll(/^\| `(\w+)` \| `[^`]+` \| `(-?[\d.]+)` – `(-?[\d.]+)`/gm)];
  assert.ok(rows.length >= 8, `advanced table rows, found ${rows.length}`);
  for (const [, key, min, max] of rows) {
    for (const normalize of [normalizeConfig, CORE.normalizeConfig]) {
      assert.equal(normalize({ [key]: -1e9 })[key], Number(min), `${key} minimum`);
      assert.equal(normalize({ [key]: 1e9 })[key], Number(max), `${key} maximum`);
    }
  }
});

test('the preset example in README is accepted by both importers', () => {
  const json = /```json\n(\{\n  "\$schema": "antigravity-holiday-frost\/preset\/v1"[\s\S]*?)```/.exec(README)?.[1];
  assert.ok(json, 'preset example');
  for (const importer of [importPresetJson, CORE.importPresetJson]) {
    const result = importer(json);
    assert.equal(result.ok, true, JSON.stringify(result.error ?? result.message));
    assert.equal(result.config.particleShape, 'crystal');
  }
});

test('keys README says a preset cannot override are really not importable', () => {
  const row = README.split('\n').find((line) => line.includes('非法指令鍵'));
  const keys = [...row.matchAll(/`([A-Za-z]+)`/g)].map((m) => m[1]);
  assert.ok(keys.length >= 2);
  for (const key of keys) assert.equal(IMPORTABLE_SETTING_KEYS.includes(key), false, key);
});

test('npm scripts and files README mentions exist', () => {
  for (const [, name] of README.matchAll(/npm run ([\w:-]+)/g)) assert.ok(pkg.scripts[name], `npm run ${name}`);
  for (const [, rel] of README.matchAll(/(?:\]\(|src="|srcset=")\.\/([^)"#]+)/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
  }
  assert.ok(README.includes('--remote-debugging-port'), 'the CDP port prerequisite is documented');
});

test('SVG assets are well-formed enough for a strict XML parser', () => {
  for (const name of fs.readdirSync(path.join(ROOT, 'assets')).filter((f) => f.endsWith('.svg'))) {
    const svg = read(`assets/${name}`).replace(/<!--[\s\S]*?-->/g, '');
    assert.doesNotMatch(svg, /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/, `${name}: bare ampersand`);
    const open = [];
    for (const [, close, tag, attrs, selfClose] of svg.matchAll(/<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g)) {
      const names = [...attrs.matchAll(/([\w:-]+)\s*=\s*(?:"[^"]*"|'[^']*')/g)].map((m) => m[1]);
      assert.equal(new Set(names).size, names.length, `${name}: duplicate attribute on <${tag}>`);
      if (close) assert.equal(open.pop(), tag, `${name}: </${tag}>`);
      else if (!selfClose) open.push(tag);
    }
    assert.deepEqual(open, [], name);
    const stripped = svg.replace(/<\/?[\w:-]+(?:\s+[\w:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?>/g, '');
    assert.doesNotMatch(stripped, /[<>]/, `${name}: malformed tag`);
  }
});
