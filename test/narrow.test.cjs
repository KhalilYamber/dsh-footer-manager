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

// ── 宽入口收窄 ──
mod.apply({ slots: { inject: (s, f) => f(), register: () => () => {} }, effect: () => {} });
if (!styleExists('dsh-footer-manager/narrow')) { console.log('FAIL: 默认应当开启收窄，但没有注入样式'); process.exit(1); }
console.log('PASS: 默认开启收窄（样式已注入）');

let el = render();
const toggle = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '收窄：开');
if (!toggle) { console.log('FAIL: 抽屉里没有「收窄：开」'); process.exit(1); }
toggle.props.onClick();
if (styleExists('dsh-footer-manager/narrow')) { console.log('FAIL: 关掉后样式还在'); process.exit(1); }
if (env.store.v['dsh-footer-manager:narrow'] !== '0') { console.log('FAIL: 关闭状态没持久化'); process.exit(1); }
console.log('PASS: 关闭收窄 → 样式移除且持久化');

el = render();
const back = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '收窄：关');
if (!back) { console.log('FAIL: 重开后状态没同步'); process.exit(1); }
back.props.onClick();
if (!styleExists('dsh-footer-manager/narrow')) { console.log('FAIL: 重新开启没有注入样式'); process.exit(1); }
console.log('PASS: 重新开启 → 样式恢复');
