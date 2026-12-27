'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// 适配 DSH 0.4.0-rc.1 时修过的 bug：engines.dsh 只写 ^0.3.0-rc.4，宿主因此以
// incompatible-version 拒绝加载。DSH 用 semver.satisfies(runtime, range,
// { includePrerelease: true }) 判定，本测试按同一口径校验声明的接纳集合。
// 不变式：版本声明接受的运行时版本，恰好是声明支持的两条版本线：
//   0.3 线：>= 0.3.0-rc.4
//   0.4 线：>= 0.4.0-rc.1
// 其余（两条线的更低预发布、0.4.0-alpha.*、0.5+、更老的主次线）一律拒绝。

function parse(version) {
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(version);
  if (!m) throw new Error('非法 SemVer：' + version);
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] };
}

function comparePre(a, b) {
  if (a.length === 0 || b.length === 0) return b.length - a.length; // 正式版 > 预发布
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    if (xn && yn) return Number(x) - Number(y);
    if (xn) return -1;
    if (yn) return 1;
    return x < y ? -1 : 1;
  }
  return a.length - b.length;
}

function compare(a, b) {
  const x = typeof a === 'string' ? parse(a) : a;
  const y = typeof b === 'string' ? parse(b) : b;
  for (let i = 0; i < 3; i += 1) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  return comparePre(x.pre, y.pre);
}

/** npm semver 的 caret 语义，按 DSH 的 includePrerelease: true 口径求值。 */
function satisfies(version, range) {
  const v = parse(version);
  return range.split('||').some((part) => {
    const clause = part.trim();
    const m = /^\^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(clause);
    if (!m) throw new Error('不支持的版本子句：' + clause);
    const major = Number(m[1]);
    const minor = Number(m[2]);
    const patch = Number(m[3]);
    const low = parse(clause.slice(1));
    const high = major > 0
      ? `${major + 1}.0.0-0`
      : minor > 0
        ? `0.${minor + 1}.0-0`
        : `0.0.${patch + 1}-0`;
    return compare(v, low) >= 0 && compare(v, high) < 0;
  });
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const range = manifest.engines && manifest.engines.dsh;
assert.equal(typeof range, 'string', 'package.json 必须声明 engines.dsh');
assert.ok(range.trim().length > 0, 'engines.dsh 不能为空');

const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
assert.ok(
  readme.includes('engines.dsh: "' + range + '"'),
  'README 的兼容范围声明必须与 package.json 的 engines.dsh 一致'
);

const rng = mulberry32(0x0d5f0411);
const pick = (list) => list[Math.floor(rng() * list.length)];
const PRES = ['', '', '', '0', '1', 'alpha.1', 'alpha.9', 'beta.2', 'rc.1', 'rc.2', 'rc.3', 'rc.4', 'rc.5', 'rc.9'];
const versions = new Set([
  '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5', '0.3.0', '0.3.1-alpha.1', '0.3.9',
  '0.4.0-0', '0.4.0-alpha.1', '0.4.0-alpha.3', '0.4.0-beta.1', '0.4.0-rc.1', '0.4.0-rc.2', '0.4.0', '0.4.1', '0.4.9', '0.4.0+build.5',
  '0.2.9', '0.5.0-0', '0.5.0-rc.1', '0.5.0', '0.5.1', '1.0.0',
]);
for (let i = 0; i < 600; i += 1) {
  const major = pick([0, 0, 0, 0, 1, 2]);
  const minor = pick([0, 1, 2, 3, 4, 5, 6, 9]);
  const patch = pick([0, 1, 2, 3, 7, 9]);
  const pre = pick(PRES);
  versions.add(`${major}.${minor}.${patch}${pre ? '-' + pre : ''}`);
}

const L03 = parse('0.3.0-rc.4');
const L04 = parse('0.4.0-rc.1');
function intended(version) {
  const v = parse(version);
  if (v.core[0] !== 0) return false;
  if (v.core[1] === 3) return compare(v, L03) >= 0;
  if (v.core[1] === 4) return compare(v, L04) >= 0;
  return false;
}

let accepted = 0;
let rejected = 0;
for (const version of versions) {
  const actual = satisfies(version, range);
  assert.equal(actual, intended(version), `engines.dsh 对 ${version} 的判定与声明支持范围不符（range=${range}）`);
  if (actual) accepted += 1;
  else rejected += 1;
}

// 关键回归点单独写清楚（未修复的 ^0.3.0-rc.4 会在这里失败）
assert.equal(satisfies('0.4.0-rc.1', range), true, '必须接纳运行中的 DSH 0.4.0-rc.1');
assert.equal(satisfies('0.4.0', range), true);
assert.equal(satisfies('0.4.9', range), true);
assert.equal(satisfies('0.3.0-rc.4', range), true);
assert.equal(satisfies('0.4.0-alpha.1', range), false);
assert.equal(satisfies('0.5.0', range), false);

console.log(`PASS (property): ${versions.size} 个运行时版本下，engines.dsh 的接纳集合恰为 0.3(>=0.3.0-rc.4) 与 0.4(>=0.4.0-rc.1) 两条版本线（接受 ${accepted}，拒绝 ${rejected}）`);

module.exports = { parse, compare, satisfies, versions, range };
