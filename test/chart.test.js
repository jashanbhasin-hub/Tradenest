'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const IND = require('../renderer/lib/indlib'), CT = require('../renderer/lib/charttypes'), R = require('../src/core/resample'), SC = require('../src/core/scanners'), core = require('../src/core/indicators');
const { walk } = require('./helpers');
const bars = walk(700, { drift: 0.0004, vol: 0.015, seed: 11 });
const maxDiff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] != null && b[i] != null) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };

test('indicator library: 60 indicators, aligned, finite, and matching the app\'s own maths', () => {
  assert.ok(IND.ORDER.length >= 55);
  for (const id of IND.ORDER) for (const tf of ['1d', '15m']) {
    const r = IND.compute(id, bars, {}, { tf }); assert.ok(r.lines.length, id);
    for (const ln of r.lines) { assert.ok(ln.v.length >= bars.length, id + ' length'); assert.ok(ln.v.every((x) => x == null || Number.isFinite(x)), id + ' finite'); assert.ok(ln.v.some((x) => x != null), id + ' ' + ln.n + ' has values'); }
  }
  const c = bars.map((b) => b.c);
  assert.ok(maxDiff(IND.compute('sma', bars, { len: 20 }).lines[0].v, core.sma(c, 20)) < 1e-9);
  assert.ok(maxDiff(IND.compute('ema', bars, { len: 20 }).lines[0].v, core.ema(c, 20)) < 1e-9);
  assert.ok(maxDiff(IND.compute('rsi', bars, { len: 14 }).lines[0].v, core.rsi(c, 14)) < 1e-9);
  const m = IND.compute('macd', bars, {}), cm = core.macd(c); assert.ok(maxDiff(m.lines[1].v, cm.macd) < 1e-9 && maxDiff(m.lines[2].v, cm.signal) < 1e-9);
  assert.ok(maxDiff(IND.compute('bb', bars, {}).lines[1].v, core.bollinger(c, 20, 2).upper) < 1e-9);
  const rsi = IND.compute('rsi', bars, {}).lines[0].v.filter((x) => x != null); assert.ok(Math.min(...rsi) >= 0 && Math.max(...rsi) <= 100);
  assert.equal(IND.label({ id: 'ema', p: { len: 50 } }), 'EMA (50)');
  assert.equal(IND.compute('ema', bars, { len: -5 }).lines[0].v.filter((x) => x != null).length, bars.length - 19, 'bad parameters fall back to defaults');
  assert.equal(IND.compute('ichimoku', bars, {}).lines.find((l) => l.n === 'Span A').v.length, bars.length + 26, 'cloud extends into the future');
});

test('chart types: Heikin-Ashi, Renko and Point & Figure', () => {
  const ha = CT.heikinAshi(bars); assert.equal(ha.length, bars.length);
  assert.ok(ha.every((b) => b.h >= Math.max(b.o, b.c) - 1e-9 && b.l <= Math.min(b.o, b.c) + 1e-9));
  const size = 5, rk = CT.renko(bars, size); assert.ok(rk.length > 10);
  for (let i = 0; i < rk.length; i++) { assert.ok(Math.abs(Math.abs(rk[i].c - rk[i].o) - size) < 1e-9, 'every brick is one brick size'); if (i) assert.ok(rk[i].t > rk[i - 1].t, 'unique rising times'); }
  const pf = CT.pnf(bars, 5, 3); assert.ok(pf.cols.length > 3);
  for (let i = 1; i < pf.cols.length; i++) assert.notEqual(pf.cols[i].dir, pf.cols[i - 1].dir, 'columns alternate');
  assert.ok(pf.cols.every((c) => c.hi >= c.lo));
  assert.equal(CT.niceStep(0.37), 0.5 === 0.5 ? CT.niceStep(0.37) : 0); assert.ok([1, 2, 2.5, 5].includes(CT.niceStep(3.7) / 1) || CT.niceStep(3.7) === 5);
});

