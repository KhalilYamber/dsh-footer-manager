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
if (!panelEl) { console.log('FAIL: 入口树里没有 Panel'); process.exit(1); }
const Panel = panelEl.type;
const props = panelEl.props;
const render = fx.makeRender(rt, Panel, props);

let el = render();
const all = fx.nodes(el);
const names = all.filter(n => n.props && n.props.className === 'dfm_itemName').map(n => (n.kids || []).join(''));
console.log('抽屉里的入口：', JSON.stringify(names));
if (!names.includes('WSL工作区')) { console.log('FAIL: 抽屉里没有列出 WSL 入口'); process.exit(1); }

const footText = all.filter(n => n.props && n.props.className === 'dfm_foot').map(fx.deepText).join(' | ');
console.log('底栏：', footText);
if (!/共 2 个/.test(footText)) { console.log('FAIL: 底栏计数不对'); process.exit(1); }

// 开关：aria-label 以「隐藏 」开头
const switches = all.filter(n => n.type === 'button' && n.props && typeof n.props['aria-label'] === 'string' && /^(隐藏|显示) /.test(n.props['aria-label']));
console.log('开关：', JSON.stringify(switches.map(s => s.props['aria-label'] + (s.props.disabled ? '(disabled)' : ''))));
const hideSw = switches.find(s => s.props['aria-label'] === '隐藏 WSL工作区');
if (!hideSw) { console.log('FAIL: 找不到 WSL 的开关'); process.exit(1); }
hideSw.props.onClick();
// 遮挡改用 data-dfm-hidden + 作用域 CSS，不再写内联 display
if (wsl.hasAttribute('data-dfm-hidden') !== true) { console.log('FAIL: 关掉以后没有打 data-dfm-hidden 标记'); process.exit(1); }
if (selfRow.hasAttribute('data-dfm-hidden')) { console.log('FAIL: 误伤自己'); process.exit(1); }
if (wsl.style.display !== undefined) { console.log('FAIL: 遮挡改写了入口内联样式:', wsl.style.display); process.exit(1); }
const mainStyle = env.document.querySelector('style[data-plugin-css="dsh-footer-manager/style"]');
if (!mainStyle || (mainStyle.textContent || '').indexOf('data-dfm-hidden') === -1) { console.log('FAIL: 没有限定于插槽的遮挡 CSS'); process.exit(1); }
console.log('PASS: 开关关闭 → 目标被标记且内联样式未动；自己未受影响');

const persisted = JSON.parse(env.store.v['dsh-footer-manager:hidden'] || '[]');
if (!persisted.includes('WSL工作区')) { console.log('FAIL: 未持久化'); process.exit(1); }
console.log('PASS: 已持久化 →', JSON.stringify(persisted));

const el2 = render();
const sw2 = fx.nodes(el2).filter(n => n.type === 'button' && n.props && /^(隐藏|显示) /.test(String(n.props['aria-label'] || '')));
const showSw = sw2.find(s => s.props['aria-label'] === '显示 WSL工作区');
if (!showSw) { console.log('FAIL: 隐藏后开关没有变成「显示」'); process.exit(1); }
showSw.props.onClick();
if (wsl.hasAttribute('data-dfm-hidden')) { console.log('FAIL: 打开开关后仍被遮'); process.exit(1); }
console.log('PASS: 开关打开 → 恢复显示');
