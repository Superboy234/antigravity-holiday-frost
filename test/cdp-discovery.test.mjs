import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  extractJsoncPort,
  readPortFile,
  isEligibleAntigravityTarget
} from '../antigravity/cdp-discovery.mjs';

test('extractJsoncPort parses JSONC with comments and BOM safely', () => {
  const jsonc = `\uFEFF{
    // comment mentioning "remote-debugging-port": 1111
    "locale": "zh-tw",
    /* block comment
       "remote-debugging-port": 2222
    */
    "note": "http://127.0.0.1:9999 // not a comment",
    "remote-debugging-port": 9222
  }`;
  assert.equal(extractJsoncPort(jsonc), 9222);
  assert.equal(extractJsoncPort('{}'), null);
});

test('readPortFile reads first valid line from DevToolsActivePort', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-hf-cdp-'));
  const portFile = path.join(tmpDir, 'DevToolsActivePort');
  try {
    fs.writeFileSync(portFile, '9333\n/devtools/browser/abc-123\n', 'utf8');
    assert.equal(readPortFile(portFile), 9333);
    fs.writeFileSync(portFile, 'not-a-port\n', 'utf8');
    assert.equal(readPortFile(portFile), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('isEligibleAntigravityTarget allows only local page targets', () => {
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'http://127.0.0.1:41234/index.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/1'
    }),
    true
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'vscode-file://vscode-app/workbench.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/2'
    }),
    true
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'devtools://devtools/bundled/inspector.html',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/3'
    }),
    false
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'page',
      url: 'https://example.com/',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/4'
    }),
    false
  );
  assert.equal(
    isEligibleAntigravityTarget({
      type: 'service_worker',
      url: 'http://127.0.0.1:41234/sw.js',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/5'
    }),
    false
  );
});
