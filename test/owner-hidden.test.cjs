// 回归：主人自己撤下的入口（hidden / aria-hidden）不算「占用底部区域」
//
// 真实来源：dsh-wsl-workspace 0.7.11 起，宽侧栏下入口搬进 Workspaces 区标题栏，
// 底部只留一颗 hidden 的兜底按钮等窄侧栏回来用。管家过去按「插槽里有节点」算占用，
// 于是抽屉里列出一条屏幕上不存在、开关也按不出变化的东西。
const fx = require('./support/footer-fixture.cjs');

const slot = fx.makeSlot();
const parked = fx.makeEl('button', 'WWSL工作区', 'dww-action dww-action--wide', { hidden: '' });
const ariaParked = fx.makeEl('button', '远程配对', 'rw-pair', { 'aria-hidden': 'true' });
const visible = fx.makeEl('button', '当前入口', 'ml-entry');
const restoreMe = fx.makeEl('button', '旧入口', 'x-entry');
const selfRow = fx.makeSelfRow();
[visible, parked, ariaParked, restoreMe, selfRow].forEach(n => slot.appendChild(n));

const env = fx.createEnv({ store: { 'dsh-footer-manager:hidden': JSON.stringify(['旧入口']) } });
env.body.appendChild(slot);
global.window = env.window; global.document = env.document;
global.MutationObserver = fx.makeObserverStub();

const { react, reactDom, rt } = fx.createReact();
const mod = fx.loadModule(react, reactDom);

let comp = null;
mod.apply({ slots: { inject: (s, f) => f(), register: (o, c) => { comp = c; return () => {}; } }, effect: () => {} });

const { tree } = fx.mountFooter(rt, comp, true);
const panelEl = fx.findPanel(tree);
if (!panelEl) { console.log('FAIL: 入口树里没有 Panel'); process.exit(1); }
const Panel = panelEl.type, props = panelEl.props;

function render() {
  rt.state = []; rt.idx = 0; rt.effects = [];
  const el = Panel(props);
  fx.runEffects(rt);
  return el;
}

const all = fx.nodes(render());
const names = all.filter(n => n.props && n.props.className === 'dfm_itemName').map(n => (n.kids || []).join(''));
console.log('抽屉里的入口：', JSON.stringify(names));

if (!names.includes('当前入口')) { console.log('FAIL: 正常占位的入口被漏掉了'); process.exit(1); }
if (names.includes('WWSL工作区')) { console.log('FAIL: hidden 的入口仍被当成占用'); process.exit(1); }
if (names.includes('远程配对')) { console.log('FAIL: aria-hidden 的入口仍被当成占用'); process.exit(1); }
if (!names.includes('旧入口')) { console.log('FAIL: 本插件自己遮住的入口不见了，用户没法恢复'); process.exit(1); }
console.log('PASS: 主人撤下的两种写法都不进清单；本插件遮住的仍在');

const meta = all.filter(n => n.props && n.props.className === 'dfm_itemMeta').map(n => (n.kids || []).join(''));
if (!meta.includes('已隐藏')) { console.log('FAIL: 本插件遮住的那条状态没有写「已隐藏」'); process.exit(1); }

const footText = all.filter(n => n.props && n.props.className === 'dfm_foot').map(fx.deepText).join(' | ');
console.log('底栏：', footText);
if (!/共 3 个/.test(footText)) { console.log('FAIL: 计数把撤下的入口也算进去了（应为 3：自己 + 当前入口 + 旧入口）'); process.exit(1); }
console.log('PASS: 计数只数真正占位的条目');

const switches = all.filter(n => n.type === 'button' && n.props && typeof n.props['aria-label'] === 'string');
const parkedSw = switches.find(s => s.props['aria-label'].includes('WWSL工作区'));
if (parkedSw) { console.log('FAIL: 还为撤下的入口画了一条按不出变化的开关'); process.exit(1); }
const restorable = switches.find(s => s.props['aria-label'] === '显示 旧入口');
if (!restorable) { console.log('FAIL: 恢复开关丢了'); process.exit(1); }
console.log('PASS: 没有假开关，恢复开关还在');

// 主人把入口放回来（例如侧栏收成窄栏）时，它要重新出现在清单里：
// 这是 DOM 变化，走局部观察器 → 待执行同步 → 快照更新。
delete parked.attrs.hidden;
const localObs = global.MutationObserver.instances.find(o => o.target === slot);
if (!localObs) { console.log('FAIL: 没有给插槽绑定局部观察器'); process.exit(1); }
localObs.fire([fx.mutationRecord('attributes', parked, [], [], 'hidden')]);
env.scheduler.runAll();

const again = fx.nodes(render()).filter(n => n.props && n.props.className === 'dfm_itemName').map(n => (n.kids || []).join(''));
if (!again.includes('WWSL工作区')) { console.log('FAIL: 主人放回来后入口没有重新出现'); process.exit(1); }
console.log('PASS: 主人放回来后重新出现 →', JSON.stringify(again));
