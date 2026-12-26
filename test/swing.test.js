'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const SW = require('../src/core/swing'), { walk } = require('./helpers'), { Hub } = require('../src/hub');
const big = (cs) => cs.map((b) => ({ ...b, v: b.v * 2e4 }));
const mem = () => { const d = {}; return { get: (k, def) => (d[k] === undefined ? def : JSON.parse(JSON.stringify(d[k]))), set: (k, v) => { d[k] = v; } }; };

test('trade plans: stop and targets on the correct side, risk between 1 and 2.5 ATR', () => {
  let seen = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const cs = big(walk(700, { drift: seed % 2 ? 0.0014 : -0.0014, vol: 0.013, seed })), a = SW.analyse(cs, cs[cs.length - 1].t + 86400); assert.ok(a && a.ctx);
    for (const x of [a.long, a.short].filter(Boolean)) {
      const p = x.plan, d = x.dir; seen++;
      assert.ok(d * (p.t1 - p.entry) > 0 && d * (p.entry - p.stop) > 0 && d * (p.t2 - p.t1) > 0, 'sides');
      assert.ok(Math.abs(p.t1 - p.entry - d * 2 * p.risk) < 1e-6 && Math.abs(p.t2 - p.entry - d * 3 * p.risk) < 1e-6, '2R and 3R');
      assert.ok(p.risk >= p.atr - 1e-9 && p.risk <= 2.5 * p.atr + 1e-9 && p.estDays >= 3 && p.estDays <= 90);
      assert.ok(x.types.length && x.pts.trend >= 0 && x.pts.trigger > 0 && x.bt.n >= 0 && x.reasons.length >= 4);
    }
  }
  assert.ok(seen >= 5, 'synthetic trends produce ideas');
  const thin = walk(700, { drift: 0.0014, vol: 0.013, seed: 1 }), r = SW.analyse(thin, thin[thin.length - 1].t + 86400); assert.ok(r && !r.long && !r.short, 'illiquid stocks are skipped');
  assert.equal(SW.analyse(thin.slice(0, 40), 0), null);
});

test('back-test simulation: stop first, target first, and time exit', () => {
  const mk = (rows) => ({ n: rows.length, h: rows.map((r) => r[0]), l: rows.map((r) => r[1]), c: rows.map((r) => r[2]) }), p = { entry: 100, stop: 95, t1: 110, risk: 5 };
  assert.deepEqual(SW.simulate(mk([[100, 100, 100], [111, 99, 105]]), 0, 1, p), { r: 2, o: 'win' });
  assert.deepEqual(SW.simulate(mk([[100, 100, 100], [101, 94, 96]]), 0, 1, p), { r: -1, o: 'loss' });
  assert.equal(SW.simulate(mk([[100, 100, 100], [111, 94, 100]]), 0, 1, p).o, 'loss', 'both in one candle counts as the stop (conservative)');
  assert.deepEqual(SW.simulate(mk([[100, 100, 100], [90, 90, 94]]), 0, -1, { entry: 100, stop: 105, t1: 90, risk: 5 }), { r: 2, o: 'win' });
  assert.equal(SW.simulate(mk([[100, 100, 100], [101, 99, 100]]), 0, 1, p), null, 'a trade that is still running is not counted');
});

test('fundamentals: longs want growing PAT, falling debt, strong guidance; shorts the inverse', () => {
  const good = { pat: 30, debt: 'reducing', guide: 'strong' }, bad = { pat: -20, debt: 'rising', guide: 'weak' };
  assert.equal(SW.fundScore(good, 1), 1); assert.ok(SW.fundScore(bad, 1) < 0.1);
  assert.equal(SW.fundScore(bad, -1), 1); assert.ok(SW.fundScore(good, -1) < 0.01);
  assert.equal(SW.fundScore(null, 1), null); assert.equal(SW.fundScore({ pat: null, debt: null, guide: null }, 1), null);
  assert.ok(SW.fundScore({ guide: 'strong' }, 1) === 1, 'a missing field is skipped, not guessed');
});

