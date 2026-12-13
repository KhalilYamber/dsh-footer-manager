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
function styleExists(id) { return !!env.document.querySelector('style[data-plugin-css="' + id + '"]'); }

// 1) 布局修复：点一下 → 样式出现；重渲染后文字应为「开」
let el = render();
let link = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '布局修复：关');
if (!link) { console.log('FAIL: 找不到「布局修复：关」'); process.exit(1); }
link.props.onClick();
if (!styleExists('dsh-footer-manager/fix')) { console.log('FAIL: 开启后没有注入修复样式'); process.exit(1); }
el = render();
link = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '布局修复：开');
if (!link) { console.log('FAIL: 重开后状态没同步（仍是「关」）—— 这是重写前会说的话'); process.exit(1); }
console.log('PASS: 布局修复状态与页面一致（重开抽屉仍显示「开」）');
link.props.onClick();
if (styleExists('dsh-footer-manager/fix')) { console.log('FAIL: 关闭后样式还在'); process.exit(1); }
console.log('PASS: 关闭布局修复会移除样式');

// 2) 全部恢复
el = render();
const hideSw = fx.nodes(el).find(n => n.type === 'button' && n.props && n.props['aria-label'] === '隐藏 WSL工作区');
if (!hideSw) { console.log('FAIL: 找不到 WSL 开关'); process.exit(1); }
hideSw.props.onClick();
if (wsl.hasAttribute('data-dfm-hidden') !== true) { console.log('FAIL: 没遮住'); process.exit(1); }
el = render();
const restoreAll = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '全部恢复');
if (!restoreAll) { console.log('FAIL: 隐藏后没有「全部恢复」'); process.exit(1); }
restoreAll.props.onClick();
if (wsl.hasAttribute('data-dfm-hidden')) { console.log('FAIL: 全部恢复没生效'); process.exit(1); }
const left = JSON.parse(env.store.v['dsh-footer-manager:hidden'] || '[]');
if (left.length !== 0) { console.log('FAIL: 存储没清空'); process.exit(1); }
console.log('PASS: 全部恢复 → 元素复原、存储清空');
