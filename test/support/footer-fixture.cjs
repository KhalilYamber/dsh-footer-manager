'use strict';
/**
 * 共享测试夹具：DOM / React / 调度器 / MutationObserver 桩。
 *
 * 只做「浏览器行为的替身」，不跑任何真实桌面交互。各 *.test.cjs 通过它装载
 * lib/client.js 并驱动 apply / 渲染 / 同步 / 卸载。
 */
const fs = require('fs');
const path = require('path');

// ── 选择器匹配（覆盖 lib/client.js 用到的形态）──────────────────────
function camelFromDash(name) {
  return name.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); });
}

function attrValue(el, name) {
  if (el.getAttribute && el.getAttribute(name) != null) return el.getAttribute(name);
  if (name.indexOf('data-') === 0) {
    const camel = camelFromDash(name.slice(5));
    if (el.dataset && el.dataset[camel] !== undefined) return String(el.dataset[camel]);
  }
  return null;
}

function matches(el, sel) {
  if (!el || typeof el !== 'object') return false;
  const s = String(sel).trim();
  if (s.includes(',')) return s.split(',').some((part) => matches(el, part));
  let i = 0;
  let tag = null;
  if (/^[a-zA-Z]/.test(s)) {
    const m = s.match(/^([a-zA-Z][a-zA-Z0-9]*)/);
    tag = m[1].toLowerCase();
    i = m[1].length;
  }
  if (tag && (!el.tagName || el.tagName.toLowerCase() !== tag)) return false;
  const classes = (el.className || '').split(/\s+/).filter(Boolean);
  while (i < s.length) {
    const ch = s[i];
    if (ch === '.') {
      const m = s.slice(i + 1).match(/^([a-zA-Z0-9_-]+)/);
      if (!m || classes.indexOf(m[1]) === -1) return false;
      i += 1 + m[1].length;
    } else if (ch === '[') {
      const end = s.indexOf(']', i);
      if (end === -1) return false;
      const inner = s.slice(i + 1, end);
      const eq = inner.indexOf('=');
      let name;
      let want;
      if (eq === -1) {
        name = inner.trim();
        want = undefined;
      } else {
        name = inner.slice(0, eq).trim();
        let v = inner.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        want = v;
      }
      if (want === undefined) {
        const has = el.hasAttribute ? el.hasAttribute(name) : attrValue(el, name) != null;
        if (!has) return false;
      } else if (attrValue(el, name) !== want) {
        return false;
      }
      i = end + 1;
    } else {
      i += 1;
    }
  }
  return true;
}

function querySelector(el, sel) {
  for (const c of (el.children || [])) {
    if (matches(c, sel)) return c;
    const found = querySelector(c, sel);
    if (found) return found;
  }
  return null;
}

function querySelectorAll(el, sel, out) {
  out = out || [];
  for (const c of (el.children || [])) {
    if (matches(c, sel)) out.push(c);
    querySelectorAll(c, sel, out);
  }
  return out;
}

// ── DOM 元素桩 ─────────────────────────────────────────────────────
function makeEl(tag, text, cls, attrs) {
  const el = {
    nodeType: 1,
    tagName: (tag || 'div').toUpperCase(),
    className: cls || '',
    textContent: text || '',
    style: {},
    dataset: {},
    children: [],
    parent: null,
    attrs: {},
    clicked: 0,
  };
  Object.defineProperty(el, 'parentElement', { get: () => el.parent });
  el.appendChild = function (c) { c.parent = el; el.children.push(c); return c; };
  el.removeChild = function (c) {
    const i = el.children.indexOf(c);
    if (i >= 0) { el.children.splice(i, 1); c.parent = null; }
    return c;
  };
  el.remove = function () { if (el.parent) el.parent.removeChild(el); };
  el.setAttribute = function (k, v) { el.attrs[k] = String(v); };
  el.getAttribute = function (k) { return Object.prototype.hasOwnProperty.call(el.attrs, k) ? el.attrs[k] : null; };
  el.removeAttribute = function (k) { delete el.attrs[k]; };
  el.hasAttribute = function (k) { return Object.prototype.hasOwnProperty.call(el.attrs, k); };
  el.contains = function (node) {
    if (node === el) return true;
    for (const c of el.children) if (c.contains(node)) return true;
    return false;
  };
  el.matches = function (sel) { return matches(el, sel); };
  el.querySelector = function (sel) { return querySelector(el, sel); };
  el.querySelectorAll = function (sel) { return querySelectorAll(el, sel); };
  el.getBoundingClientRect = function () { return { x: 0, y: 0, width: 36, height: 36, left: 12, top: 700, bottom: 736 }; };
  el.click = function () { el.clicked += 1; };
  el.addEventListener = function () {};
  el.removeEventListener = function () {};
  if (attrs) Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
  return el;
}

