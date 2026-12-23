/**
 * Minimal, zero-dependency fake browser environment for exercising src/engine-core.js and
 * antigravity/runtime-bootstrap.js from node:test.
 *
 * It is deliberately NOT a DOM implementation. It models exactly what the two browser-side files touch:
 * element trees, inline styles, a small selector engine, event listener bookkeeping, the three observer
 * types, and a virtual clock that drives requestAnimationFrame / setTimeout / setInterval. Everything is
 * counted so tests can assert on lifecycle symmetry (listeners, observers, timers, canvases) and on how
 * often expensive browser work (layout reads, canvas reallocations, redraws) is requested.
 *
 * This file lives outside test/ on purpose: `node --test` treats every module under a test/ directory as
 * a test file.
 */

const CANVAS_CALLS = [
  'save', 'restore', 'translate', 'scale', 'rotate', 'setTransform', 'beginPath', 'closePath', 'moveTo',
  'lineTo', 'bezierCurveTo', 'clearRect', 'fillRect', 'stroke', 'fill', 'arc', 'ellipse', 'rect'
];

export function createMockCanvasContext(canvas = { width: 640, height: 140 }) {
  const counts = { radialGrad: 0, linearGrad: 0 };
  for (const name of CANVAS_CALLS) counts[name] = 0;
  const gradStub = { addColorStop() {} };
  const ctx = {
    counts,
    canvas,
    globalAlpha: 1,
    lineWidth: 1,
    fillStyle: '',
    strokeStyle: '',
    createRadialGradient() {
      counts.radialGrad++;
      return gradStub;
    },
    createLinearGradient() {
      counts.linearGrad++;
      return gradStub;
    }
  };
  for (const name of CANVAS_CALLS) {
    ctx[name] = () => {
      counts[name]++;
    };
  }
  return ctx;
}

