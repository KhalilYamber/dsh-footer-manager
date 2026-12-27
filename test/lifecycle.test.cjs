const assert = require('node:assert/strict');
const fx = require('./support/footer-fixture.cjs');

function setup(opts) {
  const env = fx.createEnv(opts);
  global.window = env.window;
  global.document = env.document;
  global.MutationObserver = fx.makeObserverStub();
  const { react, reactDom, rt } = fx.createReact();
  const mod = fx.loadModule(react, reactDom);
  return { env, rt, mod };
}

function applyPlugin(mod) {
  let comp;
  let dispose;
  const result = mod.apply({
    slots: { inject: (_, fn) => fn(), register: (_, component) => { comp = component; } },
    effect: (fn) => { dispose = fn(); },
  });
  assert.equal(result, undefined);
  assert.equal(typeof comp, 'function');
  assert.equal(typeof dispose, 'function');
  return { comp, dispose };
}

function openPanel(rt, comp, onClose = () => {}) {
  const footer = fx.mountFooter(rt, comp, true);
  const panel = fx.findPanel(footer.tree);
  assert.ok(panel);
  // The panel owns its subscription. The fixture does not need a second mounted subscriber.
  footer.disposers.forEach((dispose) => dispose());
  const state = [];
  const props = { ...panel.props, onClose };
  function render() {
    rt.state = state;
    rt.idx = 0;
    rt.effects = [];
    return panel.type(props);
  }
  render();
  const disposers = fx.runEffects(rt);
  return { render, dispose: () => disposers.forEach((dispose) => dispose()) };
}

function entries(panel) {
  return fx.nodes(panel.render()).filter((node) => node.props?.className === 'dfm_itemName')
    .map((node) => node.kids.join('')).filter((name) => name !== '这里还没有入口');
}

function button(panel, text) {
  const node = fx.nodes(panel.render()).find((node) => node.type === 'button' && node.kids.join('') === text);
  assert.ok(node, '找不到按钮 ' + text);
  return node;
}

function observer(target) {
  const current = global.MutationObserver.instances.find((item) => item.target === target && !item.disconnected);
  assert.ok(current);
  return current;
}

function styleExists(env, suffix) {
  return !!env.document.querySelector('style[data-plugin-css="dsh-footer-manager/' + suffix + '"]');
}

(function () {
  const { env, rt, mod } = setup({ store: {
    'dsh-footer-manager:hidden': '["入口"]',
    'dsh-footer-manager:collect': '1',
  } });
  const { comp, dispose } = applyPlugin(mod);
  const panel = openPanel(rt, comp);
  assert.deepEqual(entries(panel), []);
  const root = observer(env.body);
  const wrapper = fx.makeEl('div', '', 'sidebar');
  const slot = fx.makeSlot();
  const item = fx.makeEl('div', '入口', 'entry');
  slot.appendChild(item);
  wrapper.appendChild(slot);
  env.body.appendChild(wrapper);
  root.fire([fx.mutationRecord('childList', env.body, [wrapper], [])]);
  assert.equal(env.scheduler.pendingCount(), 1);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), ['入口']);
  assert.ok(item.hasAttribute('data-dfm-hidden'));

  const oldOpen = button(panel, '打开');
  const local = observer(slot);
  env.body.removeChild(wrapper);
  oldOpen.props.onClick();
  assert.equal(item.clicked, 0, '在同步前也不能点击已离开页面的入口');
  root.fire([fx.mutationRecord('childList', env.body, [], [wrapper])]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), []);
  assert.equal(item.hasAttribute('data-dfm-hidden'), false);
  assert.equal(local.disconnected, true);

  const nextSlot = fx.makeSlot();
  const nextItem = fx.makeEl('div', '入口', 'other');
  nextSlot.appendChild(nextItem);
  env.body.appendChild(nextSlot);
  root.fire([fx.mutationRecord('childList', env.body, [nextSlot], [])]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), ['入口']);
  assert.ok(nextItem.hasAttribute('data-dfm-hidden'));
  assert.ok(root.options.attributeFilter.includes('data-slot'));
  nextSlot.removeAttribute('data-slot');
  root.fire([fx.mutationRecord('attributes', nextSlot, [], [], 'data-slot')]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), []);
  assert.equal(nextItem.hasAttribute('data-dfm-hidden'), false);
  nextSlot.setAttribute('data-slot', 'sidebar.footer.action');
  root.fire([fx.mutationRecord('attributes', nextSlot, [], [], 'data-slot')]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), ['入口']);
  assert.ok(nextItem.hasAttribute('data-dfm-hidden'));
  panel.dispose();
  dispose();
  console.log('PASS: 晚挂载、移除父容器、重新挂载和插槽属性变化均更新当前抽屉');
})();