// ── 调度器：显式释放待执行任务，便于断言「合并为一次同步」──────────
function makeScheduler() {
  const timers = [];
  let nextId = 1;
  return {
    setTimeout(fn, ms) { const id = nextId++; timers.push({ id, fn, ms, interval: false }); return id; },
    clearTimeout(id) { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    setInterval(fn, ms) { const id = nextId++; timers.push({ id, fn, ms, interval: true }); return id; },
    clearInterval(id) { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    runAll() { const pending = timers.splice(0); pending.forEach(t => t.fn()); },
    runNext() { const t = timers.shift(); if (t) t.fn(); },
    pendingCount() { return timers.length; },
    intervalCount() { return timers.filter(t => t.interval).length; },
  };
}

// ── 环境组装：document / window / store ────────────────────────────
function createEnv(opts) {
  opts = opts || {};
  const store = { v: Object.assign({}, opts.store || {}) };
  const head = makeEl('head');
  const body = makeEl('body');
  const styleNodes = [];
  const scheduler = makeScheduler();
  const calls = [];

  function search(root, sel, out) {
    if (matches(root, sel)) out.push(root);
    for (const c of root.children) search(c, sel, out);
  }

  const document = {
    hidden: false,
    head, body,
    createElement(t) { const n = makeEl(t); if (t === 'style') styleNodes.push(n); return n; },
    querySelector(sel) {
      if (opts.onQuerySelector) opts.onQuerySelector(sel);
      let out = [];
      search(head, sel, out);
      if (out.length) return out[0];
      out = [];
      search(body, sel, out);
      return out.length ? out[0] : null;
    },
    querySelectorAll(sel) { const out = []; search(head, sel, out); search(body, sel, out); return out; },
    getElementById(id) {
      const seen = [];
      search(body, '[id="' + id + '"]', seen);
      return seen[0] || null;
    },
    addEventListener() {}, removeEventListener() {},
  };

  const window = {
    innerHeight: 800,
    innerWidth: 1200,
    localStorage: {
      setItem(k, v) { store.v[k] = String(v); calls.push(['setItem', k, String(v)]); },
      getItem(k) { return Object.prototype.hasOwnProperty.call(store.v, k) ? store.v[k] : null; },
    },
    addEventListener() {}, removeEventListener() {},
    setTimeout: (fn, ms) => scheduler.setTimeout(fn, ms),
    clearTimeout: (id) => scheduler.clearTimeout(id),
    setInterval: (fn, ms) => scheduler.setInterval(fn, ms),
    clearInterval: (id) => scheduler.clearInterval(id),
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', overflow: 'visible' }),
  };

  return { document, window, head, body, styleNodes, store, scheduler, calls };
}

// ── React 桩 ──────────────────────────────────────────────────────
function createReact() {
  const rt = { state: [], idx: 0, effects: [], stateWrites: 0 };
  const react = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids }),
    useState(init) {
      const i = rt.idx++;
      const state = rt.state;
      if (!(i in state)) state[i] = typeof init === 'function' ? init() : init;
      return [state[i], function (v) {
        rt.stateWrites += 1;
        state[i] = typeof v === 'function' ? v(state[i]) : v;
      }];
    },
    useRef(v) { const i = rt.idx++; if (!(i in rt.state)) rt.state[i] = { current: v }; return rt.state[i]; },
    useEffect(fn) { rt.effects.push(fn); },
    useCallback(fn) { rt.idx++; return fn; },
    useMemo(fn) { rt.idx++; return fn(); },
  };
  const reactDom = { createPortal: (el) => el };
  return { react, reactDom, rt };
}

function runEffects(rt) {
  const fns = rt.effects.splice(0);
  const disposers = [];
  for (const fn of fns) {
    const d = fn();
    if (typeof d === 'function') disposers.push(d);
  }
  return disposers;
}

