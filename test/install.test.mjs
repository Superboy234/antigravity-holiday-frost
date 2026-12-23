import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INSTALL_PATH = path.join(REPO_ROOT, 'antigravity', 'install.mjs');
const INSTALL_SOURCE = fs.readFileSync(INSTALL_PATH, 'utf8');

// The installer's default command probes the app's debugging ports and `install` rewrites autostart entries,
// so this file only imports it once the source shows main() behind the entrypoint guard. Every test below
// calls pure helpers or functions whose destination is an explicit temp directory; none calls main().
const mainCalls = INSTALL_SOURCE.replace(/async function main\(\)/, '').match(/\bmain\(\)/g) || [];
const guardedEntrypoint = /\bif \(isEntrypoint\(\)\) \{\r?\n\s*main\(\)/.test(INSTALL_SOURCE);
if (mainCalls.length !== 1 || !guardedEntrypoint) {
  throw new Error('Refusing to import antigravity/install.mjs: main() must only run behind isEntrypoint()');
}
const installer = await import(pathToFileURL(INSTALL_PATH).href);

function makeTempDir(t, label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ag-hf-install-${label}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Relative specifiers of every static import/export-from and literal dynamic import in an ES module. */
function listRelativeImports(source) {
  const specifiers = new Set();
  const patterns = [
    /^[ \t]*(?:import|export)\b[^;'"`]*?\bfrom\s*['"]([^'"]+)['"]/gm,
    /^[ \t]*import\s*['"]([^'"]+)['"]/gm,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specifiers.add(match[1]);
  }
  return [...specifiers].filter((spec) => spec.startsWith('./') || spec.startsWith('../'));
}

/** Walk the relative import graph from `entryFile`; returns the visited files and every unresolved import. */
function walkImportGraph(entryFile) {
  const visited = new Set();
  const missing = [];
  const queue = [entryFile];
  while (queue.length > 0) {
    const file = queue.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    for (const spec of listRelativeImports(fs.readFileSync(file, 'utf8'))) {
      const target = path.resolve(path.dirname(file), spec);
      if (!fs.existsSync(target)) {
        missing.push(`${path.basename(file)} -> ${spec}`);
      } else if (/\.m?js$/.test(target)) {
        queue.push(target);
      }
    }
  }
  return { visited: [...visited], missing };
}

test('isEntrypoint is false for anything but the installer itself', () => {
  assert.equal(installer.isEntrypoint(), false, 'importing from a test must not count as the entrypoint');
  assert.equal(installer.isEntrypoint(undefined, INSTALL_PATH), false);
  assert.equal(installer.isEntrypoint('', INSTALL_PATH), false);
  assert.equal(installer.isEntrypoint(path.join(REPO_ROOT, 'no-such-file.mjs'), INSTALL_PATH), false);
  assert.equal(installer.isEntrypoint(fileURLToPath(import.meta.url), INSTALL_PATH), false);
  assert.equal(installer.isEntrypoint(INSTALL_PATH, INSTALL_PATH), true);
});

test('isEntrypoint follows junctions/symlinks and ignores path case on Windows', (t) => {
  const tmp = makeTempDir(t, 'entry');
  const realDir = path.join(tmp, 'Real Dir');
  const linkDir = path.join(tmp, 'link');
  fs.mkdirSync(realDir);
  const entry = path.join(realDir, 'entry.mjs');
  fs.writeFileSync(entry, 'export {};\n');
  fs.symlinkSync(realDir, linkDir, 'junction');

  assert.equal(installer.isEntrypoint(path.join(linkDir, 'entry.mjs'), entry), true);
  assert.equal(installer.isEntrypoint(entry, path.join(linkDir, 'entry.mjs')), true);
  assert.equal(installer.isEntrypoint(path.join(linkDir, 'other.mjs'), entry), false);
  if (process.platform === 'win32') {
    assert.equal(installer.isEntrypoint(entry.toUpperCase(), entry), true);
  }
});

test('the copy manifest only lists files that exist in the repo', () => {
  for (const { from, to } of installer.SIDECAR_COPY_MANIFEST) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, from)), `manifest source is missing: ${from}`);
    assert.ok(!path.isAbsolute(to) && !to.split('/').includes('..'), `manifest target escapes the plugin: ${to}`);
  }
  assert.ok(fs.existsSync(path.join(REPO_ROOT, installer.SIDECAR_JSON_TEMPLATE)));
});

