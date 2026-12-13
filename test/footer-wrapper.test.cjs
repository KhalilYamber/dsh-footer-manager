const assert = require('node:assert/strict');
const fx = require('./support/footer-fixture.cjs');

const env = fx.createEnv({ store: { 'dsh-footer-manager:hidden': '["WWSL工作区","mylife"]' } });
global.document = env.document;
global.window = env.window;
global.MutationObserver = fx.makeObserverStub();
const { react, reactDom, rt } = fx.createReact();
const slot = fx.makeSlot();
env.body.appendChild(slot);

function contribution(plugin, child, text = '') {
  const wrapper = fx.makeEl('div', text, '', { 'data-slot-item': '', 'data-plugin': plugin });
  if (child) wrapper.appendChild(child);
  slot.appendChild(wrapper);
  return wrapper;
}

const remote = fx.makeEl('button', '', '', { 'aria-label': '远程访问' });
contribution('@linxin666/dsh-remote-web-ui', remote);
const mylife = fx.makeEl('button', 'mylife', '', { title: 'mylife 日历' });
const nested = fx.makeEl('span');
nested.appendChild(mylife);
const mylifeWrapper = contribution('dsh-mylife', nested, 'mylife');
contribution('ds-harness-remote', fx.makeEl('button'));
contribution('empty-plugin', null);
slot.appendChild(fx.makeEl('div', '', '', { 'data-slot-error': 'sidebar.footer.action' }));
contribution('dsh-footer-manager', fx.makeSelfRow());

const wsl = fx.makeEl('button', 'WWSL工作区', 'dww-action', {
  'aria-label': 'WSL 工作区',
  'aria-hidden': 'true',
  hidden: '',
});
const wslWrapper = contribution('dsh-wsl-workspace', wsl, 'WWSL工作区');
const headerWsl = fx.makeEl('button', 'WSL 工作区', '', { 'aria-label': 'WSL 工作区' });
env.body.appendChild(headerWsl);

const mod = fx.loadModule(react, reactDom);
let component;
let dispose;
mod.apply({
  slots: { inject: (_, fn) => fn(), register: (_, entry) => { component = entry; } },
  effect: (fn) => { dispose = fn(); },
});
const { tree, disposers } = fx.mountFooter(rt, component, true);
const panel = fx.findPanel(tree);
assert.ok(panel);
const render = fx.makeRender(rt, panel.type, panel.props);
const names = () => fx.nodes(render()).filter((n) => n.props?.className === 'dfm_itemName')
  .map((n) => n.kids.join(''));
const findButton = (label) => fx.nodes(render()).find((n) => n.type === 'button' &&
  (n.props['aria-label'] === label || n.kids.join('') === label));
const local = global.MutationObserver.instances.find((item) => item.target === slot);
assert.ok(local);
assert.deepEqual(names(), ['远程访问', 'mylife 日历', 'ds-harness-remote', '左下角管家']);
assert.match(fx.deepText(render()), /显示中 · @linxin666\/dsh-remote-web-ui/);
assert.equal(wslWrapper.hasAttribute('data-dfm-hidden'), false);
assert.equal(headerWsl.hasAttribute('data-dfm-hidden'), false);
assert.ok(mylifeWrapper.hasAttribute('data-dfm-hidden'), '旧文字指纹仍可读取');
findButton('显示 mylife 日历').props.onClick();
assert.equal(mylifeWrapper.hasAttribute('data-dfm-hidden'), false);
assert.deepEqual(JSON.parse(env.store.v['dsh-footer-manager:hidden']), ['WWSL工作区']);
const badge = fx.mountFooter(rt, component, false);
assert.ok(!fx.nodes(badge.tree).some((n) => n.props?.className === 'dfm_dot'),
  '搬走的 WSL 保留旧偏好但不点亮当前底栏提醒');
badge.disposers.forEach((done) => done());

const wslDecoration = fx.makeEl('span', 'W', '', { 'aria-hidden': 'true' });
wsl.appendChild(wslDecoration);
wsl.removeAttribute('hidden');
wsl.removeAttribute('aria-hidden');
local.fire([fx.mutationRecord('attributes', wsl, [], [], 'hidden')]);
env.scheduler.runAll();
assert.ok(names().includes('WSL 工作区'), '窄栏启用真实备用按钮时重新列出');
assert.equal(wslWrapper.hasAttribute('data-dfm-hidden'), true);
wsl.setAttribute('aria-hidden', 'true');
local.fire([fx.mutationRecord('attributes', wsl, [], [], 'aria-hidden')]);
env.scheduler.runAll();
assert.ok(!names().includes('WSL 工作区'));
assert.equal(wslWrapper.hasAttribute('data-dfm-hidden'), false);

remote.setAttribute('aria-label', '手机远程');
assert.ok(local.options.attributeFilter.includes('aria-label'));
local.fire([fx.mutationRecord('attributes', remote, [], [], 'aria-label')]);
env.scheduler.runAll();
assert.ok(names().includes('手机远程'));
findButton('收编：关').props.onClick();
const opens = fx.nodes(render()).filter((n) => n.type === 'button' && n.kids.join('') === '打开');
opens[0].props.onClick();
assert.equal(remote.clicked, 1, '打开调用包装内部的按钮');
assert.equal(headerWsl.clicked, 0, '标题栏入口独立于底栏');
disposers.forEach((done) => done());
dispose();
console.log('PASS: Desktop 包装的名称、来源、空占位、WSL 备用按钮及真实点击');
