'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const T = require('../src/core/time'), C = require('../src/core/candles'), I = require('../src/core/indicators');
const P = require('../src/core/patterns'), S = require('../src/core/signals'), B = require('../src/core/backtest'), A = require('../src/core/alerts');
const H = require('./helpers');
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} !~ ${b}`);

test('time: IST buckets and market hours', () => {
  const mon = Date.UTC(2026, 11, 21, 3, 50) / 1000; // Mon 21 Dec 2026 09:20 IST
  assert.equal(T.bucketStart(mon, '15m'), Date.UTC(2026, 11, 21, 3, 45) / 1000);
  assert.equal(T.bucketStart(mon + 3600, '1h'), Date.UTC(2026, 11, 21, 4, 45) / 1000); // 10:20 -> 10:15 bucket
  assert.equal(T.bucketStart(mon, '1d'), Date.UTC(2026, 11, 20, 18, 30) / 1000); // IST midnight
  assert.equal(T.isMarketOpen(mon), true);
  assert.equal(T.isMarketOpen(mon - 3600), false); // 08:20 IST
  assert.equal(T.isMarketOpen(mon - 86400), false); // Sunday
  const last1h = Date.UTC(2026, 11, 21, 9, 45) / 1000; // 15:15 IST bar
  assert.equal(T.barEnd(last1h, '1h'), Date.UTC(2026, 11, 21, 10, 0) / 1000); // ends at 15:30, not 16:15
  assert.equal(T.isClosed({ t: last1h }, '1h', last1h + 100), false);
  assert.equal(T.isClosed({ t: last1h }, '1h', last1h + 900), true);
});

test('candles: ticks build bars, off-hours ignored', () => {
  const t0 = Date.UTC(2026, 11, 21, 3, 46) / 1000, bars = [];
  C.applyTick(bars, '15m', 100, 10, t0); C.applyTick(bars, '15m', 103, 5, t0 + 60); C.applyTick(bars, '15m', 99, 5, t0 + 120);
  assert.equal(bars.length, 1); assert.deepEqual([bars[0].o, bars[0].h, bars[0].l, bars[0].c, bars[0].v], [100, 103, 99, 99, 20]);
  C.applyTick(bars, '15m', 101, 1, t0 + 900); assert.equal(bars.length, 2);
  assert.equal(C.applyTick(bars, '15m', 101, 1, t0 - 7200), null); // before the open
  assert.equal(C.mergeBars([{ t: 1, c: 1 }, { t: 2, c: 2 }], [{ t: 2, c: 9 }, { t: 3, c: 3 }]).map((b) => b.c).join(), '1,9,3');
});

test('indicators: known values', () => {
  assert.deepEqual(I.sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  const e = I.ema([1, 2, 3, 4, 5], 3); assert.equal(e[2], 2); near(e[3], 3); near(e[4], 4);
  assert.equal(I.rsi(Array.from({ length: 30 }, (_, i) => 100 + i), 14)[29], 100);
  assert.equal(I.rsi(Array.from({ length: 30 }, (_, i) => 100 - i), 14)[29], 0);
  // Wilder's textbook RSI example (14 closes)
  const w = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.00, 46.03, 46.41, 46.22, 45.64];
  const r = I.rsi(w, 14); near(r[14], 70.53, 0.1); near(r[15], 66.32, 0.1); near(r[16], 66.55, 0.1);
  const b = I.bollinger([1, 2, 3, 4, 5], 5, 2); near(b.mid[4], 3); near(b.upper[4], 3 + 2 * Math.sqrt(2));
  const m = I.macd(Array.from({ length: 60 }, (_, i) => 100 + i)); assert.ok(m.macd[59] > 0 && m.macd[30] != null && m.signal[40] != null);
});

test('indicators: supertrend and adx react to trends', () => {
  const cs = H.fromPath(100, [[160, 60], [90, 40]]);
  const st = I.supertrend(cs, 10, 3), ad = I.adx(cs, 14);
  assert.equal(st.dir[50], 1); assert.equal(st.dir[cs.length - 1], -1);
  assert.ok(ad[55] > 25, 'strong trend should give high ADX: ' + ad[55]);
  assert.ok(I.atr(cs, 14)[40] > 0);
});

test('patterns: double top / double bottom', () => {
  const dt = H.fromPath(100, [[120, 20], [108, 10], [120, 10], [100, 15]]);
  const i = H.firstFire(dt, 'double_top', P); assert.ok(i > 0, 'double top not found'); assert.ok(i >= 45, 'should fire on the neckline break, not earlier: ' + i);
  assert.equal(H.ids(dt, 25, P).includes('double_top'), false);
  const db = H.fromPath(120, [[100, 20], [112, 10], [100, 10], [120, 15]]);
  assert.ok(H.firstFire(db, 'double_bottom', P) > 0, 'double bottom not found');
  const rw = H.walk(300, { seed: 3 }); // random data should rarely trigger these
  let c = 0; for (let k = 30; k < 300; k++) if (H.ids(rw, k, P).some((x) => x === 'double_top' || x === 'double_bottom')) c++;
  assert.ok(c < 8, 'too many double top/bottom hits on random data: ' + c);
});

test('patterns: head & shoulders and inverse', () => {
  const hs = H.fromPath(100, [[110, 12], [103, 8], [120, 12], [103, 12], [110, 8], [95, 12]]);
  assert.ok(H.firstFire(hs, 'head_shoulders', P) > 0, 'H&S not found');
  const ihs = H.fromPath(120, [[110, 12], [117, 8], [100, 12], [117, 12], [110, 8], [128, 12]]);
  assert.ok(H.firstFire(ihs, 'inv_head_shoulders', P) > 0, 'inverse H&S not found');
});

test('patterns: ascending triangle breakout and S/R breakout', () => {
  const tri = H.fromPath(100, [[110, 10], [102, 8], [110, 8], [104, 8], [110, 8], [106, 8], [110, 8], [107, 8], [118, 10]]);
  assert.ok(H.firstFire(tri, 'triangle_up', P) > 0, 'triangle breakout not found');
  const sr = H.fromPath(100, [[110, 8], [100, 8], [110, 8], [100, 8], [110, 8], [100, 8], [110, 8], [115, 4]]);
  for (let k = 1; k <= 4; k++) sr[sr.length - k].v = 4000;
  assert.ok(H.firstFire(sr, 'breakout', P) > 0, 'S/R breakout not found');
});

test('patterns: candlesticks', () => {
  const base = H.fromPath(100, [[94, 10]]);
  const last = base[base.length - 1];
  const bear = { t: last.t + 86400, o: 95, h: 95.2, l: 93.8, c: 94, v: 1000 };
  const bull = { t: last.t + 2 * 86400, o: 93.8, h: 96, l: 93.7, c: 95.6, v: 1000 };
  const cs = [...base, bear, bull];
  assert.ok(H.ids(cs, cs.length - 1, P).includes('bull_engulfing'));
  const ham = [...base, { t: last.t + 86400, o: 94.2, h: 94.22, l: 92, c: 94.1, v: 1000 }];
  assert.ok(H.ids(ham, ham.length - 1, P).includes('hammer'));
  const up = H.fromPath(100, [[108, 10]]);
  const star = [...up, { t: up[up.length - 1].t + 86400, o: 108.2, h: 111, l: 108.19, c: 108.3, v: 1000 }];
  assert.ok(H.ids(star, star.length - 1, P).includes('shooting_star'));
});

test('patterns never look at the future', () => {
  const cs = H.fromPath(100, [[120, 20], [108, 10], [120, 10], [100, 15]]);
  for (const i of [30, 40, 50]) assert.deepEqual(P.allPatternsAt(cs, i), P.allPatternsAt(cs.slice(0, i + 1), i));
});

test('signals: bias follows the trend', () => {
  const up = S.bias(H.walk(300, { drift: 0.004, vol: 0.006 })), dn = S.bias(H.walk(300, { drift: -0.004, vol: 0.006 }));
  assert.ok(up.score >= 40 && /Bullish/.test(up.label), 'uptrend ' + up.score);
  assert.ok(dn.score <= -40 && /Bearish/.test(dn.label), 'downtrend ' + dn.score);
  assert.ok(up.reasons.length >= 5);
  assert.equal(S.bias(H.walk(10)).label, 'Not enough data');
});

test('alerts: detectors fire on the right candle only', () => {
  let cs = H.fromPath(100, [[100, 40], [130, 30]]);
  const ema = A.makeDetector({ type: 'ema_cross', params: { fast: 10, slow: 30 } }, cs);
  const hits = cs.map((_, i) => ema(i)).map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  assert.equal(hits.length, 1); assert.ok(hits[0] > 40 && hits[0] < 60, 'cross bar ' + hits[0]);
  assert.equal(ema(hits[0]).dir, 1);
  cs = H.fromPath(100, [[110, 20], [80, 15]]);
  const rsi = A.makeDetector({ type: 'rsi', params: { level: 30, mode: 'below' } }, cs);
  assert.equal(cs.filter((_, i) => rsi(i)).length, 1);
  cs = H.fromPath(100, [[100, 30]]); cs.push({ t: cs[29].t + 86400, o: 100, h: 106, l: 99.5, c: 105, v: 9000 });
  assert.ok(A.makeDetector({ type: 'vol_spike', params: { mult: 3 } }, cs)(cs.length - 1));
  assert.ok(A.makeDetector({ type: 'pct_move', params: { pct: 3 } }, cs)(cs.length - 1));
  assert.equal(A.makeDetector({ type: 'pct_move', params: { pct: 9 } }, cs)(cs.length - 1), null);
  const stf = A.makeDetector({ type: 'supertrend_flip', params: {} }, H.fromPath(100, [[150, 50], [90, 40]]));
  assert.ok(H.fromPath(100, [[150, 50], [90, 40]]).some((_, i) => stf(i) && stf(i).dir === -1));
  assert.equal(A.priceCrossed({ params: { level: 100, mode: 'cross' } }, 99, 101).dir, 1);
  assert.equal(A.priceCrossed({ params: { level: 100, mode: 'above' } }, 101, 99), null);
  assert.equal(A.priceCrossed({ params: { level: 100, mode: 'below' } }, 101, 99).dir, -1);
  assert.match(A.describe({ type: 'rsi', symbol: '*', tf: '15m', params: { level: 30 } }), /RSI\(14\) falls below 30/);
});

test('backtest: statistics are sane and include a baseline', () => {
  const cs = H.walk(1500, { seed: 11, vol: 0.012 }), st = B.patternStats(cs);
  assert.ok(Array.isArray(st) && st.length > 0);
  for (const s of st) for (const h of s.horizons) { if (h.n) { assert.ok(h.hitRate >= 0 && h.hitRate <= 1); assert.ok(h.baseline > 0 && h.baseline < 1); } }
  // an oracle "signal" that knows the future must beat the baseline, proving the maths works
  const oracle = B.signalStats(cs, (c, i) => (i + 5 < c.length && i % 7 === 0 ? [{ id: 'oracle', dir: c[i + 5].c > c[i].c ? 1 : -1 }] : []), [5]);
  assert.ok(oracle[0].horizons[0].hitRate > 0.99);
});