function splitTopLevel(input, separator) {
  const parts = [];
  let depth = 0;
  let quote = '';
  let current = '';
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = '';
      current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === '[' || ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ']' || ch === ')') {
      depth--;
      current += ch;
    } else if (depth === 0 && ch === separator) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseCompound(src) {
  const compound = { tag: null, id: null, classes: [], attrs: [] };
  let rest = src;
  const tagMatch = /^[a-zA-Z][\w-]*/.exec(rest);
  if (tagMatch) {
    compound.tag = tagMatch[0].toUpperCase();
    rest = rest.slice(tagMatch[0].length);
  }
  while (rest) {
    let m;
    if ((m = /^#((?:\\.|[\w-])+)/.exec(rest))) {
      compound.id = m[1].replace(/\\(.)/g, '$1');
    } else if ((m = /^\.((?:\\.|[\w-])+)/.exec(rest))) {
      compound.classes.push(m[1].replace(/\\(.)/g, '$1'));
    } else if ((m = /^\[\s*([\w-]+)\s*(?:([~^$*|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))\s*(i)?\s*)?\]/.exec(rest))) {
      compound.attrs.push({
        name: m[1],
        op: m[2] || null,
        value: m[3] ?? m[4] ?? m[5] ?? '',
        insensitive: Boolean(m[6])
      });
    } else {
      throw new Error(`fake-dom: unsupported selector fragment "${rest}" in "${src}"`);
    }
    rest = rest.slice(m[0].length);
  }
  return compound;
}

/** Split one selector alternative into compound tokens and `>` combinators, ignoring spaces inside [] / quotes. */
function tokenizeAlternative(alt) {
  const tokens = [];
  let depth = 0;
  let quote = '';
  let current = '';
  const flush = () => {
    if (current) tokens.push(current);
    current = '';
  };
  for (const ch of alt) {
    if (quote) {
      if (ch === quote) quote = '';
      current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === '[' || ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ']' || ch === ')') {
      depth--;
      current += ch;
    } else if (depth === 0 && /\s/.test(ch)) {
      flush();
    } else if (depth === 0 && ch === '>') {
      flush();
      tokens.push('>');
    } else {
      current += ch;
    }
  }
  flush();
  return tokens;
}

const selectorCache = new Map();

function parseSelector(selector) {
  const cached = selectorCache.get(selector);
  if (cached) return cached;
  const parsed = parseSelectorUncached(selector);
  selectorCache.set(selector, parsed);
  return parsed;
}

function parseSelectorUncached(selector) {
  return splitTopLevel(selector, ',').map((alt) => {
    const tokens = tokenizeAlternative(alt);
    const steps = [];
    let combinator = ' ';
    for (const tok of tokens) {
      if (tok === '>') {
        combinator = '>';
        continue;
      }
      steps.push({ combinator, compound: parseCompound(tok) });
      combinator = ' ';
    }
    return steps;
  });
}

function matchesCompound(el, compound) {
  if (compound.tag && el.tagName !== compound.tag) return false;
  if (compound.id !== null && el.id !== compound.id) return false;
  for (const cls of compound.classes) {
    if (!el.classList.contains(cls)) return false;
  }
  for (const attr of compound.attrs) {
    if (!el.hasAttribute(attr.name)) return false;
    if (!attr.op) continue;
    let actual = String(el.getAttribute(attr.name));
    let expected = attr.value;
    if (attr.insensitive) {
      actual = actual.toLowerCase();
      expected = expected.toLowerCase();
    }
    if (attr.op === '=' && actual !== expected) return false;
    if (attr.op === '^=' && !actual.startsWith(expected)) return false;
    if (attr.op === '$=' && !actual.endsWith(expected)) return false;
    if (attr.op === '*=' && !actual.includes(expected)) return false;
    if (attr.op === '~=' && !actual.split(/\s+/).includes(expected)) return false;
    if (attr.op === '|=' && actual !== expected && !actual.startsWith(`${expected}-`)) return false;
  }
  return true;
}

function matchesSteps(el, steps, idx = steps.length - 1) {
  if (!matchesCompound(el, steps[idx].compound)) return false;
  if (idx === 0) return true;
  const combinator = steps[idx].combinator;
  let ancestor = el.parentNode;
  if (combinator === '>') {
    return Boolean(ancestor && ancestor.nodeType === 1 && matchesSteps(ancestor, steps, idx - 1));
  }
  while (ancestor && ancestor.nodeType === 1) {
    if (matchesSteps(ancestor, steps, idx - 1)) return true;
    ancestor = ancestor.parentNode;
  }
  return false;
}

function matchesSelector(el, selector) {
  return parseSelector(selector).some((steps) => matchesSteps(el, steps));
}

function camelToKebab(prop) {
  return prop.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
}

function createStyle(env, owner) {
  const store = new Map();
  const api = {
    setProperty(name, value) {
      store.set(name, String(value));
      env.counters.styleWrites++;
    },
    getPropertyValue(name) {
      return store.get(name) ?? '';
    },
    removeProperty(name) {
      store.delete(name);
    }
  };
  return new Proxy(api, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop !== 'string') return undefined;
      if (prop === 'cssText') {
        return Array.from(store.entries())
          .map(([k, v]) => `${k}:${v}`)
          .join(';');
      }
      return store.get(camelToKebab(prop)) ?? '';
    },
    set(_target, prop, value) {
      if (typeof prop !== 'string') return true;
      env.counters.styleWrites++;
      owner._styleWrites++;
      if (prop === 'cssText') {
        store.clear();
        for (const decl of String(value).split(';')) {
          const at = decl.indexOf(':');
          if (at > 0) store.set(decl.slice(0, at).trim(), decl.slice(at + 1).trim());
        }
        return true;
      }
      store.set(camelToKebab(prop), String(value));
      return true;
    }
  });
}

function listenerOptions(options) {
  if (options && typeof options === 'object') return { capture: Boolean(options.capture), once: Boolean(options.once) };
  return { capture: Boolean(options), once: false };
}

/** Listeners are identified by (type, handler, capture), as in a browser: removing with another capture flag is a no-op. */
class FakeEventTarget {
  constructor(env) {
    this._env = env;
    this._listeners = new Map(); // type -> [{ handler, capture, once }]
  }

