'use strict';
const assert = require('node:assert/strict');
const fx = require('./support/footer-fixture.cjs');

// v0.9.0 已修 bug 的属性测试：DSH 0.2.3-alpha.2 起，list 插槽的贡献被
// display:contents 的 [data-slot-item] 包了一层；旧版收窄/布局修复样式只命中
// 这层没有盒子的包装，真正的 flex 子项完全没被覆盖。
// 不变式：对任意条数、任意标签的贡献，在旧版直接结构与当前 [data-slot-item]
// 结构下，两条布局 CSS 命中的节点集合都恰好等于真正参与 flex 排版的子项集合。

const env = fx.createEnv({});
global.window = env.window;
global.document = env.document;

const { react, reactDom, rt } = fx.createReact();
const mod = fx.loadModule(react, reactDom);
let registered = null;
mod.apply({
  slots: {
    inject: (slot, factory) => factory(),
    register: (opts, comp) => {
      registered = { opts, comp };
      return () => {};
    },
  },
  effect: () => {},
});
assert.ok(registered);

const styleText = (id) => {
  const node = env.styleNodes.find((item) => item.dataset.pluginCss === id);
  return node ? node.textContent : null;
};

const { tree, disposers } = fx.mountFooter(rt, registered.comp, true);
const panelEl = fx.findPanel(tree);
assert.ok(panelEl, '抽屉面板应当正常出现');
const renderPanel = fx.makeRender(rt, panelEl.type, panelEl.props);
let panelTree = renderPanel();
const fixToggle = fx.nodes(panelTree)
  .find((n) => n.type === 'button' && (n.kids || []).join('') === '布局修复：关');
assert.ok(fixToggle, '抽屉里应当有布局修复开关');

const narrowText = styleText('dsh-footer-manager/narrow');
assert.ok(narrowText, '默认开启的收窄样式应当已注入');
assert.match(narrowText, /width:auto!important/);
assert.match(narrowText, /max-width:max-content!important/);
assert.match(narrowText, /flex:0 0 auto!important/);

fixToggle.props.onClick();
const fixText = styleText('dsh-footer-manager/fix');
assert.ok(fixText, '开启布局修复后应当注入样式');
const fixRules = fixText.split('\n').filter(Boolean);
assert.equal(fixRules.length, 2, '布局修复应包含插槽规则与子项规则两条');
assert.match(fixRules[0], /^\[data-slot="sidebar\.footer\.action"\]\{display:flex!important/);

const selectorsOf = (rule) => {
  const brace = rule.indexOf('{');
  assert.ok(brace > 0, `规则缺少声明块：${rule}`);
  return rule.slice(0, brace).split(',').map((s) => s.trim()).filter(Boolean);
};
const narrowSelectors = selectorsOf(narrowText);
const fixEntryRule = fixRules.find((line) => line.includes('flex:0 0 auto!important'));
assert.ok(fixEntryRule);
const fixSelectors = selectorsOf(fixEntryRule);

// 只实现本插件生成的选择器所用到的文法：后代仅直接子代 `>`、属性选择器、`*`、`:not([attr])`。
// 与插件代码独立，避免用同一段字符串拼接逻辑自证正确。
function matchesCompound(node, compound) {
  let rest = compound.trim();
  if (!rest) return false;
  const notAttr = /:not\(\[([a-zA-Z0-9_-]+)\]\)/g;
  let match;
  while ((match = notAttr.exec(rest)) !== null) {
    if (Object.prototype.hasOwnProperty.call(node.attrs, match[1])) return false;
  }
  rest = rest.replace(/:not\(\[[a-zA-Z0-9_-]+\]\)/g, '');
  const tag = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(rest);
  if (tag) {
    if (node.tag.toLowerCase() !== tag[0].toLowerCase()) return false;
    rest = rest.slice(tag[0].length);
  }
  if (rest.startsWith('*')) rest = rest.slice(1);
  const attr = /\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g;
  let consumed = 0;
  while ((match = attr.exec(rest)) !== null) {
    if (match.index !== consumed) return false;
    consumed = attr.lastIndex;
    const name = match[1];
    const value = match[2];
    if (value === undefined) {
      if (!Object.prototype.hasOwnProperty.call(node.attrs, name)) return false;
    } else if (node.attrs[name] !== value) {
      return false;
    }
  }
  return consumed === rest.length;
}

function matchesSelector(node, selector) {
  const parts = selector.split('>').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  let current = node;
  if (!matchesCompound(current, parts[parts.length - 1])) return false;
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    current = current.parent;
    if (!current || !matchesCompound(current, parts[i])) return false;
  }
  return true;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(0x51a7c55);
const makeEl = (tag, attrs, display) => ({ tag, attrs: { ...attrs }, display, children: [], parent: null });
function append(parent, child) {
  child.parent = parent;
  parent.children.push(child);
  return child;
}
function descendants(root) {
  const out = [];
  (function walk(node) {
    for (const child of node.children) {
      out.push(child);
      walk(child);
    }
  })(root);
  return out;
}
// display:contents 的节点不生成盒子，其子项被提升到最近的 flex 容器里参与排版。
function flexItems(contentsRoot) {
  const out = [];
  for (const child of contentsRoot.children) {
    if (child.display === 'contents') out.push(...flexItems(child));
    else out.push(child);
  }
  return out;
}

const TAGS = ['button', 'div', 'a'];
const CASES = 240;
let checks = 0;

for (let index = 0; index < CASES; index += 1) {
  const legacy = index % 3 === 0;
  const slot = makeEl('div', {
    'data-plugin': '@deepseek-ai/dsh-client-ui-sidebar',
    'data-slot': 'sidebar.footer.action',
  }, 'contents');
  const bar = makeEl('div', { class: 'footerActions' }, 'flex');
  append(bar, slot);

  const contributions = 1 + Math.floor(rng() * 8);
  for (let i = 0; i < contributions; i += 1) {
    const host = legacy
      ? slot
      : append(slot, makeEl('div', { 'data-plugin': `footer-plugin-${i}`, 'data-slot-item': '' }, 'contents'));
    const roots = 1 + (rng() < 0.3 ? 1 : 0);
    for (let k = 0; k < roots; k += 1) {
      const tag = TAGS[Math.floor(rng() * TAGS.length)];
      const attrs = { 'data-entry': `${i}-${k}` };
      if (tag === 'a') attrs.href = '#';
      append(host, makeEl(tag, attrs, rng() < 0.25 ? 'inline-flex' : 'block'));
    }
  }

  const expected = flexItems(slot);
  const all = descendants(slot);
  for (const selectors of [narrowSelectors, fixSelectors]) {
    for (const node of all) {
      const want = expected.includes(node);
      const got = selectors.some((selector) => matchesSelector(node, selector));
      assert.equal(got, want, `case=${index} legacy=${legacy} node=${node.tag}${JSON.stringify(node.attrs)} 命中集合应与真实 flex 子项一致`);
      checks += 1;
    }
  }
}

disposers.forEach((done) => done());
console.log(`PASS (property): ${CASES} 组新旧插槽结构与任意贡献组合下，收窄/布局修复均精确命中真实 flex 子项（${checks} 次匹配检查）`);