test('installSidecarTo refuses to run without an explicit destination', () => {
  assert.throws(() => installer.installSidecarTo(), TypeError);
  assert.throws(() => installer.installSidecarTo(''), TypeError);
});

test('a sidecar installed into a temp directory can be imported', async (t) => {
  const pluginDir = path.join(makeTempDir(t, 'sidecar'), 'antigravity-holiday-frost');
  const result = installer.installSidecarTo(pluginDir, { nodeExe: '/opt/node/bin/node' });
  assert.equal(result.pluginDir, pluginDir);

  // Import only: the copied server's own entrypoint guard keeps it from listening, and no bridge is created.
  const server = await import(pathToFileURL(path.join(pluginDir, 'sidecar', 'studio-server.mjs')).href);
  assert.equal(typeof server.createStudioServer, 'function');

  // The bridge reads the engine and bootstrap sources from the installed tree when it builds a bundle.
  const bridge = await import(pathToFileURL(path.join(pluginDir, 'antigravity', 'cdp-bridge.mjs')).href);
  const bundle = bridge.buildInjectedBundle({ theme: 'winter-frost' }, {});
  assert.ok(bundle.includes('__AG_HOLIDAY_FROST_CORE__'));

  const sidecarJson = JSON.parse(fs.readFileSync(result.sidecarJsonPath, 'utf8'));
  assert.equal(result.sidecarJsonPath, path.join(pluginDir, 'sidecars', 'studio', 'sidecar.json'));
  assert.equal(sidecarJson.command, '/opt/node/bin/node');
  assert.equal(sidecarJson.args[0], path.join(pluginDir, 'sidecar', 'studio-server.mjs'));
  assert.ok(fs.existsSync(sidecarJson.args[0]));
  assert.equal(sidecarJson.has_web_ui, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8')).name, 'antigravity-holiday-frost');
  assert.ok(fs.existsSync(path.join(pluginDir, 'assets', 'logo.svg')));
  assert.equal(fs.existsSync(path.join(pluginDir, 'sidecars', 'studio', 'sidecar.json.template')), false);
});

test('sidecar.json carries --with-cdp only when the Studio has to drive the overlay itself', (t) => {
  const base = makeTempDir(t, 'cdp');
  const managedDir = path.join(base, 'managed');
  const plainDir = path.join(base, 'plain');

  const managed = installer.installSidecarTo(managedDir, { withCdp: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(managed.sidecarJsonPath, 'utf8')).args, [
    path.join(managedDir, 'sidecar', 'studio-server.mjs'),
    '--with-cdp'
  ]);

  const plain = installer.installSidecarTo(plainDir);
  assert.deepEqual(JSON.parse(fs.readFileSync(plain.sidecarJsonPath, 'utf8')).args, [
    path.join(plainDir, 'sidecar', 'studio-server.mjs')
  ]);

  // The flag has to stay spelled the way the template documents it and the server parses it.
  const template = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, installer.SIDECAR_JSON_TEMPLATE), 'utf8'));
  assert.ok(template.args.includes('--with-cdp'));
  const serverSource = fs.readFileSync(path.join(REPO_ROOT, 'sidecar', 'studio-server.mjs'), 'utf8');
  assert.ok(serverSource.includes("argv.includes('--with-cdp')"));
});

test('--sidecar-only enables the Studio bridge only when no background daemon exists', () => {
  assert.equal(installer.shouldSidecarManageCdp({ sidecarOnly: true, daemonPresent: false }), true);
  assert.equal(installer.shouldSidecarManageCdp({ sidecarOnly: true, daemonPresent: true }), false);
  assert.equal(installer.shouldSidecarManageCdp({ sidecarOnly: false, daemonPresent: false }), false);
  assert.equal(installer.shouldSidecarManageCdp({ sidecarOnly: false, daemonPresent: true }), false);
});