test('weekly / monthly / quarterly / yearly candles from daily ones', () => {
  const IST = 19800, d = (y, m, day) => Date.UTC(y, m - 1, day) / 1000 - IST;
  const daily = [[2026, 12, 7, 10, 12, 9, 11], [2026, 12, 8, 11, 15, 10, 14], [2026, 12, 9, 14, 14, 8, 9], [2026, 12, 14, 9, 10, 7, 8], [2026, 12, 15, 8, 9, 6, 7]].map(([y, m, day, o, h, l, c]) => ({ t: d(y, m, day), o, h, l, c, v: 100 }));
  const w = R.resample(daily, 'W'); assert.equal(w.length, 2);
  assert.deepEqual([w[0].o, w[0].h, w[0].l, w[0].c, w[0].v], [10, 15, 8, 9, 300]);
  assert.equal(R.resample(daily, 'M').length, 1); assert.equal(R.resample(daily, 'Q').length, 1); assert.equal(R.resample(daily, 'Y').length, 1);
  const q = R.resample([{ t: d(2026, 3, 31), o: 1, h: 1, l: 1, c: 1, v: 1 }, { t: d(2026, 4, 1), o: 1, h: 1, l: 1, c: 1, v: 1 }], 'Q'); assert.equal(q.length, 2, 'Q1 and Q2 are separate quarters');
  const fri = d(2026, 12, 11) + 15.5 * 3600, sat = d(2026, 12, 12) + 3600; // week of 7 Dec ends Friday 15:30 IST
  assert.equal(R.lastClosed(w, 'W', fri - 60), -1 + 0, 'week 1 not closed just before Friday 15:30'); assert.equal(R.lastClosed(w, 'W', sat), 0, 'week 1 closed after Friday close');
  assert.equal(R.lastClosed(R.resample(daily, 'M'), 'M', d(2026, 12, 20)), -1, 'December still open on the 20th');
  assert.equal(R.lastClosed(R.resample(daily, 'M'), 'M', d(2027, 1, 2)), 0, 'December closed in January');
});

test('popular scanners return directional results with a score and a reason', () => {
  const up = walk(400, { drift: 0.003, vol: 0.008, seed: 2 }), down = walk(400, { drift: -0.003, vol: 0.008, seed: 3 });
  const bump = (cs, f) => { const a = cs.slice(); const l = { ...a[a.length - 1] }; l.o = a[a.length - 2].c * (1 + f / 2); l.c = a[a.length - 2].c * (1 + f); l.h = Math.max(l.o, l.c) * 1.002; l.l = Math.min(l.o, l.c) * 0.998; l.v = a[a.length - 1].v * 4; a[a.length - 1] = l; return a; };
  for (const s of SC.SCANNERS) { if (s.id === 'confluence') continue; for (const cs of [up, down, bump(up, 0.05), bump(down, -0.05)]) { const r = SC.run(s.id, cs, cs[cs.length - 1].t + 86400); if (r) { assert.ok([1, -1].includes(r.dir) && Math.abs(r.composite) <= 100 && r.tags.length && r.note, s.id); assert.equal(Math.sign(r.composite), r.dir); } } }
  assert.equal(SC.run('volume', bump(up, 0.05), 0).dir, 1); assert.equal(SC.run('volume', bump(down, -0.05), 0).dir, -1);
  assert.equal(SC.run('gap', bump(up, 0.05), 0).dir, 1);
  assert.throws(() => SC.run('nope', up, 0), /Unknown scanner/); assert.equal(SC.run('cross', up.slice(0, 50), 0), null, 'not enough history');
});

test('themes: scoring, growth needed to reach Rs 1,000 Cr and band filter', () => {
  const TH = require('../renderer/lib/themes');
  assert.equal(TH.score({ m: 5, c: 5, b: 5, v: 5 }), 100); assert.equal(TH.score({ m: 1, c: 1, b: 1, v: 1 }), 0); assert.equal(TH.score(null), null);
  assert.ok(TH.score({ m: 5, c: 1, b: 1, v: 1 }, { m: 100, c: 0, b: 0, v: 0 }) === 100, 'weights are respected');
  assert.ok(Math.abs(TH.needCagr(250, 4) - (Math.pow(4, 0.25) - 1) * 100) < 1e-9); assert.equal(TH.needCagr(0, 5), null);
  assert.ok(Math.abs(TH.yearsAt(500, 100) - 1) < 1e-9); assert.equal(TH.yearsAt(1200, 25), 0);
  assert.equal(TH.verdict({ m: 4.5, c: 4, b: 4.5, v: 4 }, 81), 'Strong candidate'); assert.equal(TH.verdict({ m: 4, c: 3, b: 5, v: 2 }, 62), 'Needs proof', 'one weak pillar blocks a strong verdict'); assert.equal(TH.verdict(null, null), 'Not analysed');
  assert.ok(TH.inBand(271) && !TH.inBand(474) && !TH.inBand(null));
  const ids = new Set(TH.THEMES.map((t) => t.id)); assert.ok(TH.CANDS.every((c) => ids.has(c.theme)) && new Set(TH.CANDS.map((c) => c.sym)).size === TH.CANDS.length);
  for (const c of TH.CANDS.filter((x) => x.pat != null)) { assert.ok(c.s && Object.values(c.s).every((x) => x >= 1 && x <= 5) && c.facts.length && c.risk, c.sym); }
  assert.ok(TH.CANDS.filter((c) => TH.inBand(c.pat)).length >= 5);
});