(function () {
  const { env, rt, mod } = setup({ store: { 'dsh-footer-manager:hidden': '["入口"]' } });
  const slot = fx.makeSlot();
  const item = fx.makeEl('div', '入口', 'entry');
  const otherParent = fx.makeEl('div');
  slot.appendChild(item);
  env.body.appendChild(slot);
  env.body.appendChild(otherParent);
  const { comp, dispose } = applyPlugin(mod);
  const panel = openPanel(rt, comp);
  const local = observer(slot);
  assert.ok(item.hasAttribute('data-dfm-hidden'));
  assert.ok(local.options.characterData);
  assert.ok(!local.options.attributeFilter.includes('data-dfm-hidden'));

  item.setAttribute('hidden', '');
  local.fire([fx.mutationRecord('attributes', item, [], [], 'hidden')]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), []);
  assert.equal(item.hasAttribute('data-dfm-hidden'), false);
  item.removeAttribute('hidden');
  local.fire([fx.mutationRecord('attributes', item, [], [], 'hidden')]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), ['入口']);
  assert.ok(item.hasAttribute('data-dfm-hidden'));

  item.textContent = '改名后的入口';
  local.fire([fx.mutationRecord('characterData', { nodeType: 3, parent: item })]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), ['改名后的入口']);
  assert.equal(item.hasAttribute('data-dfm-hidden'), false);
  item.textContent = '入口';
  local.fire([fx.mutationRecord('childList', item, [], [])]);
  env.scheduler.runAll();
  assert.ok(item.hasAttribute('data-dfm-hidden'));

  slot.removeChild(item);
  otherParent.appendChild(item);
  local.fire([fx.mutationRecord('childList', slot, [], [item])]);
  env.scheduler.runAll();
  assert.deepEqual(entries(panel), []);
  assert.equal(item.hasAttribute('data-dfm-hidden'), false);
  panel.dispose();
  dispose();
  console.log('PASS: 主人撤下、放回、改名和移出都同步清单与标记');
})();

(function () {
  let slotQueries = 0;
  let entryReads = 0;
  const { env, rt, mod } = setup({ onQuerySelector(sel) {
    if (sel === '[data-slot="sidebar.footer.action"]') slotQueries += 1;
  } });
  const slot = fx.makeSlot();
  const item = fx.makeEl('div', '入口', 'entry');
  Object.defineProperty(item, 'textContent', { get() { entryReads += 1; return '入口'; } });
  slot.appendChild(item);
  env.body.appendChild(slot);
  const chat = fx.makeEl('div', '', 'chat');
  env.body.appendChild(chat);
  const { comp, dispose } = applyPlugin(mod);
  const panel = openPanel(rt, comp);
  const root = observer(env.body);
  const local = observer(slot);
  const before = [slotQueries, entryReads, rt.stateWrites];
  assert.deepEqual(entries(panel), ['入口']);
  assert.equal(env.scheduler.intervalCount(), 0);

  for (let i = 0; i < 50; i += 1) {
    const msg = fx.makeEl('div', '流式更新 ' + i, 'msg');
    chat.appendChild(msg);
    root.fire([fx.mutationRecord('childList', chat, [msg], [])]);
    assert.equal(env.scheduler.pendingCount(), 0);
    env.scheduler.runAll();
  }
  const after = [slotQueries, entryReads, rt.stateWrites];
  assert.deepEqual(after, before);
  console.log('PASS: 50 批无关变化，底栏查询 +0、入口读取 +0、抽屉通知 +0');

  const added = fx.makeEl('div', '新入口', 'new');
  slot.appendChild(added);
  local.fire([fx.mutationRecord('childList', slot, [added], [])]);
  local.fire([fx.mutationRecord('childList', slot, [], [])]);
  local.fire([fx.mutationRecord('attributes', added, [], [], 'class')]);
  assert.equal(env.scheduler.pendingCount(), 1);
  env.scheduler.runAll();
  assert.equal(entryReads, before[1] + 1);
  assert.equal(rt.stateWrites, before[2] + 1);
  assert.deepEqual(entries(panel), ['入口', '新入口']);
  panel.dispose();
  dispose();
  console.log('PASS: 一批相关变化只扫描底栏和通知抽屉一次');
})();