/**
 * How Windows Script Host turns launcher bytes into script text: an FF FE byte-order mark selects UTF-16LE,
 * anything else is read in the system ANSI code page (never UTF-8). latin1 stands in for "some ANSI code
 * page": every one of them maps the UTF-8 bytes of a non-ASCII character to different characters.
 */
function decodeLikeWindowsScriptHost(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString('utf16le');
  return bytes.toString('latin1');
}

test('the Windows launcher keeps its legacy text for plain paths', () => {
  assert.equal(
    installer.buildWinVbsContent('C:\\Program Files\\nodejs\\node.exe', 'C:\\AGY reverse&Plugin\\antigravity\\cdp-daemon.mjs'),
    'Set WshShell = CreateObject("WScript.Shell")\r\n' +
      'WshShell.Run """C:\\Program Files\\nodejs\\node.exe"" ""C:\\AGY reverse&Plugin\\antigravity\\cdp-daemon.mjs"" --quiet", 0, False\r\n'
  );
  const defaults = installer.buildWinVbsContent();
  assert.ok(defaults.includes(process.execPath));
  assert.ok(defaults.includes(path.join(REPO_ROOT, 'antigravity', 'cdp-daemon.mjs')));
});

test('the Windows launcher file is UTF-16LE with a BOM, so non-ASCII paths reach wscript intact', (t) => {
  const tmp = makeTempDir(t, 'vbs');
  const script = 'C:\\Users\\王小明\\Jörg の雪\\antigravity\\cdp-daemon.mjs';
  const content = installer.buildWinVbsContent('C:\\Users\\王小明\\node\\node.exe', script);
  assert.ok(content.includes(script));

  const vbsPath = path.join(tmp, 'holiday-frost-daemon.vbs');
  installer.writeWinVbsLauncher(vbsPath, content);
  const bytes = fs.readFileSync(vbsPath);

  assert.equal(decodeLikeWindowsScriptHost(bytes), content, 'wscript would see a different path than the installer wrote');
  assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xfe]);
  assert.equal(bytes.length, 2 + content.length * 2);
  assert.deepEqual(installer.encodeWinVbs(content), bytes);
});

test('launcher paths that Windows Script Host would expand are detected', () => {
  assert.equal(installer.winPathHasEnvExpansion('C:\\Users\\a\\100%USERNAME% done\\antigravity\\cdp-daemon.mjs'), true);
  assert.equal(installer.winPathHasEnvExpansion('C:\\Users\\a\\100% done\\antigravity\\cdp-daemon.mjs'), false);
  assert.equal(installer.winPathHasEnvExpansion('C:\\50%\\x\\70%\\cdp-daemon.mjs'), false);
  assert.equal(installer.winPathHasEnvExpansion('C:\\Program Files\\nodejs\\node.exe'), false);
});

test('the installed sidecar has no dangling relative import', (t) => {
  const pluginDir = path.join(makeTempDir(t, 'graph'), 'antigravity-holiday-frost');
  installer.installSidecarTo(pluginDir);

  const entry = path.join(pluginDir, 'sidecar', 'studio-server.mjs');
  const { visited, missing } = walkImportGraph(entry);
  assert.deepEqual(missing, [], `installed sidecar imports files the installer does not copy: ${missing.join(', ')}`);
  assert.ok(visited.length >= 5, `import walk looks truncated: ${visited.map((f) => path.basename(f)).join(', ')}`);

  // Same walk over the repo tree: every module the server reaches must be in the manifest.
  const repoGraph = walkImportGraph(path.join(REPO_ROOT, 'sidecar', 'studio-server.mjs'));
  const listed = new Set(installer.SIDECAR_COPY_MANIFEST.map((entry) => entry.from));
  const unlisted = repoGraph.visited
    .map((file) => path.relative(REPO_ROOT, file).split(path.sep).join('/'))
    .filter((rel) => !listed.has(rel));
  assert.deepEqual(unlisted, [], `modules reachable from studio-server.mjs but absent from the manifest: ${unlisted.join(', ')}`);
});