  addEventListener(type, handler, options) {
    if (typeof handler !== 'function') return;
    const { capture, once } = listenerOptions(options);
    const list = this._listeners.get(type) || [];
    if (list.some((l) => l.handler === handler && l.capture === capture)) return;
    this._listeners.set(type, [...list, { handler, capture, once }]);
    this._env.counters.listenersAdded++;
  }

  removeEventListener(type, handler, options) {
    const { capture } = listenerOptions(options);
    const list = this._listeners.get(type);
    const rest = list?.filter((l) => !(l.handler === handler && l.capture === capture));
    if (!list || rest.length === list.length) return;
    this._env.counters.listenersRemoved++;
    if (rest.length) this._listeners.set(type, rest);
    else this._listeners.delete(type);
  }

  listenerCount(type = null) {
    if (type) return this._listeners.get(type)?.length ?? 0;
    let total = 0;
    for (const list of this._listeners.values()) total += list.length;
    return total;
  }

  _invoke(event, phase) {
    for (const l of this._listeners.get(event.type) || []) {
      if (phase === 'capture' && !l.capture) continue;
      if (phase === 'bubble' && l.capture) continue;
      // A listener removed by an earlier one of the same dispatch does not run.
      if (!this._listeners.get(event.type)?.includes(l)) continue;
      if (l.once) this.removeEventListener(event.type, l.handler, l.capture);
      event.currentTarget = this;
      l.handler.call(this, event);
    }
  }

  /** Targets above this one, nearest first: ancestors, then document and window when attached. */
  _eventPath() {
    const { document: doc, window: win } = this._env;
    if (this === win) return [];
    if (this === doc) return [win];
    const path = [];
    let node = this;
    while (node.parentNode) {
      node = node.parentNode;
      path.push(node);
    }
    if (node === doc?.documentElement) path.push(doc, win);
    return path;
  }

  /** Capture phase from window down, then the target, then the bubble phase when `bubbles` is set. */
  dispatchEvent(evt) {
    const event = evt && typeof evt === 'object' ? evt : { type: String(evt) };
    if (!event.target) event.target = this;
    if (typeof event.preventDefault !== 'function') event.preventDefault = () => {};
    if (typeof event.stopPropagation !== 'function') {
      event.stopPropagation = () => {
        event._stopped = true;
      };
    }
    const path = this._eventPath();
    for (const node of [...path].reverse()) {
      if (!event._stopped) node._invoke(event, 'capture');
    }
    if (!event._stopped) this._invoke(event, 'target');
    if (event.bubbles) {
      for (const node of path) {
        if (!event._stopped) node._invoke(event, 'bubble');
      }
    }
    return true;
  }
}

class FakeText {
  constructor(text) {
    this.nodeType = 3;
    this.textContent = String(text);
    this.parentNode = null;
  }
}

class FakeElement extends FakeEventTarget {
  constructor(env, tagName, namespace = null) {
    super(env);
    this.nodeType = 1;
    this.tagName = namespace ? String(tagName) : String(tagName).toUpperCase();
    this.namespaceURI = namespace;
    this.childNodes = [];
    this.parentNode = null;
    this._attrs = new Map();
    this._styleWrites = 0;
    this.style = createStyle(env, this);
    this._computed = {};
    this.clientWidth = 0;
    this.clientHeight = 0;
    this._rect = null;
    this.value = undefined;
    if (this.tagName === 'CANVAS') {
      this._width = 300;
      this._height = 150;
      this._widthWrites = 0;
      this._ctx = null;
      env.counters.canvasesCreated++;
      env.canvases.push(this);
    }
    if (this.tagName === 'INPUT' || this.tagName === 'TEXTAREA') this.value = '';
  }

  // --- canvas ---------------------------------------------------------------
  get width() {
    return this._width;
  }
  set width(v) {
    this._width = Number(v);
    this._widthWrites++;
    this._env.counters.canvasResizes++;
  }
  get height() {
    return this._height;
  }
  set height(v) {
    this._height = Number(v);
  }
  getContext(kind) {
    if (this.tagName !== 'CANVAS' || kind !== '2d') return null;
    if (!this._ctx) this._ctx = createMockCanvasContext(this);
    return this._ctx;
  }

