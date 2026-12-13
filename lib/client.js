/**
 * 左下角管家 · 浏览器半个
 *
 * 职责只有两件：
 *   1. 在侧栏底部占一格，点开是贴着它的小抽屉；
 *   2. 抽屉里列出「底部区域目前的全部入口」，每条一个开关，可以遮住 / 恢复。
 *
 * 边界（刻意不做的事）：
 *   · 不注销别人的注册——插槽是全开设计，插件之间没有摘牌的权限；
 *   · 不碰宿主与其它插件的内部结构，只按元素「文字 → 类名」打指纹做遮挡；
 *   · 不做全屏弹窗，抽屉贴着触发按钮展开。
 *
 * 0.7.2 重构要点：每次 apply 创建一个控制器，统一持有偏好、入口快照、
 * 订阅、待执行同步与本插件的 DOM 标记。用户操作与 DOM 变化走同一条同步路径；
 * 单项隐藏改用 data-dfm-hidden + 限定于底栏插槽的 CSS，不再写入口的内联样式。
 * 观察器、调度、订阅、样式与标记绑定在同一次 ctx.effect 生命周期上。
 */
window.__ModuleLoader__.load({
	id: "dsh-footer-manager",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		// 模块级留痕：用来区分「模块没被求值」与「apply 没被调用」
		try { window.localStorage.setItem("dsh-footer-manager:module-loaded", String(Date.now())); } catch (e) {}

		const react = require("react");
		const reactDom = require("react-dom");
		const h = react.createElement;

		const SLOT = "sidebar.footer.action";
		const SLOT_SELECTOR = '[data-slot="' + SLOT + '"]';
		const ACTION_SELECTOR = 'button, a[href], [role="button"], [role="link"], [role="switch"]';
		const STYLE_ID = "dsh-footer-manager/style";
		const FIX_ID = "dsh-footer-manager/fix";
		const NARROW_ID = "dsh-footer-manager/narrow";
		const NARROW_KEY = "dsh-footer-manager:narrow";
		const COLLECT_ID = "dsh-footer-manager/collect";
		const COLLECT_KEY = "dsh-footer-manager:collect";
		const AUDIT_KEY = "dsh-footer-manager:audit";
		const AUDIT_MAX = 30;
		const HIDDEN_KEY = "dsh-footer-manager:hidden";
		const MARK_ATTR = "data-dfm-hidden";
		const MARK_PREFIX = "dsh-footer-manager:";

		/** 抽屉宽度与贴边距离，定位与越界处理共用 */
		const DRAWER_W = 276;
		const EDGE = 8;

		/** 同一批相关 DOM 变化合并为一次同步的延迟（毫秒） */
		const SYNC_DELAY = 250;

		/** 失败要留痕：被静默吞掉的异常，正是最难查的那类问题。 */
		function mark(key, value) {
			try { window.localStorage.setItem(MARK_PREFIX + key, String(value)); } catch (e) { /* 隐私模式 */ }
		}

		// ── 样式 ────────────────────────────────────────────────────────
		const CSS = [
			".dfm_entryRow{display:inline-flex;align-items:center;flex:none;order:-1}",
			".dfm_entry{position:relative;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none;transition:background-color .12s,color .12s}",
			".dfm_dot{position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-warn-primary);box-shadow:0 0 0 2px var(--dsw-alias-bg-layer-2)}",
			".dfm_audit{margin-top:6px;padding:7px 4px 1px;border-top:1px solid var(--dsw-alias-border-l2)}",
			".dfm_auditTitle{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);margin-bottom:2px}",
			".dfm_auditRow{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
			".dfm_auditRow b{font-weight:500;color:var(--dsw-alias-label-primary)}",
			".dfm_entry:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
			".dfm_entry:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}",

			".dfm_pop{position:fixed;z-index:1200;width:" + DRAWER_W + "px;max-height:min(360px,calc(100vh - 96px));overflow:auto;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:var(--dsw-shadow-lv3);padding:8px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}",

			".dfm_head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:2px 4px 6px}",
			".dfm_title{margin:0;font-size:13px;font-weight:600;line-height:18px}",
			".dfm_sub{margin:1px 0 0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}",
			".dfm_x{border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:14px;line-height:1;padding:3px 6px;border-radius:6px;flex:none}",
			".dfm_x:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",

			".dfm_list{display:flex;flex-direction:column;gap:1px}",
			".dfm_item{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;min-width:0}",
			".dfm_item:hover{background:var(--dsw-alias-interactive-bg-hover)}",
			".dfm_itemText{flex:1;min-width:0}",
			".dfm_itemName{font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
			".dfm_itemMeta{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",

			".dfm_sw{position:relative;width:36px;height:20px;flex:none;padding:0;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-module-platform);cursor:pointer;transition:background-color .15s,border-color .15s}",
			".dfm_sw.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}",
			".dfm_sw:disabled{opacity:.4;cursor:default}",
			".dfm_sw:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}",
			".dfm_knob{position:absolute;top:1px;left:1px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.28);transition:transform .15s}",
			".dfm_sw.on .dfm_knob{transform:translateX(16px)}",

			".dfm_foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 8px;margin-top:6px;padding:7px 4px 1px;border-top:1px solid var(--dsw-alias-border-l2);font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}",
			".dfm_actions{display:flex;align-items:center;gap:10px;flex:none}",
			".dfm_link{border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:11px;line-height:16px;padding:0}",
			".dfm_link:hover{color:var(--dsw-alias-label-primary);text-decoration:underline}",

			// 单项遮挡：只作用于底栏插槽的直接子入口；由控制器打 data-dfm-hidden 标记驱动。
			// 不写入口内联样式，恢复 / 换槽 / 重命名 / 拥有者撤下 / 卸载都只是去掉标记。
			'[data-slot="' + SLOT + '"]>[' + MARK_ATTR + ']{display:none!important}'
		].join("\n");

		function injectStyle(id, text) {
			if (typeof document === "undefined") return;
			if (document.querySelector('style[data-plugin-css="' + id + '"]') !== null) return;
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-footer-manager";
			tag.dataset.pluginCss = id;
			tag.textContent = text;
			document.head.appendChild(tag);
		}

		function removeStyle(id) {
			if (typeof document === "undefined") return;
			const existing = document.querySelector('style[data-plugin-css="' + id + '"]');
			if (existing) existing.remove();
		}

		// ── 布局修复（可选）───────────────────────────────────────────
		// 把底部区域从「谁先写谁赢」的抢占式布局拉回正常流；默认关闭，只在需要时开。
		const FIX_CSS = [
			'[data-slot="' + SLOT + '"]{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:8px!important;width:100%!important;height:auto!important;max-height:none!important;overflow:visible!important}',
			'[data-slot="' + SLOT + '"]>*{flex:0 0 auto!important;order:0!important;min-width:0!important;visibility:visible!important;opacity:1!important;position:static!important;max-height:none!important}'
		].join("\n");

		function setStyle(id, css, on) {
			if (on) injectStyle(id, css);
			else removeStyle(id);
		}

		// ── 宽入口收窄（默认开）───────────────────────────────────────
		// 背景：有的插件把入口做成 width:100% 的整行长条，它在 flex 行里会吃掉整行，
		// 把同排其它入口挤走。这里不改任何布局方向，只把它们压回「内容宽度」——功能不减，位置让出来。
		// 最初的对象是 dsh-wsl-workspace 的 `.dww-action--wide`；0.7.11 起那颗按钮在宽侧栏下
		// 已被插件自己 hidden（入口搬进了 Workspaces 区标题栏），所以这一条现在守的是「以后谁再这么写」。
		const NARROW_CSS = '[data-slot="' + SLOT + '"]>*{width:auto!important;max-width:max-content!important;min-width:0!important;flex:0 0 auto!important}';

		function isNarrowOn() {
			try {
				const raw = window.localStorage.getItem(NARROW_KEY);
				return raw === null ? true : raw === "1";
			} catch (e) { return true; }
		}

		// ── 收编模式（默认关）─────────────────────────────────────────
		// 做不到的事先说清：不能把别人的 React 组件搬进我的窗口（节点会被 React 收回，直接炸）。
		// 能做的是「藏起来但保持可用」：把别人的入口 display:none，DOM 仍在 React 树里，
		// 于是它自己的 click 处理器依旧有效——抽屉里点「打开」就等于点它本人。
		// 结果：底部只留管家一格（位置固定），其余入口全部收进抽屉，功能一个不少。
		const COLLECT_CSS = SLOT_SELECTOR + '>*:not(.dfm_entryRow):not(:has(.dfm_entry)){display:none!important}';

		function isCollectOn() {
			try { return window.localStorage.getItem(COLLECT_KEY) === "1"; } catch (e) { return false; }
		}

		// ── 入口识别 ────────────────────────────────────────────────────
		function classOf(el) {
			if (typeof el.className === "string") return el.className;
			const attr = el.getAttribute && el.getAttribute("class");
			return attr || "";
		}

		/** 管家自己的那一格：靠内部是否含 .dfm_entry 判断（它是唯一带这个类名的元素）。 */
		function isSelf(el) {
			return !!(el && el.querySelector && el.querySelector(".dfm_entry"));
		}

		function isWithdrawn(el) {
			return el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true";
		}

		function shortText(text) {
			return (text || "").trim().replace(/\s+/g, " ").slice(0, 40);
		}

		function previousFingerprint(el, text) {
			if (text) return text;
			const cls = classOf(el).split(/\s+/).filter(Boolean).slice(0, 2).join(".");
			return cls ? "class:" + cls.slice(0, 40) : "";
		}

		function actionLabel(action) {
			const labelIds = action.getAttribute("aria-labelledby")?.trim();
			const linked = labelIds && labelIds.split(/\s+/)
				.map((id) => document.getElementById(id)?.textContent)
				.filter(Boolean).join(" ");
			return shortText(linked) || shortText(action.getAttribute("aria-label")) || shortText(action.getAttribute("title"));
		}

		function activeAction(action, wrapper) {
			for (let node = action; node; node = node.parentElement) {
				if (isWithdrawn(node)) return false;
				if (node === wrapper) return true;
			}
			return false;
		}

		/** DSH 的插槽包装负责占位，里面的按钮负责名称、可用状态和点击。 */
		function describeEntry(el) {
			if (isSelf(el)) return { el: el, action: null, fp: "", name: "左下角管家", source: "", self: true };
			if (isWithdrawn(el) || el.hasAttribute("data-slot-error")) return null;
			const actions = el.matches(ACTION_SELECTOR) ? [el] : Array.from(el.querySelectorAll(ACTION_SELECTOR));
			const target = actions.find((action) => activeAction(action, el));
			if (!target && (actions.length > 0 || el.hasAttribute("data-slot-item"))) return null;
			const action = target || el;
			const source = el.getAttribute("data-plugin") || "";
			const text = shortText(el.textContent);
			const label = actionLabel(action);
			const fp = previousFingerprint(el, text) || (source && "plugin:" + source) || (label && "label:" + label);
			const name = label || text || source || classOf(el).split(/\s+/)[0] || "未命名入口";
			return { el: el, action: action, fp: fp, name: name, source: source, self: false };
		}

		// ── 存储读写（偏好与账本）─────────────────────────────────────
		function loadHidden() {
			try {
				const raw = window.localStorage.getItem(HIDDEN_KEY);
				const arr = raw ? JSON.parse(raw) : [];
				return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : []);
			} catch (e) { return new Set(); }
		}

		function saveHidden(set) {
			try { window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(Array.from(set))); } catch (e) {}
		}

		function loadAudit() {
			try {
				const raw = window.localStorage.getItem(AUDIT_KEY);
				const arr = raw ? JSON.parse(raw) : [];
				return Array.isArray(arr)
					? arr.filter((row) => row && typeof row.action === "string" && Number.isFinite(row.at)).slice(-AUDIT_MAX)
					: [];
			} catch (e) { return []; }
		}

		/**
		 * 控制器：apply 每次创建一个，统一管理偏好、入口快照、同步与卸载。
		 * 它向组件提供当前快照、订阅方法，以及隐藏/恢复、收编/收窄/布局修复、打开入口等操作。
		 */
		function createController() {
			const hidden = loadHidden();
			let narrow = isNarrowOn();
			let collect = isCollectOn();
			let fix = false;              // 布局修复是运行期状态，不停用不持久化
			let audit = loadAudit();

			let slot = null;              // 当前绑定的底栏插槽（或 null：尚未挂载 / 已卸载）
			let snapshot = null;          // 最近一次提交给组件的快照

			const subs = new Set();       // 订阅者
			const marked = new Set();     // 我们打过 data-dfm-hidden 标记的元素

			let rootObserver = null;      // 页面根：发现插槽挂载 / 替换 / 卸载
			let localObserver = null;     // 插槽局部：入口增删、文字、hidden/aria-hidden/class
			let pendingTimer = 0;         // 待执行的入口同步（每个控制器最多一个）
			let slotDirty = true;         // 下次同步需要重新发现插槽
			let disposed = false;

			function findSlot() {
				if (typeof document === "undefined") return null;
				return document.querySelector(SLOT_SELECTOR);
			}

			/** 重建当前清单：不含主人自己撤下的入口；被本插件遮住的仍列出可恢复。 */
			function readEntries() {
				const out = [];
				if (slot) {
					for (const el of slot.children) {
						const entry = describeEntry(el);
						if (!entry) continue;
						out.push({
							...entry,
							hidden: !!entry.fp && hidden.has(entry.fp),
							usable: !!entry.fp
						});
					}
				}
				return out;
			}

			function applyMarks(entries) {
				const targets = new Set();
				for (const entry of entries) {
					if (!entry.hidden) continue;
					targets.add(entry.el);
					if (!entry.el.hasAttribute(MARK_ATTR)) entry.el.setAttribute(MARK_ATTR, "");
					marked.add(entry.el);
				}
				for (const el of marked) {
					if (targets.has(el)) continue;
					el.removeAttribute(MARK_ATTR);
					marked.delete(el);
				}
			}

			function buildSnapshot(entries) {
				return {
					entries: entries,
					drawerHiddenCount: entries.filter(function (e) { return e.hidden; }).length,
					collect: collect,
					narrow: narrow,
					fix: fix,
					audit: audit.slice(-5).reverse()
				};
			}

			function snapshotEqual(a, b) {
				if (a === b) return true;
				if (!a || !b) return false;
				if (a.drawerHiddenCount !== b.drawerHiddenCount) return false;
				if (a.collect !== b.collect || a.narrow !== b.narrow || a.fix !== b.fix) return false;
				if (a.audit.length !== b.audit.length) return false;
				for (let i = 0; i < a.audit.length; i++) {
					if (a.audit[i].at !== b.audit[i].at ||
						a.audit[i].action !== b.audit[i].action ||
						a.audit[i].name !== b.audit[i].name) return false;
				}
				if (a.entries.length !== b.entries.length) return false;
				for (let i = 0; i < a.entries.length; i++) {
					const x = a.entries[i];
					const y = b.entries[i];
					if (x.fp !== y.fp || x.name !== y.name || x.self !== y.self || x.source !== y.source ||
						x.hidden !== y.hidden || x.usable !== y.usable || x.el !== y.el || x.action !== y.action) return false;
				}
				return true;
			}

			function notify() {
				subs.forEach(function (fn) { try { fn(); } catch (e) {} });
			}

			/** 合并同一批相关变化：每个控制器最多排队一次。 */
			function schedule() {
				if (disposed) return;
				if (pendingTimer) return;
				pendingTimer = window.setTimeout(function () {
					pendingTimer = 0;
					sync();
				}, SYNC_DELAY);
			}

			function cancelPending() {
				if (pendingTimer) {
					window.clearTimeout(pendingTimer);
					pendingTimer = 0;
				}
			}

			function matchesSlotEl(el) {
				return typeof el.matches === "function" && el.matches(SLOT_SELECTOR);
			}

			/** 页面根观察回调：只关心插槽挂载 / 替换 / 卸载，无关子树（如聊天流）一律忽略。 */
			function onRootMutation(records) {
				if (disposed) return;
				let relevant = false;
				for (let i = 0; i < records.length && !relevant; i++) {
					const rec = records[i];
					if (rec.type === "attributes") {
						relevant = rec.target === slot || matchesSlotEl(rec.target);
						continue;
					}
					if (rec.type !== "childList") continue;
					// 已绑定插槽内部的变化交给局部观察器，根观察不再重复处理。
					if (slot && slot.contains && slot.contains(rec.target)) continue;
					for (let j = 0; j < rec.removedNodes.length; j++) {
						const n = rec.removedNodes[j];
						if (slot && (n === slot || n.contains?.(slot))) { relevant = true; break; }
					}
					if (relevant) break;
					for (let j = 0; j < rec.addedNodes.length; j++) {
						const n = rec.addedNodes[j];
						if (n && n.nodeType === 1) {
							if (matchesSlotEl(n) ||
								n.querySelector?.(SLOT_SELECTOR)) {
								relevant = true;
								break;
							}
						}
					}
				}
				if (relevant) { slotDirty = true; schedule(); }
			}

			function stopRootObserver() {
				if (rootObserver) { rootObserver.disconnect(); rootObserver = null; }
			}

			function stopLocalObserver() {
				if (localObserver) { localObserver.disconnect(); localObserver = null; }
			}

			function startRootObserver() {
				if (typeof MutationObserver !== "function" || typeof document === "undefined" || !document.body) return;
				rootObserver = new MutationObserver(onRootMutation);
				rootObserver.observe(document.body, {
					childList: true,
					subtree: true,
					attributes: true,
					attributeFilter: ["data-slot"]
				});
			}

			function bindLocalObserver() {
				stopLocalObserver();
				if (!slot || typeof MutationObserver !== "function") return;
				localObserver = new MutationObserver(schedule);
				// 不观察本插件自己的 data-dfm-hidden，避免标记/样式同步回流成循环同步。
				localObserver.observe(slot, {
					childList: true,
					subtree: true,
					characterData: true,
					attributes: true,
					attributeFilter: ["hidden", "aria-hidden", "class", "role", "href", "id", "aria-labelledby", "aria-label", "title", "data-plugin"]
				});
			}

			/** 单条同步路径：用户操作与 DOM 变化最终都落到这里。 */
			function sync() {
				if (disposed) return;
				cancelPending();
				if (slotDirty) {
					slotDirty = false;
					const found = findSlot();
					if (found !== slot) {
						slot = found;
						bindLocalObserver();
					}
				}
				const entries = readEntries();
				applyMarks(entries);
				const next = buildSnapshot(entries);
				if (snapshotEqual(snapshot, next)) return;
				snapshot = next;
				notify();
			}

			function pushAudit(action, name) {
				try {
					audit.push({ action: action, name: String(name || "").slice(0, 40), at: Date.now() });
					while (audit.length > AUDIT_MAX) audit.shift();
					window.localStorage.setItem(AUDIT_KEY, JSON.stringify(audit));
				} catch (e) {}
			}

			// ── 用户操作（每个动作提交一次状态与账本，然后走同步路径）──
			function setHidden(fp, on, name) {
				if (disposed || !fp || hidden.has(fp) === on) return;
				if (on) hidden.add(fp); else hidden.delete(fp);
				saveHidden(hidden);
				pushAudit(on ? "隐藏" : "恢复", name || fp);
				sync();
			}

			function restoreAll() {
				if (disposed || hidden.size === 0) return;
				pushAudit("全部恢复", hidden.size + " 个入口");
				hidden.clear();
				saveHidden(hidden);
				sync();
			}

			function setNarrow(on) {
				if (disposed || narrow === on) return;
				try { window.localStorage.setItem(NARROW_KEY, on ? "1" : "0"); } catch (e) {}
				narrow = on;
				setStyle(NARROW_ID, NARROW_CSS, on);
				sync();
			}

			function setCollect(on) {
				if (disposed || collect === on) return;
				try { window.localStorage.setItem(COLLECT_KEY, on ? "1" : "0"); } catch (e) {}
				collect = on;
				pushAudit(on ? "收编开启" : "收编关闭", "底部其余入口");
				setStyle(COLLECT_ID, COLLECT_CSS, on);
				sync();
			}

			function setFix(on) {
				if (disposed || fix === on) return;
				fix = on;
				setStyle(FIX_ID, FIX_CSS, on);
				sync();
			}

			/**
			 * 「打开」只面向当前插槽中仍在位、可操作、指纹一致的入口。
			 * 优先使用仍符合条件的原行节点；原节点被换掉时，只在找到唯一符合条件的同指纹新节点时转发点击；
			 * 节点已离开、被拥有者撤下或匹配不明确时不触发点击。
			 */
			function openEntry(fp, cached) {
				if (disposed || !fp) return false;
				const liveSlot = findSlot();
				if (!liveSlot) return false;
				const children = Array.from(liveSlot.children);
				let target;
				if (children.includes(cached)) {
					const entry = describeEntry(cached);
					if (entry?.fp !== fp) return false;
					target = entry.action;
				} else {
					// 仍在页面其他位置的旧入口已被移出底栏，不能将这一行的操作转发给同名入口。
					if (cached && document.body.contains(cached)) return false;
					const candidates = children.map(describeEntry).filter((entry) => entry?.fp === fp);
					if (candidates.length !== 1) return false;
					target = candidates[0].action;
				}
				try { target.click(); return true; } catch (e) { return false; }
			}

			function getSnapshot() {
				if (!snapshot) snapshot = buildSnapshot([]);
				return snapshot;
			}

			function subscribe(fn) {
				subs.add(fn);
				return function () { subs.delete(fn); };
			}

			function activate() {
				injectStyle(STYLE_ID, CSS);
				setStyle(NARROW_ID, NARROW_CSS, narrow);
				setStyle(COLLECT_ID, COLLECT_CSS, collect);
				slotDirty = true;
				sync();
				startRootObserver();
			}

			function dispose() {
				if (disposed) return;
				disposed = true;
				stopRootObserver();
				stopLocalObserver();
				cancelPending();
				applyMarks([]);
				slot = null;
				snapshot = null;
				subs.clear();
				// 卸载只撤页面效果，不改用户偏好——否则一次热重载就把设置抹成「关」。
				removeStyle(FIX_ID);
				removeStyle(NARROW_ID);
				removeStyle(COLLECT_ID);
				removeStyle(STYLE_ID);
			}

			return {
				getSnapshot: getSnapshot,
				subscribe: subscribe,
				setHidden: setHidden,
				restoreAll: restoreAll,
				setNarrow: setNarrow,
				setCollect: setCollect,
				setFix: setFix,
				openEntry: openEntry,
				activate: activate,
				dispose: dispose
			};
		}

		// ── 组件 ────────────────────────────────────────────────────────
		function Icon(props) {
			const s = props.size || 16;
			return h("svg", { width: s, height: s, viewBox: "0 0 16 16", "aria-hidden": "true" },
				h("path", { d: "M2.4 4h11.2M2.4 8h11.2M2.4 12h11.2", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round" }),
				h("circle", { cx: "5.6", cy: "4", r: "1.5", fill: "currentColor" }),
				h("circle", { cx: "10.4", cy: "8", r: "1.5", fill: "currentColor" }),
				h("circle", { cx: "6.6", cy: "12", r: "1.5", fill: "currentColor" })
			);
		}

		function makePanel(controller) {
			return function Panel(props) {
				const [snap, setSnap] = react.useState(function () { return controller.getSnapshot(); });
				const boxRef = react.useRef(null);

				react.useEffect(function () {
					const unsub = controller.subscribe(function () { setSnap(controller.getSnapshot()); });
					setSnap(controller.getSnapshot());
					return unsub;
				}, []);

				react.useEffect(function () {
					const onKey = function (e) { if (e.key === "Escape") props.onClose(); };
					const onDown = function (e) {
						const box = boxRef.current;
						if (box && box.contains && box.contains(e.target)) return;
						// 触发按钮本身也算「内部」：否则点它会被这里先关掉、再被 click 打开，表现为关不掉
						const trigger = props.triggerRef && props.triggerRef.current;
						if (trigger && trigger.contains && trigger.contains(e.target)) return;
						props.onClose();
					};
					window.addEventListener("keydown", onKey);
					document.addEventListener("mousedown", onDown);
					return function () {
						window.removeEventListener("keydown", onKey);
						document.removeEventListener("mousedown", onDown);
					};
				}, [props.onClose, props.triggerRef]);

				const entries = snap.entries;
				const hiddenCount = snap.drawerHiddenCount;
				const collectOn = snap.collect;
				const narrowOn = snap.narrow;
				const fixOn = snap.fix;
				const anchor = props.anchor;
				const vh = (typeof window !== "undefined" && window.innerHeight) || 800;
				const vw = (typeof window !== "undefined" && window.innerWidth) || 1200;

				let style;
				if (anchor) {
					const left = Math.min(Math.max(EDGE, anchor.left), Math.max(EDGE, vw - DRAWER_W - EDGE));
					const above = anchor.top;
					// 上方放得下就向上展开，否则掉到按钮下方——避免抽屉顶出屏幕
					style = above > 240
						? { left: left + "px", bottom: Math.max(EDGE, vh - anchor.top + EDGE) + "px" }
						: { left: left + "px", top: Math.max(EDGE, (anchor.bottom || anchor.top) + EDGE) + "px" };
				} else {
					style = { left: EDGE + "px", bottom: "60px" };
				}

				return h("div", { className: "dfm_pop", style: style, ref: boxRef, role: "dialog", "aria-label": "左下角管家" },
					h("div", { className: "dfm_head" },
						h("div", null,
							h("p", { className: "dfm_title" }, "左下角管家"),
							h("p", { className: "dfm_sub" }, "底部入口的显示开关")
						),
						h("button", { type: "button", className: "dfm_x", onClick: props.onClose, "aria-label": "关闭" }, "×")
					),

					h("div", { className: "dfm_list" },
						entries.length === 0
							? h("div", { className: "dfm_item" },
								h("div", { className: "dfm_itemText" },
									h("div", { className: "dfm_itemName" }, "这里还没有入口"),
									h("div", { className: "dfm_itemMeta" }, "插槽可能尚未就绪")
								)
							)
							: entries.map(function (e, i) {
								// 状态文案必须说真话：收编模式下所有入口都已不可见，不能再写「显示中」
								const meta = e.self
									? "本插件"
									: (!e.usable
										? "不可识别"
										: e.hidden
											? "已隐藏"
											: (collectOn ? "收编中" : "显示中"));
								const detail = e.source && e.source !== e.name ? meta + " · " + e.source : meta;
								return h("div", { className: "dfm_item", key: (e.fp || "self") + "#" + i },
									h("div", { className: "dfm_itemText" },
										h("div", { className: "dfm_itemName", title: e.name }, e.name),
										h("div", { className: "dfm_itemMeta", title: detail }, detail)
									),
									collectOn && e.usable ? h("button", {
										type: "button",
										className: "dfm_link",
										title: "打开这个入口",
										onClick: function () { if (controller.openEntry(e.fp, e.el)) props.onClose(); }
									}, "打开") : null,
									h("button", {
										type: "button",
										role: "switch",
										"aria-checked": e.hidden ? "false" : "true",
										className: "dfm_sw" + (e.hidden ? "" : " on"),
										disabled: !e.usable,
										"aria-label": (e.hidden ? "显示 " : "隐藏 ") + e.name,
										onClick: function () { controller.setHidden(e.fp, !e.hidden, e.name); }
									}, h("span", { className: "dfm_knob" }))
								);
							})
					),

					h("div", { className: "dfm_audit" },
						h("div", { className: "dfm_auditTitle" }, "最近记录（谁被藏 / 谁被放回）"),
						(function () {
							const log = snap.audit;
							if (log.length === 0) return h("div", { className: "dfm_auditRow" }, "暂无记录");
							return log.map(function (r, i) {
								const t = new Date(r.at);
								const hh = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0");
								return h("div", { className: "dfm_auditRow", key: i },
									hh + " · " + r.action + " · " + (r.name || "—"));
							});
						})()
					),
					h("div", { className: "dfm_foot" },
						h("span", null, "共 " + entries.length + " 个 · 已隐藏 " + hiddenCount),
						h("div", { className: "dfm_actions" },
							h("button", {
								type: "button",
								className: "dfm_link",
								title: "把其它入口全部收进本抽屉，底部只留管家一个",
								onClick: function () { controller.setCollect(!collectOn); }
							}, collectOn ? "收编：开" : "收编：关"),
							h("button", {
								type: "button",
								className: "dfm_link",
								title: "把占满整行的入口压回内容宽度",
								onClick: function () { controller.setNarrow(!narrowOn); }
							}, narrowOn ? "收窄：开" : "收窄：关"),
							hiddenCount > 0 ? h("button", {
								type: "button",
								className: "dfm_link",
								onClick: function () { controller.restoreAll(); }
							}, "全部恢复") : null,
							h("button", {
								type: "button",
								className: "dfm_link",
								onClick: function () { controller.setFix(!fixOn); }
							}, fixOn ? "布局修复：开" : "布局修复：关")
						)
					)
				);
			};
		}

		function makeFooterEntry(controller, Panel) {
			return function FooterEntry() {
				const [open, setOpen] = react.useState(false);
				const [anchor, setAnchor] = react.useState(null);
				const [fallback, setFallback] = react.useState(false);
				const [dot, setDot] = react.useState(function () { return controller.getSnapshot().drawerHiddenCount; });
				const ref = react.useRef(null);
				const tries = react.useRef(0);

				// 有人被藏起来时，图标上挂个点——不然"我是不是藏了东西"只能靠记忆
				react.useEffect(function () {
					const unsub = controller.subscribe(function () {
						setDot(controller.getSnapshot().drawerHiddenCount);
					});
					setDot(controller.getSnapshot().drawerHiddenCount);
					return unsub;
				}, []);

				// 保险丝：插槽里拿不到可见尺寸时退到固定浮标。分多次复查——侧栏可能比插件晚挂载。
				react.useEffect(function () {
					let alive = true;
					let timer = 0;
					const check = function () {
						timer = 0;
						if (!alive) return;
						const el = ref.current;
						const r = el ? el.getBoundingClientRect() : null;
						if (r && r.width >= 4 && r.height >= 4) { setFallback(false); tries.current = 0; return; }
						tries.current += 1;
						if (tries.current >= 10) { setFallback(true); return; }
						timer = window.setTimeout(check, 700);
					};
					timer = window.setTimeout(check, 600);
					const onResize = function () {
						window.clearTimeout(timer);
						tries.current = 0;
						check();
					};
					window.addEventListener("resize", onResize);
					return function () {
						alive = false;
						window.clearTimeout(timer);
						window.removeEventListener("resize", onResize);
					};
				}, []);

				const toggle = function (e) {
					if (open) { setOpen(false); return; }
					const el = e && e.currentTarget;
					const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
					setAnchor(r ? { left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(r.bottom) } : null);
					setOpen(true);
				};

				const button = function (withRef) {
					return h("button", {
						ref: withRef ? ref : undefined,
						type: "button",
						className: "dfm_entry",
						title: "左下角管家",
						"aria-label": "左下角管家",
						"aria-expanded": open ? "true" : "false",
						onClick: toggle
					}, h(Icon, { size: 16 }), dot > 0 ? h("span", { className: "dfm_dot", "aria-hidden": "true" }) : null);
				};

				return h(react.Fragment, null,
					h("div", { className: "dfm_entryRow" }, button(true)),
					fallback ? reactDom.createPortal(
						h("div", { style: { position: "fixed", left: 12, bottom: 12, zIndex: 1100 } }, button(false)),
						document.body
					) : null,
					open ? reactDom.createPortal(
						h(Panel, { anchor: anchor, triggerRef: ref, onClose: function () { setOpen(false); } }),
						document.body
					) : null
				);
			};
		}

		const inject = ["slots"];

		function apply(ctx) {
			const controller = createController();
			const Panel = makePanel(controller);
			const FooterEntry = makeFooterEntry(controller, Panel);

			try {
				ctx.slots.inject("sidebar.footer.action", function () {
					return ctx.slots.register({ name: "sidebar.footer.action", id: "footer-manager" }, FooterEntry);
				});
				mark("inject-ok", Date.now());
			} catch (e) {
				mark("inject-error", (e && e.message) || e);
			}

			controller.activate();

			if (typeof ctx.effect === "function") {
				ctx.effect(function () {
					return controller.dispose;
				}, "dsh-footer-manager: cleanup");
			}

		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
