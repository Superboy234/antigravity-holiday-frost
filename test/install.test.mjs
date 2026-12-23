import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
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

/**
 * Files of the checkout that a module reads by path rather than imports, e.g. the engine source the bridge
 * injects: string literals joined onto the module's own folder or onto the repo root.
 */
function listFilesReadByPath(file, repoRoot) {
  const found = [];
  const calls = fs.readFileSync(file, 'utf8').matchAll(/\bpath\.(?:join|resolve)\(\s*\w+((?:\s*,\s*'[^']+')+)\s*\)/g);
  for (const [, literals] of calls) {
    const parts = [...literals.matchAll(/'([^']+)'/g)].map((match) => match[1]);
    for (const base of [path.dirname(file), repoRoot]) {
      const target = path.join(base, ...parts);
      if (fs.statSync(target, { throwIfNoEntry: false })?.isFile()) found.push(target);
    }
  }
  return found;
}

// Read by path, but the code copes without them: the version is then shown as 0.0.0, and an installed copy is
// no git checkout (.git is a file in a worktree).
const OPTIONAL_SIDECAR_FILES = new Set(['package.json', '.git']);

/** Every file (relative to `repoRoot`) the Studio server of that checkout needs at runtime. */
function listFilesTheStudioNeeds(repoRoot) {
  const { visited, missing } = walkImportGraph(path.join(repoRoot, 'sidecar', 'studio-server.mjs'));
  assert.deepEqual(missing, [], 'the checkout itself has an unresolved import');
  const files = new Set([...visited, ...visited.flatMap((file) => listFilesReadByPath(file, repoRoot))]);
  return [...files]
    .map((file) => path.relative(repoRoot, file).split(path.sep).join('/'))
    .filter((rel) => !OPTIONAL_SIDECAR_FILES.has(rel))
    .sort();
}

function listFilesMissingFromManifest(repoRoot) {
  const listed = new Set(installer.SIDECAR_COPY_MANIFEST.map((entry) => entry.from));
  return listFilesTheStudioNeeds(repoRoot).filter((rel) => !listed.has(rel));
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

// SidecarConfig fields of Antigravity 2.43.0 that a plain command sidecar with a panel needs. Also official,
// but left out on purpose: `agent_permissions` and `arguments` make the app install the plugin disabled until
// the user reviews it.
const SIDECAR_JSON_FIELDS = [
  'command',
  'builtin',
  'args',
  'env',
  'restart_policy',
  'display_name',
  'description',
  'has_web_ui',
  'ui_config'
];

test('the generated sidecar.json has only official fields and declares nothing that needs a review', (t) => {
  const base = makeTempDir(t, 'schema');
  for (const withCdp of [false, true]) {
    const { sidecarJsonPath } = installer.installSidecarTo(path.join(base, String(withCdp)), { withCdp });
    const json = JSON.parse(fs.readFileSync(sidecarJsonPath, 'utf8'));

    assert.ok(!('agent_permissions' in json), 'declared permissions start the plugin disabled');
    assert.ok(!('arguments' in json), 'declared arguments start the plugin disabled');
    assert.deepEqual(Object.keys(json).filter((key) => !SIDECAR_JSON_FIELDS.includes(key)), [], 'unofficial field');

    assert.ok(!('builtin' in json), 'command and builtin are alternatives');
    assert.equal(typeof json.command, 'string');
    assert.ok(json.args.every((arg) => typeof arg === 'string'));
    assert.ok(['always', 'on-failure', 'never'].includes(json.restart_policy));
    assert.ok(json.display_name && json.description);

    // Without has_web_ui and an AUX_PANE view the app shows no panel at all.
    assert.equal(json.has_web_ui, true);
    assert.deepEqual(Object.keys(json.ui_config).sort(), ['display_name', 'views']);
    assert.ok(json.ui_config.views.some((view) => view.entrypoint === 'SIDECAR_UI_ENTRYPOINT_AUX_PANE'));
    for (const view of json.ui_config.views) {
      assert.deepEqual(Object.keys(view).sort(), ['entrypoint', 'path', 'title']);
      assert.match(view.entrypoint, /^SIDECAR_UI_ENTRYPOINT_(AUX_PANE|FULL_PANE|SIDEBAR)$/);
    }
  }
});

test('a template field that is not on the list never reaches sidecar.json', () => {
  const template = {
    display_name: 'X',
    command: 'node',
    args: ['a.mjs'],
    env: { A: '1' },
    agent_permissions: { access_grants: ['command(git status)'] },
    arguments: [{ name: 'token' }],
    sandbox: { disable_sandbox: true },
    made_up: 1
  };
  assert.deepEqual(installer.buildSidecarJson(template, { command: '/n/node', args: ['/p/server.mjs'] }), {
    display_name: 'X',
    command: '/n/node',
    args: ['/p/server.mjs'],
    env: { A: '1' }
  });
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

/**
 * Strict reader for the XML subset a property list uses (declaration, doctype, elements, text, the five
 * predefined entities). Throws on anything that is not well-formed, like launchd's own parser would.
 */
function parseStrictXml(xml) {
  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const root = { name: '#document', children: [], text: '' };
  const stack = [];
  let current = root;
  let i = 0;
  const fail = (message) => {
    throw new Error(`XML is not well-formed at offset ${i}: ${message}`);
  };
  const decodeText = (raw) =>
    raw.replace(/&([^;&<]*)(;?)/g, (whole, name, semicolon) => {
      if (!semicolon || !Object.hasOwn(ENTITIES, name)) fail(`bare or unknown entity "${whole}"`);
      return ENTITIES[name];
    });

  while (i < xml.length) {
    if (xml.startsWith('<?', i) || xml.startsWith('<!', i)) {
      const end = xml.indexOf('>', i);
      if (end < 0) fail('unterminated declaration');
      i = end + 1;
    } else if (xml[i] === '<') {
      const end = xml.indexOf('>', i);
      if (end < 0) fail('unterminated tag');
      const body = xml.slice(i + 1, end);
      if (body.includes('<')) fail(`"<" inside tag "${body}"`);
      if (body.startsWith('/')) {
        const name = body.slice(1).trim();
        if (current === root || current.name !== name) fail(`</${name}> does not close <${current.name}>`);
        current = stack.pop();
      } else {
        const selfClosing = body.endsWith('/');
        const name = (selfClosing ? body.slice(0, -1) : body).trim().split(/\s+/)[0];
        if (!/^[A-Za-z_][\w.-]*$/.test(name)) fail(`"${name}" is not an element name`);
        const node = { name, children: [], text: '' };
        current.children.push(node);
        if (!selfClosing) {
          stack.push(current);
          current = node;
        }
      }
      i = end + 1;
    } else {
      const next = xml.indexOf('<', i);
      const raw = xml.slice(i, next < 0 ? xml.length : next);
      current.text += decodeText(raw);
      i += raw.length;
    }
  }
  if (current !== root) fail(`<${current.name}> is never closed`);
  return root;
}

/** ProgramArguments of a LaunchAgent plist, or an exception when the plist is not well-formed XML. */
function readPlistProgramArguments(plist) {
  const dict = parseStrictXml(plist).children.find((node) => node.name === 'plist').children[0];
  const keyIndex = dict.children.findIndex((node) => node.name === 'key' && node.text === 'ProgramArguments');
  return dict.children[keyIndex + 1].children.map((node) => node.text);
}

/**
 * argv that systemd would run for an ExecStart= line: words split on unquoted whitespace, C-style escapes
 * inside double quotes, "%%" for a literal percent sign (any other "%x" is a specifier) and, for arguments
 * only, "$$" for a literal dollar sign ("${NAME}" is an environment substitution). The executable path is
 * not subject to environment substitution, so a "$" in it is literal.
 */
function readSystemdExecStart(unit) {
  const line = unit.split('\n').find((l) => l.startsWith('ExecStart='));
  const text = line.slice('ExecStart='.length);
  const words = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }
    let word = '';
    while (i < text.length && !/\s/.test(text[i])) {
      if (text[i] === '"') {
        i++;
        while (i < text.length && text[i] !== '"') {
          if (text[i] === '\\') {
            if (text[i + 1] !== '\\' && text[i + 1] !== '"') throw new Error(`unsupported escape \\${text[i + 1]}`);
            i++;
          }
          word += text[i++];
        }
        if (text[i] !== '"') throw new Error('unterminated quote in ExecStart');
        i++;
      } else {
        word += text[i++];
      }
    }
    words.push(word);
  }
  return words.map((word, index) => {
    const withSpecifiers = word.replace(/%(.?)/g, (whole, next) => (next === '%' ? '%' : `<specifier ${whole}>`));
    if (index === 0) return withSpecifiers;
    return withSpecifiers.replace(/\$(\$|\{[^}]*\})?/g, (whole, next) =>
      next === '$' ? '$' : next ? `<environment ${whole}>` : '$'
    );
  });
}

const AWKWARD_PATHS = [
  ['/opt/n&m/bin/node', '/Users/a/AGY reverse&Plugin <x>/antigravity/cdp-daemon.mjs'],
  ['/opt/R&amp;D/node', '/Users/a/a>b "q" \'s\'/antigravity/cdp-daemon.mjs'],
  ['/home/u/100%/n$de/bin/node', '/home/u/50% ${HOME} $$ %h back\\slash "q"/antigravity/cdp-daemon.mjs']
];

test('the LaunchAgent plist stays well-formed XML for any path and round-trips it exactly', () => {
  const plain = installer.buildMacPlist('/usr/local/bin/node', '/Users/a/hf/antigravity/cdp-daemon.mjs');
  assert.ok(plain.includes('<key>Label</key><string>com.antigravity.holiday-frost</string>'));
  assert.ok(plain.includes('    <string>/usr/local/bin/node</string>\n    <string>/Users/a/hf/antigravity/cdp-daemon.mjs</string>\n'));
  assert.deepEqual(readPlistProgramArguments(plain), [
    '/usr/local/bin/node',
    '/Users/a/hf/antigravity/cdp-daemon.mjs',
    '--quiet'
  ]);

  for (const [nodeExe, script] of AWKWARD_PATHS) {
    assert.deepEqual(readPlistProgramArguments(installer.buildMacPlist(nodeExe, script)), [nodeExe, script, '--quiet']);
  }
  assert.equal(installer.escapeXmlText('a&b<c>d&amp;'), 'a&amp;b&lt;c&gt;d&amp;amp;');
});

test('the systemd unit passes any path to the daemon unchanged', () => {
  const plain = installer.buildLinuxUnit('/usr/bin/node', '/home/u/hf/antigravity/cdp-daemon.mjs');
  assert.ok(plain.includes('\nExecStart="/usr/bin/node" "/home/u/hf/antigravity/cdp-daemon.mjs" --quiet\n'));
  assert.ok(plain.includes('\nRestart=always\n') && plain.includes('\nWantedBy=default.target\n'));

  for (const [nodeExe, script] of AWKWARD_PATHS) {
    assert.deepEqual(readSystemdExecStart(installer.buildLinuxUnit(nodeExe, script)), [nodeExe, script, '--quiet']);
  }
});

// Every pid test below works on made-up numbers with injected probes: nothing reads a real pid file,
// looks up a real process or sends a signal.
function fakeProbes({ alive, commandLine }) {
  const calls = [];
  return {
    calls,
    isAlive: (pid) => {
      calls.push(`alive:${pid}`);
      return alive;
    },
    queryCommandLine: (pid) => {
      calls.push(`query:${pid}`);
      if (commandLine instanceof Error) throw commandLine;
      return commandLine;
    }
  };
}

test('pid file content is only accepted as a positive integer', () => {
  assert.equal(installer.parsePidFileContent('4242'), 4242);
  assert.equal(installer.parsePidFileContent(' 4242\r\n'), 4242);
  for (const bad of ['', '   ', 'abc', '-5', '0', '12 34', '1e3', '42abc', '4.5', null, undefined, 4242]) {
    assert.equal(installer.parsePidFileContent(bad), null, `accepted ${JSON.stringify(bad)}`);
  }
});

test('only a command line that runs cdp-daemon.mjs identifies the daemon', () => {
  for (const daemon of [
    '"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\王小明\\antigravity-holiday-frost\\antigravity\\cdp-daemon.mjs" --quiet',
    'C:\\node\\node.exe C:\\hf\\antigravity\\cdp-daemon.mjs',
    '/usr/bin/node /home/u/hf/antigravity/cdp-daemon.mjs --quiet',
    'node antigravity/cdp-daemon.mjs',
    'node cdp-daemon.mjs --once'
  ]) {
    assert.equal(installer.isFrostDaemonCommandLine(daemon), true, daemon);
  }
  for (const other of [
    '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --type=renderer',
    'node server.js',
    'node antigravity/cdp-bridge.mjs',
    'node not-cdp-daemon.mjs',
    'node cdp-daemon.mjs.bak',
    'System',
    '',
    null,
    undefined
  ]) {
    assert.equal(installer.isFrostDaemonCommandLine(other), false, String(other));
  }
});

test('a PID from the pid file counts as the daemon only when its command line says so', () => {
  const daemonCmd = '"C:\\node\\node.exe" "C:\\hf\\antigravity\\cdp-daemon.mjs" --quiet';

  const empty = fakeProbes({ alive: true, commandLine: daemonCmd });
  assert.deepEqual(installer.classifyDaemonPid('', empty), { state: 'none', pid: null });
  assert.deepEqual(installer.classifyDaemonPid('not a pid', empty), { state: 'none', pid: null });
  assert.deepEqual(empty.calls, [], 'an unusable pid file must not trigger any process lookup');

  const dead = fakeProbes({ alive: false, commandLine: daemonCmd });
  assert.deepEqual(installer.classifyDaemonPid('4242\n', dead), { state: 'stale', pid: 4242 });
  assert.deepEqual(dead.calls, ['alive:4242']);

  const running = fakeProbes({ alive: true, commandLine: daemonCmd });
  assert.deepEqual(installer.classifyDaemonPid('4242', running), { state: 'running', pid: 4242 });
  assert.deepEqual(running.calls, ['alive:4242', 'query:4242']);

  // The pid file is stale and the PID now belongs to a browser: this is the process the old code killed.
  const reused = fakeProbes({ alive: true, commandLine: '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"' });
  assert.deepEqual(installer.classifyDaemonPid('4242', reused), { state: 'foreign', pid: 4242 });

  for (const unreadable of [null, undefined, '', '   ', new Error('query timed out')]) {
    const probes = fakeProbes({ alive: true, commandLine: unreadable });
    assert.deepEqual(installer.classifyDaemonPid('4', probes), { state: 'unknown', pid: 4 });
  }
});

test('an unreadable command line is told apart by the program name', () => {
  const classify = (query) =>
    installer.classifyDaemonPid('4242', { isAlive: () => true, queryCommandLine: () => query }).state;
  // Windows answers for system services and elevated programs with a name but no command line. After a
  // reboot the old PID often belongs to one of them, and that must not block the installation.
  assert.equal(classify(installer.parseWinProcessInfo('svchost.exe\r\n\r\n')), 'foreign');
  assert.equal(classify(installer.parseWinProcessInfo('node.exe\r\n\r\n')), 'unknown');
  assert.equal(classify(installer.parseWinProcessInfo('node.exe\r\n"C:\\node.exe" "C:\\hf\\cdp-daemon.mjs" --quiet\r\n')), 'running');
  assert.equal(classify(installer.parseWinProcessInfo('')), 'unknown');
  // Without PowerShell, tasklist still knows the name
  assert.equal(classify(installer.parseTasklistInfo('"chrome.exe","4242","Console","1","90,000 K"\r\n')), 'foreign');
  assert.equal(classify(installer.parseTasklistInfo('"node.exe","4242","Console","1","90,000 K"\r\n')), 'unknown');
  assert.equal(classify(installer.parseTasklistInfo('INFO: No tasks are running which match the specified criteria.')), 'unknown');
});

test('a daemon that ends while it is being identified counts as gone', () => {
  let alive = true;
  const inspection = installer.classifyDaemonPid('4242', {
    isAlive: () => alive,
    queryCommandLine: () => {
      alive = false; // launchctl bootout / systemctl stop take effect meanwhile
      return null;
    }
  });
  assert.deepEqual(inspection, { state: 'stale', pid: 4242 });
});

test('the pid file is kept while the daemon it names may still be running', (t) => {
  const pidFile = path.join(makeTempDir(t), 'daemon.pid');
  const run = (state, { diesOnSignal = true, killError = null, rewrite = null } = {}) => {
    fs.writeFileSync(pidFile, '4242', 'utf8');
    const signals = [];
    let alive = state !== 'stale';
    const outcome = installer.stopTrackedDaemon({
      pidFile,
      inspection: { state, pid: 4242 },
      kill: (pid) => {
        signals.push(pid);
        if (killError) throw Object.assign(new Error(killError), { code: killError });
        if (rewrite) fs.writeFileSync(pidFile, rewrite, 'utf8');
        if (diesOnSignal) alive = false;
      },
      isAlive: () => alive,
      sleepSync: () => {}
    });
    return { stopped: outcome.stopped, signals, file: fs.existsSync(pidFile), message: outcome.message };
  };

  assert.deepEqual(run('running'), { stopped: true, signals: [4242], file: false, message: '' });
  assert.deepEqual(run('stale'), { stopped: true, signals: [], file: false, message: '' });
  const foreign = run('foreign');
  assert.deepEqual([foreign.stopped, foreign.signals, foreign.file], [true, [], false]);

  // Deleting the file here would leave the old daemon running, untracked, next to a new one
  for (const outcome of [run('unknown'), run('running', { diesOnSignal: false }), run('running', { diesOnSignal: false, killError: 'EPERM' })]) {
    assert.deepEqual([outcome.stopped, outcome.file], [false, true]);
    assert.match(outcome.message, /PID 4242/);
    assert.ok(outcome.message.includes(pidFile), 'says which file to delete when the PID is something else');
  }

  assert.equal(run('running', { rewrite: '99' }).file, true, 'a daemon that took the lock meanwhile keeps it');
});

test('install refuses to start a second daemon and uninstall reports the one that is left', () => {
  // Both run service commands, so their wiring is checked in the source instead of being executed.
  const body = (name) => {
    const at = INSTALL_SOURCE.indexOf(`function ${name}(`);
    return INSTALL_SOURCE.slice(at, INSTALL_SOURCE.indexOf('\n}', at));
  };
  assert.match(body('installAndStartDaemonService'), /const stop = stopDaemonProcesses\(\);\s*if \(!stop\.stopped\) \{\s*throw new Error/);
  assert.match(body('uninstallDaemonService'), /if \(!stop\.stopped\) \{[^}]*process\.exitCode = 1/);
});

test('install and uninstall only ever signal a verified daemon', () => {
  assert.deepEqual(installer.planDaemonStop({ state: 'running', pid: 4242 }), { signalPid: 4242, warning: '' });
  assert.deepEqual(installer.planDaemonStop({ state: 'stale', pid: 4242 }), { signalPid: null, warning: '' });
  assert.deepEqual(installer.planDaemonStop({ state: 'none', pid: null }), { signalPid: null, warning: '' });

  const foreign = installer.planDaemonStop({ state: 'foreign', pid: 4242 });
  assert.equal(foreign.signalPid, null);
  assert.match(foreign.warning, /PID 4242/);
  assert.match(foreign.warning, /another process/);

  const unknown = installer.planDaemonStop({ state: 'unknown', pid: 4 });
  assert.equal(unknown.signalPid, null);
  assert.match(unknown.warning, /PID 4\b/);
  assert.match(unknown.warning, /not stopped/);
});

test('status calls the daemon running only when it was verified', () => {
  assert.equal(installer.describeDaemonState({ state: 'running', pid: 4242 }), 'running (PID 4242)');
  assert.equal(installer.describeDaemonState({ state: 'none', pid: null }), 'stopped');
  assert.equal(installer.describeDaemonState({ state: 'stale', pid: 4242 }), 'stopped');
  assert.match(installer.describeDaemonState({ state: 'foreign', pid: 4242 }), /^stopped \(.*PID 4242.*another process/);
  assert.match(installer.describeDaemonState({ state: 'unknown', pid: 4 }), /^unverified \(PID 4 /);
});

test('the Node gate mirrors package.json engines and requires the built-in WebSocket', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.engines.node, `>=${installer.MIN_NODE_VERSION}`);

  assert.equal(installer.isSupportedNode('18.19.1', false), false);
  assert.equal(installer.isSupportedNode('20.11.1', true), false);
  assert.equal(installer.isSupportedNode('22.12.0', true), false);
  assert.equal(installer.isSupportedNode('22.13.0', true), true);
  assert.equal(installer.isSupportedNode('22.13.1', true), true);
  assert.equal(installer.isSupportedNode('23.0.0', true), true);
  assert.equal(installer.isSupportedNode('v24.21.0', true), true);
  assert.equal(installer.isSupportedNode('24.21.0', false), false, 'a new Node without WebSocket cannot attach either');
  assert.equal(installer.isSupportedNode('100.0.0', true), true);
  assert.equal(installer.isSupportedNode('not-a-version', true), false);
  assert.equal(installer.isSupportedNode(), true, 'the test runner itself must satisfy engines');
});

test('an unsupported Node gets an explanation, a supported one gets none', () => {
  assert.equal(installer.describeNodeRequirement('24.21.0', true), '');
  const tooOld = installer.describeNodeRequirement('20.11.1', true);
  assert.match(tooOld, /20\.11\.1/);
  assert.match(tooOld, new RegExp(`>= ?${installer.MIN_NODE_VERSION.replaceAll('.', '\\.')}`));
  assert.match(installer.describeNodeRequirement('24.21.0', false), /WebSocket/);
});

test('install checks the Node version before it changes anything', () => {
  const start = INSTALL_SOURCE.indexOf("if (cmd === 'install') {");
  const end = INSTALL_SOURCE.indexOf("if (cmd === 'uninstall') {");
  assert.ok(start >= 0 && end > start, 'install branch of main() not found');
  const branch = INSTALL_SOURCE.slice(start, end);
  const gate = branch.indexOf('describeNodeRequirement()');
  assert.ok(gate >= 0, 'install does not check the Node version');
  for (const sideEffect of ['writeConfig(', 'installAndStartDaemonService(', 'installOptionalSidecar(', 'removeSidecarPlugin(']) {
    assert.ok(gate < branch.indexOf(sideEffect), `Node check must come before ${sideEffect}`);
  }
  assert.match(branch.slice(gate, branch.indexOf('writeConfig(')), /process\.exit\(1\)/);
});

function writeTree(root, files) {
  for (const rel of files) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, rel.endsWith('plugin.json') ? '{"name":"antigravity-holiday-frost"}' : 'x');
  }
}

function listTree(root) {
  return fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

/** removeSidecarPluginAt, restricted to directories inside the test's own temp directory. */
async function removeInside(tmp, pluginDir, options) {
  assert.ok(path.resolve(pluginDir).startsWith(tmp + path.sep), 'test bug: target is outside the temp directory');
  assert.ok(path.resolve(options.repoRoot).startsWith(tmp + path.sep), 'test bug: repoRoot is outside the temp directory');
  return installer.removeSidecarPluginAt(pluginDir, { retryDelaysMs: [1, 1, 1, 1], ...options });
}

const CHECKOUT_FILES = ['.git/HEAD', 'package.json', 'README.md', 'antigravity/install.mjs', 'sidecar/plugin.json', 'src/local-edit.js'];

test('a Sidecar copy made by the installer is recognised and removed', async (t) => {
  const tmp = makeTempDir(t, 'rm-copy');
  const repoRoot = path.join(tmp, 'elsewhere', 'checkout');
  writeTree(repoRoot, CHECKOUT_FILES);

  const copy = path.join(tmp, 'plugins', 'antigravity-holiday-frost');
  installer.installSidecarTo(copy);
  assert.deepEqual(installer.inspectSidecarPluginDir(copy, { repoRoot }), { owned: true, reason: 'installer-copy' });
  const removed = await removeInside(tmp, copy, { repoRoot });
  assert.equal(removed.removed, true);
  assert.match(removed.message, /^Removed optional Sidecar plugin: /);
  assert.equal(fs.existsSync(copy), false);

  // Leftovers of an earlier, interrupted removal and an empty directory are still the installer's to clean up.
  const leftovers = path.join(tmp, 'plugins', 'leftovers');
  writeTree(leftovers, ['src/config.mjs', 'assets/logo.svg', 'sidecar/studio-server.mjs']);
  assert.equal((await removeInside(tmp, leftovers, { repoRoot })).removed, true);
  const empty = path.join(tmp, 'plugins', 'empty');
  fs.mkdirSync(empty);
  assert.equal((await removeInside(tmp, empty, { repoRoot })).removed, true);

  // Looking into the folder with Finder or Explorer drops a metadata file into it.
  const browsed = path.join(tmp, 'plugins', 'browsed');
  installer.installSidecarTo(browsed);
  for (const name of ['.DS_Store', 'Thumbs.db', 'desktop.ini']) fs.writeFileSync(path.join(browsed, name), 'x');
  const browsedResult = await removeInside(tmp, browsed, { repoRoot });
  assert.equal(browsedResult.removed, true, browsedResult.message);

  const missing = await removeInside(tmp, path.join(tmp, 'plugins', 'nope'), { repoRoot });
  assert.deepEqual(missing, { removed: false, reason: 'missing', message: '' });
});

/**
 * The real fs, except that deleting a path in `locks` fails with that code the given number of times: how
 * Windows answers while Antigravity watches a folder or still has a file of the plugin open.
 */
function lockingFs(locks) {
  const left = new Map(locks.map(({ file, code, times = Infinity }) => [path.resolve(file), { code, times }]));
  const deleted = [];
  const guard = (method) => (target, ...rest) => {
    const lock = left.get(path.resolve(target));
    if (lock && lock.times > 0) {
      lock.times--;
      throw Object.assign(new Error(`${lock.code}: ${method} '${target}'`), { code: lock.code });
    }
    fs[method](target, ...rest);
    deleted.push(path.resolve(target));
  };
  return { ...fs, unlinkSync: guard('unlinkSync'), rmdirSync: guard('rmdirSync'), deleted };
}

test('removing the Sidecar copy outlasts a Windows folder lock', async (t) => {
  const tmp = makeTempDir(t, 'rm-lock');
  const repoRoot = path.join(tmp, 'elsewhere', 'checkout');
  writeTree(repoRoot, CHECKOUT_FILES);
  const copy = path.join(tmp, 'plugins', 'antigravity-holiday-frost');
  const sidecarJson = path.join(copy, 'sidecars', 'studio', 'sidecar.json');
  installer.installSidecarTo(copy);

  const fsImpl = lockingFs([
    { file: sidecarJson, code: 'EBUSY', times: 1 },
    { file: path.join(copy, 'antigravity'), code: 'EPERM', times: 3 },
    { file: copy, code: 'ENOTEMPTY', times: 1 } // a deleted entry can linger until its last handle closes
  ]);
  const result = await removeInside(tmp, copy, { repoRoot, fsImpl });
  assert.equal(result.removed, true, result.message);
  assert.equal(fs.existsSync(copy), false);

  // The definition goes first, so that the app stops the sidecar process that holds the other files.
  const again = path.join(tmp, 'plugins', 'again');
  installer.installSidecarTo(again);
  const ordered = lockingFs([]);
  await removeInside(tmp, again, { repoRoot, fsImpl: ordered });
  assert.equal(ordered.deleted[0], path.join(again, 'sidecars', 'studio', 'sidecar.json'));
});

test('a lock that is never released leaves only the locked folder, and a later run removes it', async (t) => {
  const tmp = makeTempDir(t, 'rm-stuck');
  const repoRoot = path.join(tmp, 'elsewhere', 'checkout');
  writeTree(repoRoot, CHECKOUT_FILES);
  const copy = path.join(tmp, 'plugins', 'antigravity-holiday-frost');
  installer.installSidecarTo(copy);

  const stuck = lockingFs([{ file: path.join(copy, 'antigravity'), code: 'EPERM' }]);
  const result = await removeInside(tmp, copy, { repoRoot, fsImpl: stuck });
  assert.equal(result.removed, false);
  assert.equal(result.reason, 'in-use');
  assert.deepEqual(fs.readdirSync(copy, { recursive: true }), ['antigravity'], 'one locked folder must not shield the rest');
  assert.match(result.message, /no longer loads/);
  assert.match(result.message, /EPERM/);
  assert.match(result.message, /[Qq]uit Antigravity/);

  assert.equal((await removeInside(tmp, copy, { repoRoot })).removed, true);
  assert.equal(fs.existsSync(copy), false);

  // When the definition itself cannot be deleted, the panel is still there and the message must not deny it.
  installer.installSidecarTo(copy);
  const held = lockingFs([{ file: path.join(copy, 'sidecars', 'studio', 'sidecar.json'), code: 'EBUSY' }]);
  const heldResult = await removeInside(tmp, copy, { repoRoot, fsImpl: held });
  assert.equal(heldResult.removed, false);
  assert.doesNotMatch(heldResult.message, /no longer loads/);
});

test('removing the Sidecar copy never follows a link out of it', async (t) => {
  const tmp = makeTempDir(t, 'rm-link');
  const repoRoot = path.join(tmp, 'elsewhere', 'checkout');
  writeTree(repoRoot, CHECKOUT_FILES);
  const copy = path.join(tmp, 'plugins', 'antigravity-holiday-frost');
  installer.installSidecarTo(copy);
  fs.symlinkSync(repoRoot, path.join(copy, 'assets', 'linked'), 'junction');

  assert.equal((await removeInside(tmp, copy, { repoRoot })).removed, true);
  assert.equal(fs.existsSync(copy), false);
  assert.deepEqual(listTree(repoRoot), [...CHECKOUT_FILES].sort(), 'the link target lost files');
});

test('a folder that a live process really holds is retried, then removed', { skip: process.platform !== 'win32' }, async (t) => {
  const tmp = makeTempDir(t, 'rm-real');
  const repoRoot = path.join(tmp, 'elsewhere', 'checkout');
  writeTree(repoRoot, CHECKOUT_FILES);
  const copy = path.join(tmp, 'plugins', 'antigravity-holiday-frost');
  installer.installSidecarTo(copy);

  // Windows refuses to delete the working directory of a running process.
  const holder = spawn(process.execPath, ['-e', "process.stdout.write('ready'); process.stdin.resume()"], {
    cwd: path.join(copy, 'antigravity'),
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true
  });
  const exited = once(holder, 'exit');
  try {
    await once(holder.stdout, 'data');
    const locked = await removeInside(tmp, copy, { repoRoot });
    assert.equal(locked.reason, 'in-use');
    assert.deepEqual(fs.readdirSync(copy, { recursive: true }), ['antigravity']);
  } finally {
    holder.stdin.end();
    await exited;
  }
  assert.equal((await removeInside(tmp, copy, { repoRoot })).removed, true);
  assert.equal(fs.existsSync(copy), false);
});

test('the plugin directory is never deleted when it is the checkout the installer runs from', async (t) => {
  const tmp = makeTempDir(t, 'rm-self');
  const checkout = path.join(tmp, 'plugins', 'antigravity-holiday-frost');
  writeTree(checkout, CHECKOUT_FILES);

  const result = await removeInside(tmp, checkout, { repoRoot: checkout });
  assert.equal(result.removed, false);
  assert.equal(result.reason, 'contains-this-checkout');
  assert.match(result.message, /untouched/);
  assert.deepEqual(listTree(checkout), [...CHECKOUT_FILES].sort());

  // The checkout sits deeper inside the plugin directory
  const outer = path.join(tmp, 'plugins', 'outer');
  const nested = path.join(outer, 'work', 'repo');
  writeTree(nested, CHECKOUT_FILES);
  const nestedResult = await removeInside(tmp, outer, { repoRoot: nested });
  assert.equal(nestedResult.reason, 'contains-this-checkout');
  assert.deepEqual(listTree(nested), [...CHECKOUT_FILES].sort());

  // The plugin directory is a junction/symlink to the checkout
  const link = path.join(tmp, 'plugins', 'linked');
  fs.symlinkSync(checkout, link, 'junction');
  const linkResult = await removeInside(tmp, link, { repoRoot: checkout });
  assert.equal(linkResult.removed, false);
  assert.equal(linkResult.reason, 'contains-this-checkout');
  assert.deepEqual(listTree(checkout), [...CHECKOUT_FILES].sort());
  assert.ok(fs.existsSync(link));
});

test('a plugin directory the installer did not create is left alone', async (t) => {
  const tmp = makeTempDir(t, 'rm-foreign');
  const repoRoot = path.join(tmp, 'elsewhere', 'checkout');
  writeTree(repoRoot, CHECKOUT_FILES);
  const cases = {
    'git-checkout': ['.git/HEAD', 'plugin.json', 'src/config.mjs'],
    'unknown-content': ['plugin.json', 'src/config.mjs', 'package.json', 'my-notes.txt'],
    'other-plugin': ['assets/logo.svg', 'plugin.json']
  };
  for (const [reason, files] of Object.entries(cases)) {
    const dir = path.join(tmp, 'plugins', reason);
    writeTree(dir, files);
    if (reason === 'other-plugin') {
      fs.writeFileSync(path.join(dir, 'plugin.json'), '{"name":"someone-elses-plugin"}');
    }
    assert.equal(installer.inspectSidecarPluginDir(dir, { repoRoot }).owned, false, reason);
    const result = await removeInside(tmp, dir, { repoRoot });
    assert.equal(result.removed, false, reason);
    assert.equal(result.reason, reason);
    assert.match(result.message, /untouched/, reason);
    assert.deepEqual(listTree(dir), [...files].sort(), `${reason}: files were deleted`);
  }
});

test('the Sidecar is never installed into the checkout itself', (t) => {
  const tmp = makeTempDir(t, 'install-self');
  const checkout = path.join(tmp, 'plugins', 'antigravity-holiday-frost');
  writeTree(checkout, CHECKOUT_FILES);
  assert.throws(() => installer.installSidecarTo(checkout, { repoRoot: checkout }), /checkout/);
  assert.deepEqual(listTree(checkout), [...CHECKOUT_FILES].sort(), 'nothing may be written into the checkout');

  const otherPlugin = path.join(tmp, 'plugins', 'taken');
  fs.mkdirSync(otherPlugin);
  fs.writeFileSync(path.join(otherPlugin, 'plugin.json'), '{"name":"someone-elses-plugin"}');
  assert.throws(() => installer.installSidecarTo(otherPlugin), /someone-elses-plugin|another plugin/);
  assert.deepEqual(listTree(otherPlugin), ['plugin.json']);
});

test('status tells the user how to open the debugging port when no CDP endpoint is found', () => {
  const found = installer.describeCdpEndpoint({ port: 9222, source: 'default(stable)', targets: [{}, {}] });
  assert.deepEqual(found, ['127.0.0.1:9222 (default(stable), 2 page target(s))']);
  assert.equal(
    installer.formatStatusEntry('CDP endpoint', found),
    'CDP endpoint    : 127.0.0.1:9222 (default(stable), 2 page target(s))'
  );

  const missing = installer.describeCdpEndpoint({ port: null, source: null, targets: [] });
  assert.equal(missing[0], 'not detected');
  const hint = missing.slice(1).join(' ');
  assert.match(hint, /--remote-debugging-port=0/, 'the hint must name the switch that opens the port');
  assert.match(hint, /9222.*--allow-default-port/, 'the well-known ports are opt-in');
  assert.match(hint, /Antigravity/);

  const printed = installer.formatStatusEntry('CDP endpoint', missing).split('\n');
  assert.equal(printed[0], 'CDP endpoint    : not detected');
  assert.ok(printed.length > 1);
  for (const line of printed.slice(1)) {
    assert.match(line, /^ {18}\S/, 'hint lines are aligned under the value');
    assert.ok(line.length <= 100, `hint line is too long for a terminal: ${line.length}`);
  }
});

test('status notices a launcher whose pinned Node or daemon script is gone', () => {
  const build = {
    win32: (node, script) => installer.encodeWinVbs(installer.buildWinVbsContent(node, script)),
    darwin: (node, script) => Buffer.from(installer.buildMacPlist(node, script)),
    linux: (node, script) => Buffer.from(installer.buildLinuxUnit(node, script))
  };
  const winPath = ['C:\\Users\\王小明\\node-v24.21.0-win-x64\\node.exe', 'D:\\AGY reverse&Plugin\\antigravity\\cdp-daemon.mjs'];
  const cases = [['win32', ...winPath]];
  for (const paths of AWKWARD_PATHS) cases.push(['darwin', ...paths], ['linux', ...paths]);

  for (const [platform, node, script] of cases) {
    const launcher = build[platform](node, script);
    const problemWhenOnly = (...present) =>
      installer.describeLauncherProblem(platform, launcher, (file) => present.includes(file));
    assert.equal(problemWhenOnly(node, script), '', `${platform}: ${script}`);

    const noNode = problemWhenOnly(script);
    assert.ok(noNode.includes(node) && !noNode.includes(script), `${platform}: ${noNode}`);
    assert.match(noNode, /run install again/);
    const noScript = problemWhenOnly(node);
    assert.ok(noScript.includes(script) && !noScript.includes(node), `${platform}: ${noScript}`);
    assert.match(noScript, /run install again/);
  }

  // Nothing is claimed about a launcher in a form this installer never wrote.
  for (const platform of ['win32', 'darwin', 'linux']) {
    assert.equal(installer.describeLauncherProblem(platform, Buffer.from('something else'), () => false), '');
  }
});

test('status notices a Windows launcher from an older version that wscript cannot read', () => {
  const legacy = (script) => Buffer.from(installer.buildWinVbsContent('C:\\node\\node.exe', script), 'utf8');
  assert.equal(installer.describeLauncherProblem('win32', legacy('C:\\hf\\cdp-daemon.mjs'), () => true), '');
  assert.match(
    installer.describeLauncherProblem('win32', legacy('C:\\Users\\王小明\\cdp-daemon.mjs'), () => true),
    /older version.*run install again/
  );
});

test('a Homebrew Node is pinned through the path that survives an upgrade', () => {
  const realpaths = {
    '/opt/homebrew/opt/node/bin/node': '/opt/homebrew/Cellar/node/24.1.0/bin/node',
    '/opt/homebrew/opt/node@22/bin/node': '/opt/homebrew/Cellar/node@22/22.14.0_1/bin/node'
  };
  const realpath = (file) => {
    if (realpaths[file]) return realpaths[file];
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  };
  const pin = (file) => installer.resolvePinnedNodePath(file, realpath);
  assert.equal(pin('/opt/homebrew/Cellar/node/24.1.0/bin/node'), '/opt/homebrew/opt/node/bin/node');
  assert.equal(pin('/opt/homebrew/Cellar/node@22/22.14.0_1/bin/node'), '/opt/homebrew/opt/node@22/bin/node');

  for (const unchanged of [
    '/opt/homebrew/Cellar/node/23.0.0/bin/node', // opt/node points to another version
    '/usr/local/Cellar/node/24.1.0/bin/node', // no opt link
    '/home/u/.nvm/versions/node/v24.1.0/bin/node',
    '/usr/bin/node',
    'D:\\Programs\\node-v24.21.0-win-x64\\node.exe'
  ]) {
    assert.equal(pin(unchanged), unchanged);
  }
});

test('install reports a started daemon only when a live PID showed up', () => {
  const started = (platform, target) => installer.describeDaemonStart({ platform, pid: 4242, target, waitedMs: 10000 });
  assert.deepEqual(started('win32', 'C:\\x\\holiday-frost-daemon.vbs'), {
    ok: true,
    message: 'Started silent background CDP daemon (PID 4242).'
  });
  assert.deepEqual(started('darwin', '/Users/a/Library/LaunchAgents/com.antigravity.holiday-frost.plist'), {
    ok: true,
    message: 'Registered & started macOS LaunchAgent: /Users/a/Library/LaunchAgents/com.antigravity.holiday-frost.plist'
  });
  assert.deepEqual(started('linux', '/home/u/.config/systemd/user/antigravity-holiday-frost.service'), {
    ok: true,
    message: 'Registered & started Linux user service: /home/u/.config/systemd/user/antigravity-holiday-frost.service'
  });

  for (const [platform, target] of [
    ['win32', 'C:\\x\\holiday-frost-daemon.vbs'],
    ['darwin', '/Users/a/Library/LaunchAgents/com.antigravity.holiday-frost.plist'],
    ['linux', '/home/u/.config/systemd/user/antigravity-holiday-frost.service']
  ]) {
    const failed = installer.describeDaemonStart({ platform, pid: null, target, waitedMs: 10000 });
    assert.equal(failed.ok, false, `${platform}: a daemon that never reported in must not count as started`);
    assert.doesNotMatch(failed.message, /Registered & started|Started silent/, platform);
    assert.match(failed.message, /did not start/, platform);
    assert.match(failed.message, /10 s/, platform);
    assert.ok(failed.message.includes(target), `${platform}: the launcher to inspect should be named`);
  }
});

test('the installed sidecar has no dangling relative import', (t) => {
  const pluginDir = path.join(makeTempDir(t, 'graph'), 'antigravity-holiday-frost');
  installer.installSidecarTo(pluginDir);

  const entry = path.join(pluginDir, 'sidecar', 'studio-server.mjs');
  const { visited, missing } = walkImportGraph(entry);
  assert.deepEqual(missing, [], `installed sidecar imports files the installer does not copy: ${missing.join(', ')}`);
  assert.ok(visited.length >= 5, `import walk looks truncated: ${visited.map((f) => path.basename(f)).join(', ')}`);

  // Same walk over the repo tree: every file the server reaches must be in the manifest, and nothing else is.
  const needed = listFilesTheStudioNeeds(REPO_ROOT);
  assert.ok(needed.includes('src/engine-core.js') && needed.includes('antigravity/runtime-bootstrap.js'), needed.join(', '));
  const unlisted = listFilesMissingFromManifest(REPO_ROOT);
  assert.deepEqual(unlisted, [], `studio-server.mjs needs files that are absent from the manifest: ${unlisted.join(', ')}`);
  const unused = installer.SIDECAR_COPY_MANIFEST.map((entry) => entry.from)
    .filter((from) => /\.m?js$/.test(from) && !needed.includes(from));
  assert.deepEqual(unused, [], `the manifest copies modules the server never uses: ${unused.join(', ')}`);
});

test('a new module or data file that is not in the manifest is noticed', (t) => {
  const additions = {
    'static import': "import { x } from './daemon-status.mjs';\n",
    'multi-line import': "import {\n  x\n} from './daemon-status.mjs';\n",
    're-export': "export { x } from './daemon-status.mjs';\n",
    'side-effect import': "import './daemon-status.mjs';\n",
    'dynamic import': "const later = () => import('./daemon-status.mjs');\n",
    'file read by path': "const FILE = path.join(__dirname, 'daemon-status.mjs');\n"
  };
  const base = makeTempDir(t, 'manifest');
  for (const [kind, line] of Object.entries(additions)) {
    const checkout = path.join(base, kind);
    for (const { from } of installer.SIDECAR_COPY_MANIFEST) {
      fs.cpSync(path.join(REPO_ROOT, from), path.join(checkout, from), { recursive: true });
    }
    assert.deepEqual(listFilesMissingFromManifest(checkout), [], kind);

    // Two levels below the entry: studio-server.mjs -> cdp-bridge.mjs -> updater.mjs -> daemon-status.mjs
    fs.writeFileSync(path.join(checkout, 'antigravity', 'daemon-status.mjs'), 'export const x = 1;\n');
    fs.appendFileSync(path.join(checkout, 'antigravity', 'updater.mjs'), `\n${line}`);
    assert.deepEqual(listFilesMissingFromManifest(checkout), ['antigravity/daemon-status.mjs'], kind);
  }
});

// ---------------------------------------------------------------------------------------------------
// status: what the daemon last reported (holiday-frost-status.json)
// ---------------------------------------------------------------------------------------------------

const DAEMON_REPORT = {
  schema: 1,
  pid: 4242,
  daemonVersion: '1.7.0',
  daemonCommit: 'abc1234',
  daemonStartedAt: '2026-12-24T01:00:00.000Z',
  updatedAt: '2026-12-24T01:05:00.000Z',
  state: 'attached',
  port: 52011,
  portSource: 'DevToolsActivePort(Antigravity)',
  appVersion: '2.43.0',
  attachedTargets: 2,
  lastInjectedAt: '2026-12-24T01:05:00.000Z',
  lastError: null,
  hotReloadCount: 0,
  hotReloadedAt: null
};
const RUNNING = { state: 'running', pid: 4242 };

test('status shows what a live daemon last reported', () => {
  const lines = installer.describeDaemonActivity(DAEMON_REPORT, RUNNING);
  assert.match(lines[0], /^attached to 2 windows/);
  assert.match(lines[0], /2\.43\.0/);
  assert.match(lines[0], /52011/);
  const text = lines.join('\n');
  assert.match(text, /1\.7\.0 \(abc1234\)/);
  assert.match(text, /last injection/i);
  assert.doesNotMatch(text, /stale|error/i);

  const searching = installer.describeDaemonActivity(
    { ...DAEMON_REPORT, state: 'searching', port: null, portSource: null, appVersion: null, attachedTargets: 0, lastInjectedAt: null },
    RUNNING
  );
  assert.match(searching[0], /^waiting for Antigravity/);
  assert.doesNotMatch(searching.join('\n'), /null|undefined|Invalid Date/);
});

test('status never presents the report of a dead daemon as current', () => {
  for (const inspection of [
    { state: 'none', pid: null },
    { state: 'stale', pid: 4242 },
    { state: 'foreign', pid: 4242 },
    { state: 'running', pid: 5000 } // another daemon owns the pid file now
  ]) {
    const [first] = installer.describeDaemonActivity(DAEMON_REPORT, inspection);
    assert.match(first, /^stale: .*PID 4242/, JSON.stringify(inspection));
  }
  const [stopped] = installer.describeDaemonActivity(
    { ...DAEMON_REPORT, state: 'stopped' },
    { state: 'none', pid: null }
  );
  assert.match(stopped, /^stopped normally/);
  assert.deepEqual(installer.describeDaemonActivity(null, RUNNING), [], 'no file, nothing to say');
});

test('status tells a current error from one the daemon has recovered from, and prints it safely', () => {
  const at = '2026-12-24T01:06:00.000Z';
  const failing = installer
    .describeDaemonActivity({ ...DAEMON_REPORT, lastError: { message: 'boom\u001b[31m\nsecond line', at } }, RUNNING)
    .find((line) => /error/i.test(line));
  assert.match(failing, /^Last error/);
  assert.match(failing, /boom/);
  assert.doesNotMatch(failing, /[\u0000-\u001f]/, 'no control characters reach the terminal');

  const recovered = installer
    .describeDaemonActivity(
      { ...DAEMON_REPORT, lastError: { message: 'x'.repeat(5000), at: '2026-12-24T01:04:00.000Z' } },
      RUNNING
    )
    .find((line) => /error/i.test(line));
  assert.match(recovered, /^Recovered from an error/);
  assert.ok(recovered.length < 300);

  // A damaged file must not break the command.
  for (const junk of [{ schema: 1 }, { schema: 1, pid: 'x', lastError: 7, daemonStartedAt: 'never', attachedTargets: {} }]) {
    assert.doesNotMatch(installer.describeDaemonActivity(junk, RUNNING).join('\n'), /undefined|NaN|Invalid|\[object/);
  }
});