// ── 装载 lib/client.js ─────────────────────────────────────────────
function loadModule(react, reactDom) {
  let captured = null;
  const prev = global.window.__ModuleLoader__;
  global.window.__ModuleLoader__ = { load: (def) => { captured = def; } };
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'lib', 'client.js'), 'utf8');
  eval(src);
  global.window.__ModuleLoader__ = prev;
  if (!captured) throw new Error('模块没有调用 __ModuleLoader__.load');
  return captured.factory(function (name) {
    if (name === 'react') return react;
    if (name === 'react-dom') return reactDom;
    throw new Error('未预期的 require: ' + name);
  });
}

// ── 树遍历与渲染辅助 ──────────────────────────────────────────────
function nodes(node) {
  const out = [];
  (function scan(n, d) {
    if (!n || d > 14) return;
    if (Array.isArray(n)) { n.forEach(x => scan(x, d)); return; }
    if (typeof n !== 'object') return;
    out.push(n);
    (n.kids || []).forEach(k => scan(k, d + 1));
    if (n.props) Object.keys(n.props).forEach(key => { const v = n.props[key]; if (v && typeof v === 'object') scan(v, d + 1); });
  })(node, 0);
  return out;
}

function deepText(n) {
  if (n === null || n === undefined) return '';
  if (typeof n === 'string') return n + ' ';
  if (Array.isArray(n)) return n.map(deepText).join('');
  if (typeof n !== 'object') return '';
  let out = '';
  (n.kids || []).forEach(k => { out += deepText(k); });
  return out;
}

function findPanel(tree) {
  let found = null;
  (function walk(n, d) {
    if (!n || d > 8 || found) return;
    if (Array.isArray(n)) { n.forEach(x => walk(x, d)); return; }
    if (typeof n !== 'object') return;
    if (typeof n.type === 'function' && n.type.name === 'Panel') { found = n; return; }
    (n.kids || []).forEach(k => walk(k, d + 1));
  })(tree, 0);
  return found;
}

/** 挂载入口组件：open=true 时让抽屉展开（桩环境下 open 是第 0 个 state）。 */
function mountFooter(rt, comp, open) {
  rt.state = []; rt.idx = 0; rt.effects = [];
  if (open) rt.state[0] = true;
  const tree = comp();
  const disposers = runEffects(rt);
  return { tree, disposers };
}

/** 渲染 Panel：重置 state 后先跑一遍收集 effect，再返回一棵树。 */
function makeRender(rt, Panel, props) {
  return function render() {
    rt.state = []; rt.idx = 0; rt.effects = [];
    Panel(props);
    runEffects(rt);
    rt.idx = 0;
    return Panel(props);
  };
}

// ── MutationObserver 桩：捕获真实注册回调与 observe 目标 ───────────
function makeObserverStub() {
  const instances = [];
  function MutationObserver(callback) {
    this.callback = callback;
    this.target = null;
    this.options = null;
    this.disconnected = false;
    instances.push(this);
  }
  MutationObserver.prototype.observe = function (target, options) {
    this.target = target;
    this.options = options;
  };
  MutationObserver.prototype.disconnect = function () {
    this.disconnected = true;
  };
  MutationObserver.prototype.fire = function (records) {
    this.callback(records, this);
  };
  MutationObserver.instances = instances;
  return MutationObserver;
}

function mutationRecord(type, target, added, removed, attributeName) {
  return {
    type,
    target,
    addedNodes: added || [],
    removedNodes: removed || [],
    attributeName: attributeName || null,
  };
}

/** 一个带 data-slot 的底栏插槽，便于 querySelector 真实命中。 */
function makeSlot() {
  return makeEl('div', '', 'slot', { 'data-slot': 'sidebar.footer.action' });
}

/** 管家自己的那一格：内部含 .dfm_entry。 */
function makeSelfRow() {
  const row = makeEl('div', '', 'dfm_entryRow');
  row.appendChild(makeEl('button', '', 'dfm_entry'));
  return row;
}

module.exports = {
  makeEl,
  makeSlot,
  makeSelfRow,
  createEnv,
  createReact,
  runEffects,
  loadModule,
  nodes,
  deepText,
  findPanel,
  mountFooter,
  makeRender,
  makeObserverStub,
  mutationRecord,
  matches,
};