(function () {
  const { env, rt, mod } = setup({ store: {
    'dsh-footer-manager:hidden': '["入口"]',
    'dsh-footer-manager:narrow': '1',
    'dsh-footer-manager:collect': '1',
    'dsh-footer-manager:audit': '[null,{"action":"隐藏","name":"入口","at":1700000000000}]',
  } });
  const slot = fx.makeSlot();
  const item = fx.makeEl('div', '入口', 'entry');
  item.style.display = 'inline-flex';
  slot.appendChild(item);
  env.body.appendChild(slot);
  const { comp, dispose } = applyPlugin(mod);
  const panel = openPanel(rt, comp);
  assert.ok(item.hasAttribute('data-dfm-hidden'));
  assert.equal(item.style.display, 'inline-flex');
  assert.match(fx.deepText(panel.render()), /隐藏 · 入口/);
  button(panel, '布局修复：关').props.onClick();
  assert.ok(styleExists(env, 'fix'));
  assert.ok(styleExists(env, 'narrow'));
  assert.ok(styleExists(env, 'collect'));

  const local = observer(slot);
  local.fire([fx.mutationRecord('childList', slot, [], [])]);
  assert.equal(env.scheduler.pendingCount(), 1);
  const persistedBefore = { ...env.store.v };
  const writesBefore = env.calls.length;
  const staleButton = button(panel, '收编：开');

  dispose();
  dispose();
  staleButton.props.onClick();
  local.fire([fx.mutationRecord('childList', slot, [], [])]);
  assert.equal(env.scheduler.pendingCount(), 0);
  assert.ok(global.MutationObserver.instances.every((item) => item.disconnected));
  assert.equal(item.hasAttribute('data-dfm-hidden'), false);
  assert.equal(item.style.display, 'inline-flex');
  for (const suffix of ['style', 'fix', 'narrow', 'collect']) assert.equal(styleExists(env, suffix), false);
  assert.deepEqual(env.store.v, persistedBefore);
  assert.equal(env.calls.length, writesBefore);
  panel.dispose();

  const second = applyPlugin(mod);
  assert.ok(item.hasAttribute('data-dfm-hidden'));
  assert.ok(styleExists(env, 'narrow'));
  assert.ok(styleExists(env, 'collect'));
  assert.equal(global.MutationObserver.instances.filter((item) => !item.disconnected).length, 2);
  second.dispose();
  console.log('PASS: 停用清除观察器、计时器、标记和样式，重新启用按原偏好恢复');
})();

(function () {
  const { env, rt, mod } = setup({ store: { 'dsh-footer-manager:collect': '1' } });
  const slot = fx.makeSlot();
  const item = fx.makeEl('div', '同名入口', 'first');
  const twin = fx.makeEl('div', '同名入口', 'second');
  slot.appendChild(item);
  slot.appendChild(twin);
  env.body.appendChild(slot);
  const { comp, dispose } = applyPlugin(mod);
  let closed = 0;
  const panel = openPanel(rt, comp, () => { closed += 1; });
  const open = button(panel, '打开');
  open.props.onClick();
  assert.equal(item.clicked, 1);
  assert.equal(twin.clicked, 0);
  assert.equal(closed, 1);

  item.setAttribute('hidden', '');
  open.props.onClick();
  assert.equal(twin.clicked, 0, '原入口被拥有者撤下时不能点击同名入口');
  assert.equal(closed, 1);
  item.removeAttribute('hidden');
  slot.removeChild(item);
  env.body.appendChild(item);
  open.props.onClick();
  assert.equal(twin.clicked, 0, '已搬出底栏的入口不能改为点击同名入口');
  assert.equal(closed, 1);

  env.body.removeChild(item);
  const another = fx.makeEl('div', '同名入口', 'third');
  slot.appendChild(another);
  open.props.onClick();
  assert.equal(another.clicked, 0);
  assert.equal(twin.clicked, 0);
  assert.equal(closed, 1, '无法唯一定位时保持抽屉打开');
  panel.dispose();
  dispose();
  console.log('PASS: 收编打开精确点击原入口，撤下、移出与同名歧义不会误点');
})();

(function () {
  const { env, rt, mod } = setup();
  const resizeHandlers = new Set();
  env.window.addEventListener = (name, fn) => { if (name === 'resize') resizeHandlers.add(fn); };
  env.window.removeEventListener = (name, fn) => { if (name === 'resize') resizeHandlers.delete(fn); };
  const { comp, dispose } = applyPlugin(mod);
  const { disposers } = fx.mountFooter(rt, comp, false);
  // v0.9.0 起不再有「测不到尺寸就退到固定浮标」的保险丝，自然也不该再挂 resize 监听或复查计时器。
  assert.equal(resizeHandlers.size, 0);
  assert.equal(env.scheduler.pendingCount(), 0);
  disposers.forEach((done) => done());
  assert.equal(resizeHandlers.size, 0);
  assert.equal(env.scheduler.pendingCount(), 0);
  dispose();
  console.log('PASS: 入口不再注册 resize 复查任务，卸载时也无需回收浮标监听');
})();