  // --- attributes -----------------------------------------------------------
  get id() {
    return this._attrs.get('id') ?? '';
  }
  set id(v) {
    this.setAttribute('id', v);
  }
  get className() {
    return this._attrs.get('class') ?? '';
  }
  set className(v) {
    this.setAttribute('class', v);
  }
  get classList() {
    const el = this;
    const read = () => el.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c) => read().includes(c),
      add: (...cs) => {
        el.className = Array.from(new Set([...read(), ...cs])).join(' ');
      },
      remove: (...cs) => {
        el.className = read().filter((c) => !cs.includes(c)).join(' ');
      },
      toggle: (c, force) => {
        const has = read().includes(c);
        const want = force === undefined ? !has : Boolean(force);
        if (want && !has) el.className = [...read(), c].join(' ');
        if (!want && has) el.className = read().filter((x) => x !== c).join(' ');
        return want;
      }
    };
  }
  setAttribute(name, value) {
    this._attrs.set(name, String(value));
    this._env.counters.attributeWrites++;
    this._env._notifyAttribute(this, name);
  }
  getAttribute(name) {
    return this._attrs.has(name) ? this._attrs.get(name) : null;
  }
  hasAttribute(name) {
    return this._attrs.has(name);
  }
  removeAttribute(name) {
    if (this._attrs.delete(name)) this._env._notifyAttribute(this, name);
  }
  get title() {
    return this._attrs.get('title') ?? '';
  }
  set title(v) {
    this.setAttribute('title', v);
  }
  get type() {
    return this._attrs.get('type') ?? '';
  }
  set type(v) {
    this.setAttribute('type', v);
  }
  get disabled() {
    return this._attrs.has('disabled');
  }
  set disabled(v) {
    if (v) this.setAttribute('disabled', '');
    else this.removeAttribute('disabled');
  }
  get tabIndex() {
    return Number(this._attrs.get('tabindex') ?? -1);
  }
  set tabIndex(v) {
    this.setAttribute('tabindex', v);
  }

  // --- tree -----------------------------------------------------------------
  get children() {
    return this.childNodes.filter((n) => n.nodeType === 1);
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get isConnected() {
    const root = this._env.document.documentElement;
    let node = this;
    while (node) {
      if (root && node === root) return true;
      node = node.parentNode;
    }
    return false;
  }
  _detach(notify = true) {
    const parent = this.parentNode;
    if (!parent) return;
    const at = parent.childNodes.indexOf(this);
    if (at >= 0) parent.childNodes.splice(at, 1);
    this.parentNode = null;
    if (notify) this._env._notifyChildList(parent, [], [this]);
  }
  insertBefore(node, ref) {
    if (node.parentNode) FakeElement.prototype._detach.call(node, true);
    const at = ref ? this.childNodes.indexOf(ref) : -1;
    if (at >= 0) this.childNodes.splice(at, 0, node);
    else this.childNodes.push(node);
    node.parentNode = this;
    this._env._notifyChildList(this, [node], []);
    return node;
  }
  appendChild(node) {
    return this.insertBefore(node, null);
  }
  append(...nodes) {
    for (const n of nodes) this.appendChild(typeof n === 'string' ? new FakeText(n) : n);
  }
  removeChild(node) {
    if (node.parentNode === this) FakeElement.prototype._detach.call(node, true);
    return node;
  }
  remove() {
    this._detach(true);
  }
  contains(node) {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  _descendants(out = []) {
    for (const child of this.childNodes) {
      if (child.nodeType !== 1) continue;
      out.push(child);
      child._descendants(out);
    }
    return out;
  }
  querySelectorAll(selector) {
    const alts = parseSelector(selector);
    return this._descendants().filter((el) => alts.some((steps) => matchesSteps(el, steps)));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  matches(selector) {
    return matchesSelector(this, selector);
  }
  closest(selector) {
    let node = this;
    while (node && node.nodeType === 1) {
      if (matchesSelector(node, selector)) return node;
      node = node.parentNode;
    }
    return null;
  }

  // --- text -----------------------------------------------------------------
  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(v) {
    const removed = this.childNodes;
    for (const n of removed) n.parentNode = null;
    const added = v === null || v === undefined || v === '' ? [] : [new FakeText(v)];
    for (const n of added) n.parentNode = this;
    this.childNodes = added;
    if (removed.length || added.length) this._env._notifyChildList(this, added, removed);
  }
  /** Layout-dependent read in real browsers: counted so tests can assert how often it happens. */
  get innerText() {
    this._env.counters.innerTextReads++;
    this._env.counters.layoutReads++;
    return this.textContent;
  }
  set innerText(v) {
    this.textContent = v;
  }

  // --- geometry -------------------------------------------------------------
  getBoundingClientRect() {
    this._env.counters.layoutReads++;
    const r = this._rect || { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
    return { ...r, right: r.left + r.width, bottom: r.top + r.height };
  }
  focus() {
    if (this.disabled) return; // browsers ignore focus() on a disabled control
    this._env.document.activeElement = this;
  }
  click() {
    this.dispatchEvent({ type: 'click', bubbles: true });
  }
}

const DEFAULT_COMPUTED = Object.freeze({
  position: 'static',
  zIndex: 'auto',
  display: 'block',
  visibility: 'visible',
  backgroundColor: 'rgba(0, 0, 0, 0)',
  borderTopLeftRadius: '20px',
  borderTopRightRadius: '20px',
  borderBottomLeftRadius: '20px',
  borderBottomRightRadius: '20px',
  paddingTop: '0px',
  content: 'none'
});

class FakeObserver {
  constructor(env, kind, callback) {
    this._env = env;
    this.kind = kind;
    this.callback = callback;
    this.targets = [];
    this.connected = false;
    env.observers.push(this);
  }
  observe(target, options = {}) {
    if (!target || typeof target !== 'object') {
      // Browsers throw here; so do we, so that observing a not-yet-parsed <body> is caught by tests.
      throw new TypeError(`Failed to execute 'observe': parameter 1 is not of type 'Node' (${this.kind} observer)`);
    }
    this.targets.push({ target, options });
    this.connected = true;
  }
  unobserve(target) {
    this.targets = this.targets.filter((t) => t.target !== target);
    if (this.targets.length === 0) this.connected = false;
  }
  disconnect() {
    this.targets = [];
    this.connected = false;
  }
  takeRecords() {
    return [];
  }
  /** Invoke the observer callback the way the browser would. */
  trigger(entries = []) {
    if (!this.connected) return;
    this.callback(entries, this);
  }
}

/**
 * Install a fake window/document on globalThis. Returns the environment handle; call env.uninstall()
 * (or use `t.after(() => env.uninstall())`) to restore the previous globals.
 */
export function installFakeDom({
  devicePixelRatio = 1,
  focused = true,
  hidden = false,
  reducedMotion = false,
  withPath2D = false,
  autoMutationRecords = false,
  documentReady = true
} = {}) {
  const env = {
    counters: {
      listenersAdded: 0,
      listenersRemoved: 0,
      styleWrites: 0,
      attributeWrites: 0,
      innerTextReads: 0,
      layoutReads: 0,
      computedStyleReads: 0,
      canvasesCreated: 0,
      canvasResizes: 0,
      rafRequested: 0,
      timeoutsRequested: 0,
      intervalsRequested: 0
    },
    canvases: [],
    observers: [],
    now: 1000,
    autoMutationRecords
  };

  // ---- virtual clock -------------------------------------------------------
  let seq = 0;
  const rafQueue = new Map();
  let rafBatch = null; // frame currently being run
  const timers = new Map();

  const windowTarget = new FakeEventTarget(env);
  const documentTarget = new FakeEventTarget(env);

  const mediaQueries = new Map();
  function matchMedia(query) {
    let mq = mediaQueries.get(query);
    if (!mq) {
      mq = new FakeEventTarget(env);
      mq.media = query;
      mq.matches = /prefers-reduced-motion/.test(query) ? env.reducedMotion : false;
      mediaQueries.set(query, mq);
    }
    return mq;
  }

  const win = Object.assign(windowTarget, {
    devicePixelRatio,
    innerWidth: 1280,
    innerHeight: 800,
    matchMedia,
    getComputedStyle(el, pseudo = null) {
      env.counters.computedStyleReads++;
      const own = pseudo ? el?._computedPseudo?.[pseudo] || {} : el?._computed || {};
      const inline = {};
      if (!pseudo && el?.style) {
        for (const key of ['position', 'zIndex', 'display', 'visibility']) {
          const val = el.style[key];
          if (val) inline[key] = val;
        }
      }
      return { ...DEFAULT_COMPUTED, ...own, ...inline };
    },
    requestAnimationFrame(cb) {
      const id = ++seq;
      env.counters.rafRequested++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id) {
      rafQueue.delete(id);
      rafBatch?.delete(id);
    },
    setTimeout(cb, ms = 0, ...args) {
      const id = ++seq;
      env.counters.timeoutsRequested++;
      timers.set(id, { cb, args, at: env.now + Math.max(0, Number(ms) || 0), every: 0 });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    setInterval(cb, ms = 0, ...args) {
      const id = ++seq;
      const every = Math.max(1, Number(ms) || 0);
      env.counters.intervalsRequested++;
      timers.set(id, { cb, args, at: env.now + every, every });
      return id;
    },
    clearInterval(id) {
      timers.delete(id);
    }
  });

  const doc = Object.assign(documentTarget, {
    hidden,
    activeElement: null,
    hasFocus: () => env.focused,
    createElement: (tag) => new FakeElement(env, tag),
    createElementNS: (ns, tag) => new FakeElement(env, tag, ns),
    createTextNode: (text) => new FakeText(text),
    getElementById(id) {
      if (!doc.documentElement) return null;
      return doc.documentElement._descendants().find((el) => el.id === id) || null;
    },
    querySelector: (sel) => (doc.documentElement ? doc.documentElement.querySelector(sel) : null),
    querySelectorAll: (sel) => (doc.documentElement ? doc.documentElement.querySelectorAll(sel) : [])
  });
  Object.defineProperty(doc, 'visibilityState', { get: () => (doc.hidden ? 'hidden' : 'visible') });

  env.focused = focused;
  env.reducedMotion = reducedMotion;
  env.window = win;
  env.document = doc;

  doc.documentElement = null;
  doc.head = null;
  doc.body = null;
  doc.readyState = 'loading';
  win.document = doc;

  /**
   * Create <html>/<head>/<body> and fire DOMContentLoaded. With `documentReady: false` the document starts
   * out the way a CDP new-document script sees it (no elements at all) until this is called.
   */
  env.finishDocumentLoad = () => {
    if (doc.documentElement) return;
    doc.documentElement = new FakeElement(env, 'html');
    doc.head = new FakeElement(env, 'head');
    doc.body = new FakeElement(env, 'body');
    doc.documentElement.childNodes.push(doc.head, doc.body);
    doc.head.parentNode = doc.documentElement;
    doc.body.parentNode = doc.documentElement;
    doc.readyState = 'interactive';
    doc.dispatchEvent({ type: 'DOMContentLoaded' });
    doc.readyState = 'complete';
  };

  // ---- mutation plumbing (opt-in automatic records) --------------------------
  env._notifyChildList = (parent, added, removed) => {
    if (!env.autoMutationRecords) return;
    for (const obs of env.observers) {
      if (obs.kind !== 'mutation' || !obs.connected) continue;
      for (const { target, options } of obs.targets) {
        if (!options.childList) continue;
        const inScope = target === parent || (options.subtree && target.contains?.(parent));
        if (inScope) {
          env._queueRecord(obs, { type: 'childList', target: parent, addedNodes: added, removedNodes: removed });
          break;
        }
      }
    }
  };
  env._notifyAttribute = (el, name) => {
    if (!env.autoMutationRecords) return;
    for (const obs of env.observers) {
      if (obs.kind !== 'mutation' || !obs.connected) continue;
      for (const { target, options } of obs.targets) {
        if (!options.attributes) continue;
        if (options.attributeFilter && !options.attributeFilter.includes(name)) continue;
        const inScope = target === el || (options.subtree && target.contains?.(el));
        if (inScope) {
          env._queueRecord(obs, { type: 'attributes', target: el, attributeName: name, addedNodes: [], removedNodes: [] });
          break;
        }
      }
    }
  };
  const pendingRecords = new Map();
  env._queueRecord = (obs, record) => {
    if (!pendingRecords.has(obs)) pendingRecords.set(obs, []);
    pendingRecords.get(obs).push(record);
  };
  /** Deliver queued MutationObserver records (the microtask checkpoint in a real browser). */
  env.flushMutations = () => {
    let delivered = 0;
    for (let guard = 0; guard < 50 && pendingRecords.size > 0; guard++) {
      const batch = Array.from(pendingRecords.entries());
      pendingRecords.clear();
      for (const [obs, records] of batch) {
        if (!obs.connected) continue;
        delivered += records.length;
        obs.callback(records, obs);
      }
    }
    return delivered;
  };

  // ---- clock controls --------------------------------------------------------
  /** Run every requestAnimationFrame callback queued so far, as one frame at the current time. */
  env.runFrame = () => {
    rafBatch = new Map(rafQueue);
    rafQueue.clear();
    let ran = 0;
    // Map iteration skips entries deleted meanwhile: a callback cancelled earlier in the frame does not run.
    for (const cb of rafBatch.values()) {
      ran++;
      cb(env.now);
    }
    rafBatch = null;
    return ran;
  };
  /** Advance virtual time, firing due timers in order. Does not run animation frames. */
  env.advance = (ms) => {
    const target = env.now + ms;
    for (let guard = 0; guard < 100000; guard++) {
      let nextId = null;
      let nextAt = Infinity;
      for (const [id, t] of timers) {
        if (t.at <= target && t.at < nextAt) {
          nextAt = t.at;
          nextId = id;
        }
      }
      if (nextId === null) break;
      const t = timers.get(nextId);
      env.now = Math.max(env.now, t.at);
      if (t.every > 0) t.at += t.every;
      else timers.delete(nextId);
      t.cb(...t.args);
    }
    env.now = target;
  };
  /** Simulate `frames` display refreshes spaced `frameMs` apart (timers fire between frames). */
  env.runFrames = (frames, frameMs = 1000 / 60) => {
    let ran = 0;
    for (let i = 0; i < frames; i++) {
      env.advance(frameMs);
      ran += env.runFrame();
    }
    return ran;
  };
  /** Deliver pending mutation records, let `ms` of timers elapse, then deliver what those produced. */
  env.settle = (ms = 0) => {
    env.flushMutations();
    env.advance(ms);
    env.flushMutations();
  };
  env.pending = () => {
    let timeouts = 0;
    let intervals = 0;
    for (const t of timers.values()) {
      if (t.every > 0) intervals++;
      else timeouts++;
    }
    return { raf: rafQueue.size, timeouts, intervals };
  };
  env.activeObservers = (kind = null) => env.observers.filter((o) => o.connected && (!kind || o.kind === kind));
  env.liveListeners = () => env.counters.listenersAdded - env.counters.listenersRemoved;
  env.setFocused = (value) => {
    env.focused = Boolean(value);
    win.dispatchEvent({ type: value ? 'focus' : 'blur' });
  };
  env.setHidden = (value) => {
    doc.hidden = Boolean(value);
    doc.dispatchEvent({ type: 'visibilitychange' });
  };
  env.setReducedMotion = (value) => {
    env.reducedMotion = Boolean(value);
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    mq.matches = env.reducedMotion;
    mq.dispatchEvent({ type: 'change', matches: mq.matches, media: mq.media });
  };
  /**
   * Replace the text of an input the way one keystroke does in a browser: the DOM changes, 'input' fires,
   * MutationObservers watching the node are notified, then 'keyup' fires.
   */
  env.typeInto = (input, text) => {
    if ('value' in input && input.tagName === 'TEXTAREA') input.value = text;
    else input.textContent = text;
    input.dispatchEvent({ type: 'input', bubbles: true });
    for (const obs of env.observers) {
      if (obs.kind === 'mutation' && obs.connected && obs.targets.some((t) => t.target === input)) {
        obs.callback([{ type: 'characterData', target: input, addedNodes: [], removedNodes: [] }], obs);
      }
    }
    input.dispatchEvent({ type: 'keyup', bubbles: true });
  };

  // ---- globals ---------------------------------------------------------------
  const globals = {
    window: win,
    document: doc,
    MutationObserver: class extends FakeObserver {
      constructor(cb) {
        super(env, 'mutation', cb);
      }
    },
    ResizeObserver: class extends FakeObserver {
      constructor(cb) {
        super(env, 'resize', cb);
      }
    },
    IntersectionObserver: class extends FakeObserver {
      constructor(cb, options = {}) {
        super(env, 'intersection', cb);
        this.options = options;
      }
    },
    performance: { now: () => env.now },
    navigator: { language: 'en-US', clipboard: { writeText: async () => {} } },
    localStorage: (() => {
      const store = new Map();
      return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => {
          store.set(k, String(v));
          env.counters.localStorageWrites = (env.counters.localStorageWrites || 0) + 1;
        },
        removeItem: (k) => store.delete(k)
      };
    })()
  };
  if (withPath2D) {
    globals.Path2D = class {
      constructor() {
        this.ops = 0;
      }
      moveTo() {
        this.ops++;
      }
      lineTo() {
        this.ops++;
      }
      closePath() {}
    };
  }
  // window !== globalThis here, so the browser functions are installed on both: production code that calls
  // a bare setTimeout() must land on the virtual clock too, not on Node's real one.
  for (const name of [
    'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame',
    'cancelAnimationFrame', 'getComputedStyle', 'matchMedia'
  ]) {
    globals[name] = win[name];
  }
  win.localStorage = globals.localStorage;
  win.navigator = globals.navigator;

  const saved = new Map();
  for (const [key, value] of Object.entries(globals)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true, enumerable: false });
  }
  if (!withPath2D) {
    saved.set('Path2D', Object.getOwnPropertyDescriptor(globalThis, 'Path2D'));
    delete globalThis.Path2D;
  }

  env.uninstall = () => {
    for (const [key, desc] of saved) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  };

  /**
   * Build a composer-shaped subtree (`outer > card > input`) attached to <body>, mirroring the structure the
   * plugin targets in the host app.
   */
  if (documentReady) env.finishDocumentLoad();

  env.createComposer = ({ width = 600, height = 110, contentEditable = true, classes = true } = {}) => {
    const outer = doc.createElement('div');
    const card = doc.createElement('div');
    const input = doc.createElement(contentEditable ? 'div' : 'textarea');
    if (classes) {
      outer.className = 'surface-composer';
      card.className = 'surface-composer-card';
    }
    if (contentEditable) input.setAttribute('contenteditable', 'true');
    outer.clientWidth = width;
    outer.clientHeight = height + 2;
    card.clientWidth = width;
    card.clientHeight = height;
    outer._rect = { left: 100, top: 400, width, height: height + 2 };
    card.appendChild(input);
    outer.appendChild(card);
    doc.body.appendChild(outer);
    return { outer, card, input };
  };
  /** Size the wrappers the engine inserts so its layout reads see a real box. */
  env.sizeEngineWrappers = ({ outer, card }) => {
    for (const el of [...outer.children, ...card.children]) {
      if (el.hasAttribute('data-ag-hf-role')) {
        el.clientWidth = el.parentNode.clientWidth;
        el.clientHeight = el.parentNode.clientHeight;
      }
    }
  };

  return env;
}
