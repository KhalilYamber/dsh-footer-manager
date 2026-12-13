// 离线冒烟：桩掉浏览器环境，真跑 apply 与两个组件
const fx = require('./support/footer-fixture.cjs');

const env = fx.createEnv({});
global.window = env.window; global.document = env.document;

const { react, reactDom } = fx.createReact();
const mod = fx.loadModule(react, reactDom);
if (typeof mod.apply !== 'function') throw new Error('exports.apply 缺失');
if (!Array.isArray(mod.inject)) throw new Error('exports.inject 不是数组');

// 跑 apply
let registered = null;
let injectedSlot = null;
const ctx = {
  slots: {
    inject: (slot, factory) => { injectedSlot = slot; return factory(); },
    register: (opts, comp) => { registered = { opts, comp }; return () => {}; },
  },
  effect: () => {},
};
mod.apply(ctx);
if (injectedSlot !== 'sidebar.footer.action') throw new Error('注入的插槽名不对: ' + injectedSlot);
if (!registered) throw new Error('没有注册任何组件');
if (registered.opts.id !== 'footer-manager') throw new Error('注册 id 不对');
if (registered.opts.name !== 'sidebar.footer.action') throw new Error('注册 name 不对');

// 渲染入口组件（桩环境下手动调用）
const entry = registered.comp();
if (!entry) throw new Error('入口组件返回空');
const kids = (entry.kids || []).filter(Boolean);
if (kids.length === 0) throw new Error('入口组件没有子节点');

// 入口按钮的 onClick 应当能执行且不抛错
const row = kids[0];
const btn = (row.kids || []).find(k => k && k.props && k.props.className === 'dfm_entry');
if (!btn) throw new Error('找不到入口按钮');
if (typeof btn.props.onClick !== 'function') throw new Error('入口按钮没有 onClick');
btn.props.onClick();

// 样式是否注入
if (!env.calls.some(c => c[0] === 'setItem' && c[1] === 'dsh-footer-manager:inject-ok')) {
  throw new Error('没有留下 inject-ok 标记');
}

console.log('PASS: 模块加载 / apply / 插槽注入 / 注册 / 入口渲染 / 点击回调 / 成功留痕');
