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

// ── 收编模式 ──
if (styleExists('dsh-footer-manager/collect')) { console.log('FAIL: 收编默认不应开启'); process.exit(1); }
console.log('PASS: 收编默认关闭');

let el = render();
const onBtn = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '收编：关');
if (!onBtn) { console.log('FAIL: 抽屉里没有「收编：关」'); process.exit(1); }
onBtn.props.onClick();
if (!styleExists('dsh-footer-manager/collect')) { console.log('FAIL: 开启后没有注入隐藏样式'); process.exit(1); }
if (env.store.v['dsh-footer-manager:collect'] !== '1') { console.log('FAIL: 收编状态没持久化'); process.exit(1); }
console.log('PASS: 开启收编 → 注入隐藏样式并持久化');

// 渲染后应出现「打开」按钮，点击应触发原入口的 click()
el = render();
const openBtn = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '打开');
if (!openBtn) { console.log('FAIL: 收编模式下没有「打开」按钮'); process.exit(1); }
openBtn.props.onClick();
if (wsl.clicked !== 1) { console.log('FAIL: 点「打开」没有触发原入口（clicked=' + wsl.clicked + '）'); process.exit(1); }
console.log('PASS: 点「打开」→ 触发原入口自身的 click（功能不减）');

// 关掉后「打开」消失
el = render();
const offBtn = fx.nodes(el).find(n => n.type === 'button' && (n.kids || []).join('') === '收编：开');
if (!offBtn) { console.log('FAIL: 状态没同步为「收编：开」'); process.exit(1); }
offBtn.props.onClick();
if (styleExists('dsh-footer-manager/collect')) { console.log('FAIL: 关闭后样式还在'); process.exit(1); }
console.log('PASS: 关闭收编 → 样式移除');

// 收编开启时，行内状态必须说真话：不能说「显示中」
(function () {
  const on = fx.nodes(render()).find(n => n.type === 'button' && (n.kids || []).join('') === '收编：关');
  if (!on) { console.log('FAIL: 无法重新开启收编'); process.exit(1); }
  on.props.onClick();

  const el = render();
  const metas = fx.nodes(el)
    .filter(n => n.props && n.props.className === 'dfm_itemMeta')
    .map(n => (n.kids || []).join(''));
  if (!metas.includes('收编中')) {
    console.log('FAIL: 收编模式下状态文案不对，实际:', JSON.stringify(metas));
    process.exit(1);
  }
  if (metas.includes('显示中')) {
    console.log('FAIL: 收编模式下仍有一个入口自称「显示中」');
    process.exit(1);
  }
  console.log('PASS: 收编模式下状态文案为「收编中」，不再谎称显示中');
})();