test('sector table and finalize: rejects the wrong sector, adds sector and fundamentals points', () => {
  const ctx = (r) => ({ r1: r, r3: r, above50: r > 0 }), m = new Map([['A', [ctx(0.1), ctx(0.12), ctx(0.09)]], ['B', [ctx(0.01), ctx(0.02), ctx(0)]], ['C', [ctx(-0.08), ctx(-0.1), ctx(-0.07)]], ['D', [ctx(0.1)]]]);
  const t = SW.sectorTable(m); assert.deepEqual(t.map((x) => x.name), ['A', 'B', 'C']); assert.equal(t[0].pct, 1); assert.equal(t[2].pct, 0); assert.equal(t[0].rank, 1);
  const cs = big(walk(700, { drift: 0.0014, vol: 0.013, seed: 1 })); let base = null; for (let s = 1; s < 40 && !base; s++) { const c2 = big(walk(700, { drift: 0.0014, vol: 0.013, seed: s })); base = SW.analyse(c2, c2[c2.length - 1].t + 86400).long; } assert.ok(base && cs);
  assert.equal(SW.finalize(base, t[2], null, 1), null, 'a long in the weakest sector is rejected');
  const a = SW.finalize(base, t[0], { pat: 30, debt: 'reducing', guide: 'strong' }, 1), b = SW.finalize(base, t[0], null, 1), c = SW.finalize(base, null, null, 1);
  assert.equal(a.confidence, 'Full checklist'); assert.equal(b.confidence, 'Technical + sector'); assert.equal(c.confidence, 'Technical only');
  assert.ok(a.pts.sector === 15 && a.pts.fund === 20 && a.score >= 0 && a.score <= 100 && a.reasons.some((r) => r.includes('Sector A')) && a.reasons.some((r) => r.includes('Fundamentals')));
  assert.ok(a.warnings.some((w) => /events/.test(w)) && !a.warnings.some((w) => /F&O/.test(w)));
  const sh = SW.finalize({ ...base, dir: -1 }, t[2], { pat: 40, debt: 'reducing', guide: 'strong' }, -1); assert.ok(sh.warnings.some((w) => /F&O/.test(w)) && sh.warnings.some((w) => /Fundamentals are strong for a short/.test(w)));
});

test('hub: swing view, fundamentals editor and scan universe', async () => {
  const { DemoProvider } = require('../src/providers/demo'), hub = new Hub(mem()); hub.setProvider(new DemoProvider()); hub.setScope('large');
  assert.ok(hub.scanUniverse().includes('ZENTEC'), 'stocks with fundamentals are always scanned');
  hub.setFund('KAYNES', { pat: '35', debt: 'reducing', guide: 'strong' }); assert.deepEqual(hub.fundUser.KAYNES, { pat: 35, debt: 'reducing', guide: 'strong', note: 'Entered by you' }); assert.ok(hub.scanUniverse().includes('KAYNES'));
  hub.setFund('KAYNES', { pat: '', debt: '', guide: '' }); assert.equal(hub.fundUser.KAYNES, undefined);
  assert.throws(() => hub.setFund('bad symbol', {}), /NSE symbol/); hub.setFund('X1', { pat: 5000, debt: 'weird', guide: 'strong' }); assert.deepEqual([hub.fundUser.X1.pat, hub.fundUser.X1.debt], [1000, null]);
  await hub.scan(); const v = hub.swingView(); assert.ok(v.progress.total > 100 && Array.isArray(v.long) && Array.isArray(v.short) && v.sectors.length >= 5, 'scanned a market and ranked sectors');
  for (const it of [...v.long, ...v.short]) { assert.ok(Number.isInteger(it.score) && it.score >= SW.MIN_SCORE && it.symbol && it.plan.entry && it.reasons.length); assert.ok(v.long.length <= 7 && v.short.length <= 7); }
  assert.ok(v.sectors.every((s, i, a) => !i || a[i - 1].score >= s.score), 'sectors ranked strongest first'); hub.stop();
});
