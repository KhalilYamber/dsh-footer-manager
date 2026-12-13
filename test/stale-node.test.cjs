const fx = require('./support/footer-fixture.cjs');

const slot = fx.makeSlot();
const wsl = fx.makeEl('div', 'WSL工作区', 'dww_entry');
const selfRow = fx.makeSelfRow();
slot.appendChild(wsl); slot.appendChild(selfRow);

const env = fx.createEnv({});
env.body.appendChild(slot);
global.window = env.window; global.document = env.document;

const { react, reactDom, rt } = fx.createReact();
const mod = fx.loadModule(react, reactDom);
let comp = null;
mod.apply({ slots: { inject: (s, f) => f(), register: (o, c) => { comp = c; return () => {}; } }, effect: () => {} });

const { tree } = fx.mountFooter(rt, comp, true);
const panelEl = fx.findPanel(tree);
if (!panelEl) { console.log('FAIL: 没有 Panel'); process.exit(1); }
const Panel = panelEl.type, props = panelEl.props;
const render = fx.makeRender(rt, Panel, props);

// ── 过期节点：对方重渲染换了 DOM，点击仍要打到新节点上 ──
(function () {
  const onBtn0 = fx.nodes(render()).find(n => n.type === 'button' && (n.kids || []).join('') === '收编：关');
  if (onBtn0) onBtn0.props.onClick();
})();

let el = render();
const openBtn = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '打开');
if (!openBtn) { console.log('FAIL: 收编模式下没有「打开」'); process.exit(1); }

// 模拟对方重渲染：把 WSL 那一格换成一个全新的 DOM 节点（同样文字）
const oldWsl = wsl;
const newWsl = fx.makeEl('div', 'WSL工作区', 'dww_entry');
slot.children = slot.children.map(function (c) { return c === oldWsl ? newWsl : c; });

openBtn.props.onClick();
if (oldWsl.clicked !== 0) { console.log('FAIL: 点到了已脱离文档的旧节点'); process.exit(1); }
if (newWsl.clicked !== 1) { console.log('FAIL: 没有按指纹找到新节点（clicked=' + newWsl.clicked + '）'); process.exit(1); }
console.log('PASS: 节点被换掉后，「打开」仍打到新节点上（旧节点未被误点）');
