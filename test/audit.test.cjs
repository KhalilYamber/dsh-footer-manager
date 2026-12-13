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

// ── 账本与提醒点 ──
let el = render();
const sw = fx.nodes(el).find(n => n.type === 'button' && n.props && n.props['aria-label'] === '隐藏 WSL工作区');
if (!sw) { console.log('FAIL: 找不到开关'); process.exit(1); }
sw.props.onClick();
const log = JSON.parse(env.store.v['dsh-footer-manager:audit'] || '[]');
if (log.length !== 1 || log[0].action !== '隐藏' || log[0].name !== 'WSL工作区') {
  console.log('FAIL: 账本没记对:', JSON.stringify(log)); process.exit(1);
}
console.log('PASS: 藏一次 → 账本记下「隐藏 · WSL工作区」');

const el2 = render();
const rows = fx.nodes(el2).filter(n => n.props && n.props.className === 'dfm_auditRow').map(n => (n.kids || []).join(''));
if (!rows.some(r => r.includes('WSL工作区'))) { console.log('FAIL: 抽屉里看不到记录:', JSON.stringify(rows)); process.exit(1); }
console.log('PASS: 抽屉内可见记录 →', JSON.stringify(rows));

// 提醒点：入口按钮里应出现 .dfm_dot
rt.state = []; rt.idx = 0; rt.effects = [];
const footerTree = comp();
const dot = fx.nodes(footerTree).find(n => n.props && n.props.className === 'dfm_dot');
if (!dot) { console.log('FAIL: 有隐藏时图标上没出现提醒点'); process.exit(1); }
console.log('PASS: 有隐藏时入口图标带提醒点');
