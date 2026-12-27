'use strict';
const assert = require('node:assert/strict');
const fx = require('./support/footer-fixture.cjs');

// v0.9.0 已修 bug 的属性测试：旧版入口在测不到尺寸约 6.9 秒后会往 body 另投一个
// 固定浮标，侧栏展开后不撤回，于是出现第二个入口按钮。
// 不变式：无论入口尺寸、计时推进、resize 事件、抽屉开合与已隐藏偏好怎样组合，
// 渲染树里始终有且仅有一个 .dfm_entry，且任何投到 body 的 portal 都不含入口按钮。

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

const rng = mulberry32(0x0df00900);
const pick = (list) => list[Math.floor(rng() * list.length)];

// null 模拟 ref 尚未接上；其余覆盖测不到尺寸、临界值与正常可见尺寸。
const RECTS = [
  null,
  { width: 0, height: 0 },
  { width: 1, height: 34 },
  { width: 34, height: 1 },
  { width: 3, height: 3 },
  { width: 4, height: 4 },
  { width: 34, height: 34 },
  { width: 320, height: 40 },
];
const STORES = [
  {},
  { 'dsh-footer-manager:hidden': '["入口甲"]' },
  { 'dsh-footer-manager:hidden': '["入口甲","入口乙","入口丙"]' },
];

const nodesOf = (tree) => fx.nodes(tree);
const launcherCount = (tree) => nodesOf(tree)
  .filter((n) => n.type === 'button' && n.props && n.props.className === 'dfm_entry').length;

function bindPrimaryRef(tree, rect) {
  if (rect === null) return;
  for (const node of nodesOf(tree)) {
    const ref = node.props && node.props.ref;
    if (ref && typeof ref === 'object' && 'current' in ref && ref.current == null) {
      ref.current = { getBoundingClientRect: () => rect };
    }
  }
}

function applyPlugin(mod) {
  let registered = null;
  let cleanup = null;
  mod.apply({
    slots: {
      inject: (slot, factory) => {
        assert.equal(slot, 'sidebar.footer.action');
        return factory();
      },
      register: (opts, comp) => {
        registered = { opts, comp };
        return () => {};
      },
    },
    effect: (fn) => {
      const dispose = fn();
      if (typeof dispose === 'function') cleanup = dispose;
    },
  });
  assert.ok(registered, 'apply 必须注册入口组件');
  assert.equal(registered.opts.id, 'footer-manager');
  return { comp: registered.comp, dispose: cleanup, order: registered.opts.order };
}

const CASES = 160;
let checks = 0;
let registeredOrder;

for (let index = 0; index < CASES; index += 1) {
  const rect = pick(RECTS);
  const initialOpen = rng() < 0.25;
  const store = pick(STORES);
  const steps = Math.floor(rng() * 18);
  const context = `case=${index} rect=${JSON.stringify(rect)} open=${initialOpen} steps=${steps}`;

  const env = fx.createEnv({ store });
  global.window = env.window;
  global.document = env.document;
  global.MutationObserver = fx.makeObserverStub();

  const resizeHandlers = new Set();
  env.window.addEventListener = (name, fn) => { if (name === 'resize') resizeHandlers.add(fn); };
  env.window.removeEventListener = (name, fn) => { if (name === 'resize') resizeHandlers.delete(fn); };

  const { react, reactDom, rt } = fx.createReact();
  const portals = [];
  reactDom.createPortal = (element, container) => {
    portals.push({ element, container });
    return element;
  };
  const mod = fx.loadModule(react, reactDom);
  const plugin = applyPlugin(mod);
  if (registeredOrder === undefined) registeredOrder = plugin.order;

  const mounted = fx.mountFooter(rt, plugin.comp, initialOpen);
  bindPrimaryRef(mounted.tree, rect);

  const assertInvariant = (tree, step) => {
    const where = `${context} step=${step}`;
    assert.equal(launcherCount(tree), 1, `任何状态下只允许一个入口按钮（${where}）`);
    const launcherPortals = portals.filter((p) => launcherCount(p.element) > 0);
    assert.equal(launcherPortals.length, 0, `任何入口按钮都不得由 portal 投到插槽外（${where}）`);
    checks += 1;
  };

  assertInvariant(mounted.tree, 'mount');

  let currentTree = mounted.tree;
  for (let step = 0; step < steps; step += 1) {
    if (rng() < 0.4) {
      for (const handler of Array.from(resizeHandlers)) handler();
    } else {
      env.scheduler.runAll();
    }
    rt.idx = 0;
    currentTree = plugin.comp();
    bindPrimaryRef(currentTree, rect);
    assertInvariant(currentTree, step);
  }

  // 即便没有任何后续事件，单纯等过旧版的复查窗口也不得冒出第二个按钮。
  for (let round = 0; round < 12; round += 1) env.scheduler.runAll();
  rt.idx = 0;
  currentTree = plugin.comp();
  bindPrimaryRef(currentTree, rect);
  assertInvariant(currentTree, 'after-timers');

  mounted.disposers.forEach((done) => done());
  if (plugin.dispose) plugin.dispose();
}

assert.equal(registeredOrder, -1, '入口由官方 order 排在脚区最前');
console.log(`PASS (property): ${CASES} 组任意尺寸/计时/resize/开合输入下，唯一入口不变式始终成立（${checks} 次检查）`);
