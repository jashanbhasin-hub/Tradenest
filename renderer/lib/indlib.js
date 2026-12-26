(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.IND = factory(); })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// Indicator library for the chart. Pure functions over arrays; every result array is aligned to the bars (null where not defined yet).
// An indicator's calc(A, p, ctx) returns { lines: [{ n, v, t: 'line' | 'hist' | 'dots', c?, cols? }], refs?: [levels], fixed?: [min, max] }.
const PAL = ['#a65308', '#5b45d6', '#b06cff', '#087f5b', '#c9304e', '#ff9800', '#00bcd4', '#e91e63'];
const UP = '#087f5b', DN = '#c9304e';
const nul = (n) => new Array(n).fill(null);
const num = (x) => x != null && Number.isFinite(x);
function chain(v, fn) { let s = 0; while (s < v.length && !num(v[s])) s++; if (s >= v.length) return nul(v.length); return nul(s).concat(fn(v.slice(s))); }
const zip = (a, b, f) => a.map((x, i) => (num(x) && num(b[i]) ? f(x, b[i], i) : null));
const sma = (v, n) => chain(v, (a) => { const o = nul(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; });
const ema = (v, n) => chain(v, (a) => { const o = nul(a.length); if (a.length < n) return o; const k = 2 / (n + 1); let e = 0; for (let i = 0; i < n; i++) e += a[i]; e /= n; o[n - 1] = e; for (let i = n; i < a.length; i++) { e = a[i] * k + e * (1 - k); o[i] = e; } return o; });
const rma = (v, n) => chain(v, (a) => { const o = nul(a.length); if (a.length < n) return o; let e = 0; for (let i = 0; i < n; i++) e += a[i]; e /= n; o[n - 1] = e; for (let i = n; i < a.length; i++) { e = (e * (n - 1) + a[i]) / n; o[i] = e; } return o; });
const wma = (v, n) => chain(v, (a) => { const o = nul(a.length), d = (n * (n + 1)) / 2; for (let i = n - 1; i < a.length; i++) { let s = 0; for (let j = 0; j < n; j++) s += a[i - j] * (n - j); o[i] = s / d; } return o; });
const hma = (v, n) => { const w1 = wma(v, Math.max(1, Math.floor(n / 2))), w2 = wma(v, n); return wma(zip(w1, w2, (a, b) => 2 * a - b), Math.max(1, Math.round(Math.sqrt(n)))); };
const dema = (v, n) => { const e1 = ema(v, n), e2 = ema(e1, n); return zip(e1, e2, (a, b) => 2 * a - b); };
const tema = (v, n) => { const e1 = ema(v, n), e2 = ema(e1, n), e3 = ema(e2, n); return e1.map((a, i) => (num(a) && num(e2[i]) && num(e3[i]) ? 3 * a - 3 * e2[i] + e3[i] : null)); };
const stdev = (v, n) => chain(v, (a) => { const o = nul(a.length); for (let i = n - 1; i < a.length; i++) { let m = 0; for (let j = 0; j < n; j++) m += a[i - j]; m /= n; let s = 0; for (let j = 0; j < n; j++) s += (a[i - j] - m) ** 2; o[i] = Math.sqrt(s / n); } return o; });
const highest = (v, n) => chain(v, (a) => { const o = nul(a.length); for (let i = n - 1; i < a.length; i++) { let m = -Infinity; for (let j = 0; j < n; j++) if (a[i - j] > m) m = a[i - j]; o[i] = m; } return o; });
const lowest = (v, n) => chain(v, (a) => { const o = nul(a.length); for (let i = n - 1; i < a.length; i++) { let m = Infinity; for (let j = 0; j < n; j++) if (a[i - j] < m) m = a[i - j]; o[i] = m; } return o; });
const sumN = (v, n) => chain(v, (a) => { const o = nul(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s; } return o; });
const shift = (v, k) => v.map((_, i) => (i - k >= 0 && i - k < v.length ? v[i - k] : null)); // k>0 moves values to later bars
const trueRange = (A) => A.c.map((_, i) => (i === 0 ? A.h[i] - A.l[i] : Math.max(A.h[i] - A.l[i], Math.abs(A.h[i] - A.c[i - 1]), Math.abs(A.l[i] - A.c[i - 1]))));
const atr = (A, n) => rma(trueRange(A), n);
const rsi = (c, n) => chain(c, (a) => { const o = nul(a.length); if (a.length <= n) return o; let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = a[i] - a[i - 1]; if (d >= 0) g += d; else l -= d; } g /= n; l /= n; const val = () => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l)); o[n] = val(); for (let i = n + 1; i < a.length; i++) { const d = a[i] - a[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = val(); } return o; });
const roc = (v, n) => v.map((x, i) => (i >= n && num(x) && num(v[i - n]) && v[i - n] !== 0 ? 100 * (x / v[i - n] - 1) : null));
const signCols = (v) => v.map((x) => (x == null ? null : x >= 0 ? UP : DN));
const changeCols = (v) => v.map((x, i) => (x == null ? null : i > 0 && num(v[i - 1]) && x < v[i - 1] ? DN : UP));
const cum = (v) => { let s = 0; return v.map((x) => (num(x) ? (s += x) : null)); };
const tp = (A) => A.c.map((c, i) => (A.h[i] + A.l[i] + c) / 3);
const hl2 = (A) => A.c.map((_, i) => (A.h[i] + A.l[i]) / 2);
const stochK = (h, l, c, n) => { const hh = highest(h, n), ll = lowest(l, n); return c.map((x, i) => (num(hh[i]) ? (hh[i] === ll[i] ? 50 : (100 * (x - ll[i])) / (hh[i] - ll[i])) : null)); };
const macdCalc = (c, f, s, g) => { const m = zip(ema(c, f), ema(c, s), (a, b) => a - b), sig = ema(m, g); return { m, sig, h: zip(m, sig, (a, b) => a - b) }; };
const bbCalc = (c, n, k) => { const mid = sma(c, n), sd = stdev(c, n); return { mid, up: zip(mid, sd, (m, s) => m + k * s), lo: zip(mid, sd, (m, s) => m - k * s) }; };
const IST = 19800, INTRADAY = new Set(['1m', '5m', '15m', '30m', '1h']);
const dayKey = (t) => Math.floor((t + IST) / 86400);
function psar(A, step, max) {
  const n = A.c.length, o = nul(n); if (n < 2) return o;
  let bull = A.c[1] >= A.c[0], af = step, ep = bull ? A.h[0] : A.l[0], sar = bull ? A.l[0] : A.h[0]; o[0] = sar;
  for (let i = 1; i < n; i++) {
    sar += af * (ep - sar);
    if (bull) { sar = Math.min(sar, A.l[i - 1], i > 1 ? A.l[i - 2] : A.l[i - 1]); if (A.l[i] < sar) { bull = false; sar = ep; ep = A.l[i]; af = step; } else if (A.h[i] > ep) { ep = A.h[i]; af = Math.min(af + step, max); } }
    else { sar = Math.max(sar, A.h[i - 1], i > 1 ? A.h[i - 2] : A.h[i - 1]); if (A.h[i] > sar) { bull = true; sar = ep; ep = A.h[i]; af = step; } else if (A.l[i] < ep) { ep = A.l[i]; af = Math.min(af + step, max); } }
    o[i] = sar;
  }
  return o;
}
function supertrend(A, n, m) {
  const len = A.c.length, a = atr(A, n), up = nul(len), dn = nul(len), dir = nul(len), fu = nul(len), fl = nul(len), mid = hl2(A); let d = 1;
  for (let i = 0; i < len; i++) {
    if (!num(a[i])) continue;
    const bu = mid[i] + m * a[i], bl = mid[i] - m * a[i];
    if (fu[i - 1] == null) { fu[i] = bu; fl[i] = bl; d = A.c[i] >= mid[i] ? 1 : -1; }
    else { fu[i] = bu < fu[i - 1] || A.c[i - 1] > fu[i - 1] ? bu : fu[i - 1]; fl[i] = bl > fl[i - 1] || A.c[i - 1] < fl[i - 1] ? bl : fl[i - 1]; if (d < 0 && A.c[i] > fu[i]) d = 1; else if (d > 0 && A.c[i] < fl[i]) d = -1; }
    dir[i] = d; if (d > 0) up[i] = fl[i]; else dn[i] = fu[i];
  }
  return { up, dn, dir };
}
function adxCalc(A, n) {
  const len = A.c.length, pdm = nul(len), mdm = nul(len); pdm[0] = 0; mdm[0] = 0;
  for (let i = 1; i < len; i++) { const u = A.h[i] - A.h[i - 1], d = A.l[i - 1] - A.l[i]; pdm[i] = u > d && u > 0 ? u : 0; mdm[i] = d > u && d > 0 ? d : 0; }
  const a = atr(A, n), p = rma(pdm, n), m = rma(mdm, n);
  const pdi = zip(p, a, (x, y) => (y ? (100 * x) / y : 0)), mdi = zip(m, a, (x, y) => (y ? (100 * x) / y : 0));
  const dx = zip(pdi, mdi, (x, y) => (x + y ? (100 * Math.abs(x - y)) / (x + y) : 0));
  return { pdi, mdi, adx: rma(dx, n) };
}
function linreg(c, n, dev) {
  const len = c.length, val = nul(len), up = nul(len), lo = nul(len);
  for (let i = n - 1; i < len; i++) {
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (let j = 0; j < n; j++) { const y = c[i - n + 1 + j]; sx += j; sy += y; sxy += j * y; sxx += j * j; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n; let ss = 0;
    for (let j = 0; j < n; j++) ss += (c[i - n + 1 + j] - (a + b * j)) ** 2;
    const y = a + b * (n - 1), sd = Math.sqrt(ss / n); val[i] = y; up[i] = y + dev * sd; lo[i] = y - dev * sd;
  }
  return { val, up, lo };
}

// ---------- catalogue ----------
const C = {}, ORDER = [];
const P = (k, l, d, o = {}) => ({ k, l, d, ...o });
const def = (id, name, group, overlay, params, calc, o = {}) => { C[id] = { id, name, group, overlay, params, calc, ...o }; ORDER.push(id); };
const L = (n, v, o = {}) => ({ n, v, t: 'line', ...o });
const LEN = (d) => [P('len', 'Length', d)];

// Trend / moving averages (drawn on the price chart)
def('sma', 'Moving Average (SMA)', 'Trend', true, LEN(20), (A, p) => ({ lines: [L('SMA', sma(A.c, p.len))] }));
def('ema', 'Moving Average Exponential (EMA)', 'Trend', true, LEN(20), (A, p) => ({ lines: [L('EMA', ema(A.c, p.len))] }));
def('wma', 'Weighted Moving Average (WMA)', 'Trend', true, LEN(20), (A, p) => ({ lines: [L('WMA', wma(A.c, p.len))] }));
def('vwma', 'Volume Weighted MA (VWMA)', 'Trend', true, LEN(20), (A, p) => { const pv = sumN(A.c.map((c, i) => c * A.v[i]), p.len), vv = sumN(A.v, p.len); return { lines: [L('VWMA', zip(pv, vv, (a, b) => (b ? a / b : null)))] }; });
def('hma', 'Hull Moving Average (HMA)', 'Trend', true, LEN(21), (A, p) => ({ lines: [L('HMA', hma(A.c, p.len))] }));
def('dema', 'Double EMA (DEMA)', 'Trend', true, LEN(20), (A, p) => ({ lines: [L('DEMA', dema(A.c, p.len))] }));
def('tema', 'Triple EMA (TEMA)', 'Trend', true, LEN(20), (A, p) => ({ lines: [L('TEMA', tema(A.c, p.len))] }));
def('rma', 'Smoothed MA (SMMA / RMA)', 'Trend', true, LEN(14), (A, p) => ({ lines: [L('SMMA', rma(A.c, p.len))] }));
def('linreg', 'Linear Regression Curve + Channel', 'Trend', true, [P('len', 'Length', 50), P('dev', 'Deviations', 2, { step: 0.5 })], (A, p) => { const r = linreg(A.c, p.len, p.dev); return { lines: [L('LinReg', r.val), L('Upper', r.up, { c: '#6b7a90' }), L('Lower', r.lo, { c: '#6b7a90' })] }; });
def('supertrend', 'Supertrend', 'Trend', true, [P('len', 'ATR length', 10), P('mult', 'Factor', 3, { step: 0.5 })], (A, p) => { const s = supertrend(A, p.len, p.mult); return { lines: [L('Up', s.up, { c: UP, w: 2 }), L('Down', s.dn, { c: DN, w: 2 })] }; });
def('psar', 'Parabolic SAR', 'Trend', true, [P('step', 'Start / step', 0.02, { step: 0.01 }), P('max', 'Max', 0.2, { step: 0.05 })], (A, p) => ({ lines: [{ n: 'SAR', v: psar(A, p.step, p.max), t: 'dots' }] }));
def('ichimoku', 'Ichimoku Cloud', 'Trend', true, [P('t', 'Conversion', 9), P('k', 'Base', 26), P('b', 'Span B', 52), P('d', 'Displacement', 26)], (A, p) => {
  const mid = (n) => zip(highest(A.h, n), lowest(A.l, n), (a, b) => (a + b) / 2), ten = mid(p.t), kij = mid(p.k), sa = zip(ten, kij, (a, b) => (a + b) / 2), sb = mid(p.b), n = A.c.length;
  const fwd = (v) => { const o = nul(n + p.d); v.forEach((x, i) => { o[i + p.d] = x; }); return o; };
  return { lines: [L('Conversion', ten, { c: '#5b45d6' }), L('Base', kij, { c: '#c9304e' }), L('Lagging', shift(A.c, -p.d), { c: '#b06cff' }), L('Span A', fwd(sa), { c: '#087f5b' }), L('Span B', fwd(sb), { c: '#ff9800' })] };
});
def('bb', 'Bollinger Bands', 'Volatility', true, [P('len', 'Length', 20), P('mult', 'StdDev', 2, { step: 0.5 })], (A, p) => { const b = bbCalc(A.c, p.len, p.mult); return { lines: [L('Basis', b.mid, { c: '#a65308' }), L('Upper', b.up, { c: '#5b45d6' }), L('Lower', b.lo, { c: '#5b45d6' })] }; });
def('keltner', 'Keltner Channels', 'Volatility', true, [P('len', 'Length', 20), P('mult', 'Multiplier', 2, { step: 0.5 }), P('atr', 'ATR length', 10)], (A, p) => { const m = ema(A.c, p.len), a = atr(A, p.atr); return { lines: [L('Basis', m, { c: '#a65308' }), L('Upper', zip(m, a, (x, y) => x + p.mult * y), { c: '#5b45d6' }), L('Lower', zip(m, a, (x, y) => x - p.mult * y), { c: '#5b45d6' })] }; });
def('donchian', 'Donchian Channels', 'Volatility', true, LEN(20), (A, p) => { const u = highest(A.h, p.len), l = lowest(A.l, p.len); return { lines: [L('Upper', u, { c: '#5b45d6' }), L('Basis', zip(u, l, (a, b) => (a + b) / 2), { c: '#a65308' }), L('Lower', l, { c: '#5b45d6' })] }; });
def('envelope', 'Envelope (MA +/- %)', 'Volatility', true, [P('len', 'Length', 20), P('pct', 'Percent', 2.5, { step: 0.5 })], (A, p) => { const m = sma(A.c, p.len); return { lines: [L('Basis', m, { c: '#a65308' }), L('Upper', m.map((x) => (num(x) ? x * (1 + p.pct / 100) : null)), { c: '#5b45d6' }), L('Lower', m.map((x) => (num(x) ? x * (1 - p.pct / 100) : null)), { c: '#5b45d6' })] }; });
def('chandelier', 'Chandelier Exit', 'Volatility', true, [P('len', 'Length', 22), P('mult', 'ATR multiplier', 3, { step: 0.5 })], (A, p) => { const a = atr(A, p.len), hh = highest(A.h, p.len), ll = lowest(A.l, p.len); return { lines: [L('Long stop', zip(hh, a, (x, y) => x - p.mult * y), { c: UP }), L('Short stop', zip(ll, a, (x, y) => x + p.mult * y), { c: DN })] }; });
def('vwap', 'VWAP (resets each day / month)', 'Volume', true, [], (A, p, x) => {
  const t = tp(A), o = nul(A.c.length); let pv = 0, vv = 0, key = null; const kf = INTRADAY.has(x.tf) ? (i) => dayKey(A.t[i]) : x.tf === '1d' ? (i) => { const d = new Date((A.t[i] + IST) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); } : () => 0;
  for (let i = 0; i < A.c.length; i++) { const k = kf(i); if (k !== key) { key = k; pv = 0; vv = 0; } pv += t[i] * A.v[i]; vv += A.v[i]; o[i] = vv ? pv / vv : t[i]; }
  return { lines: [L('VWAP', o)] };
});
def('pivots', 'Pivot Points (Standard)', 'Trend', true, [], (A, p, x) => {
  const n = A.c.length, P0 = nul(n), R1 = nul(n), S1 = nul(n), R2 = nul(n), S2 = nul(n); let prev = null, cur = null, key = null;
  const set = (i, q) => { const pp = (q.h + q.l + q.c) / 3, r = q.h - q.l; P0[i] = pp; R1[i] = 2 * pp - q.l; S1[i] = 2 * pp - q.h; R2[i] = pp + r; S2[i] = pp - r; };
  for (let i = 0; i < n; i++) {
    if (INTRADAY.has(x.tf)) { const k = dayKey(A.t[i]); if (k !== key) { prev = cur; cur = { h: A.h[i], l: A.l[i], c: A.c[i] }; key = k; } else { cur.h = Math.max(cur.h, A.h[i]); cur.l = Math.min(cur.l, A.l[i]); cur.c = A.c[i]; } if (prev) set(i, prev); }
    else if (i > 0) set(i, { h: A.h[i - 1], l: A.l[i - 1], c: A.c[i - 1] });
  }
  return { lines: [L('Pivot', P0, { c: '#a65308' }), L('R1', R1, { c: DN }), L('R2', R2, { c: DN }), L('S1', S1, { c: UP }), L('S2', S2, { c: UP })] };
});

// Momentum (own pane)
def('rsi', 'Relative Strength Index (RSI)', 'Momentum', false, LEN(14), (A, p) => ({ lines: [L('RSI', rsi(A.c, p.len), { c: '#8a3fc0' })], refs: [30, 70], fixed: [0, 100] }));
def('macd', 'MACD', 'Momentum', false, [P('f', 'Fast', 12), P('s', 'Slow', 26), P('g', 'Signal', 9)], (A, p) => { const m = macdCalc(A.c, p.f, p.s, p.g); return { lines: [{ n: 'Hist', v: m.h, t: 'hist', cols: changeCols(m.h).map((c, i) => (m.h[i] == null ? null : m.h[i] >= 0 ? (c === UP ? '#087f5b' : '#6cbfa4') : (c === DN ? '#c9304e' : '#e68a9c'))) }, L('MACD', m.m, { c: '#5b45d6' }), L('Signal', m.sig, { c: '#ff9800' })], refs: [0] }; });
def('ppo', 'Percentage Price Oscillator (PPO)', 'Momentum', false, [P('f', 'Fast', 12), P('s', 'Slow', 26), P('g', 'Signal', 9)], (A, p) => { const f = ema(A.c, p.f), s = ema(A.c, p.s), m = zip(f, s, (a, b) => (b ? (100 * (a - b)) / b : 0)), sig = ema(m, p.g), h = zip(m, sig, (a, b) => a - b); return { lines: [{ n: 'Hist', v: h, t: 'hist', cols: signCols(h) }, L('PPO', m, { c: '#5b45d6' }), L('Signal', sig, { c: '#ff9800' })], refs: [0] }; });
def('stoch', 'Stochastic', 'Momentum', false, [P('k', '%K length', 14), P('sk', '%K smoothing', 1), P('d', '%D smoothing', 3)], (A, p) => { const k = sma(stochK(A.h, A.l, A.c, p.k), p.sk), d = sma(k, p.d); return { lines: [L('%K', k, { c: '#5b45d6' }), L('%D', d, { c: '#ff9800' })], refs: [20, 80], fixed: [0, 100] }; });
def('stochrsi', 'Stochastic RSI', 'Momentum', false, [P('rl', 'RSI length', 14), P('sl', 'Stoch length', 14), P('k', '%K', 3), P('d', '%D', 3)], (A, p) => { const r = rsi(A.c, p.rl), s = stochK(r, r, r, p.sl), k = sma(s, p.k), d = sma(k, p.d); return { lines: [L('%K', k, { c: '#5b45d6' }), L('%D', d, { c: '#ff9800' })], refs: [20, 80], fixed: [0, 100] }; });
def('cci', 'Commodity Channel Index (CCI)', 'Momentum', false, LEN(20), (A, p) => { const t = tp(A), m = sma(t, p.len), o = nul(A.c.length); for (let i = p.len - 1; i < t.length; i++) { let d = 0; for (let j = 0; j < p.len; j++) d += Math.abs(t[i - j] - m[i]); d /= p.len; o[i] = d ? (t[i] - m[i]) / (0.015 * d) : 0; } return { lines: [L('CCI', o, { c: '#5b45d6' })], refs: [-100, 100] }; });
def('willr', 'Williams %R', 'Momentum', false, LEN(14), (A, p) => { const hh = highest(A.h, p.len), ll = lowest(A.l, p.len); return { lines: [L('%R', A.c.map((c, i) => (num(hh[i]) ? (hh[i] === ll[i] ? -50 : (-100 * (hh[i] - c)) / (hh[i] - ll[i])) : null)), { c: '#b06cff' })], refs: [-20, -80], fixed: [-100, 0] }; });
def('roc', 'Rate of Change (ROC)', 'Momentum', false, LEN(9), (A, p) => ({ lines: [L('ROC', roc(A.c, p.len), { c: '#5b45d6' })], refs: [0] }));
def('mom', 'Momentum (MOM)', 'Momentum', false, LEN(10), (A, p) => ({ lines: [L('MOM', A.c.map((c, i) => (i >= p.len ? c - A.c[i - p.len] : null)), { c: '#5b45d6' })], refs: [0] }));
def('trix', 'TRIX', 'Momentum', false, LEN(15), (A, p) => { const e = ema(ema(ema(A.c, p.len), p.len), p.len); return { lines: [L('TRIX', e.map((x, i) => (i > 0 && num(x) && num(e[i - 1]) && e[i - 1] ? 100 * (x / e[i - 1] - 1) : null)), { c: '#5b45d6' })], refs: [0] }; });
def('ao', 'Awesome Oscillator', 'Momentum', false, [], (A) => { const m = hl2(A), v = zip(sma(m, 5), sma(m, 34), (a, b) => a - b); return { lines: [{ n: 'AO', v, t: 'hist', cols: changeCols(v) }], refs: [0] }; });
def('ac', 'Accelerator Oscillator', 'Momentum', false, [], (A) => { const m = hl2(A), ao = zip(sma(m, 5), sma(m, 34), (a, b) => a - b), v = zip(ao, sma(ao, 5), (a, b) => a - b); return { lines: [{ n: 'AC', v, t: 'hist', cols: changeCols(v) }], refs: [0] }; });
def('uo', 'Ultimate Oscillator', 'Momentum', false, [P('a', 'Fast', 7), P('b', 'Middle', 14), P('c', 'Slow', 28)], (A, p) => { const bp = A.c.map((c, i) => (i ? c - Math.min(A.l[i], A.c[i - 1]) : 0)), tr = A.c.map((c, i) => (i ? Math.max(A.h[i], A.c[i - 1]) - Math.min(A.l[i], A.c[i - 1]) : A.h[i] - A.l[i])), avg = (n) => zip(sumN(bp, n), sumN(tr, n), (a, b) => (b ? a / b : 0)), a = avg(p.a), b = avg(p.b), c = avg(p.c); return { lines: [L('UO', a.map((x, i) => (num(x) && num(b[i]) && num(c[i]) ? (100 * (4 * x + 2 * b[i] + c[i])) / 7 : null)), { c: '#b06cff' })], refs: [30, 70], fixed: [0, 100] }; });
def('cmo', 'Chande Momentum Oscillator', 'Momentum', false, LEN(9), (A, p) => { const up = A.c.map((c, i) => (i ? Math.max(c - A.c[i - 1], 0) : 0)), dn = A.c.map((c, i) => (i ? Math.max(A.c[i - 1] - c, 0) : 0)), su = sumN(up, p.len), sd = sumN(dn, p.len); return { lines: [L('CMO', zip(su, sd, (a, b) => (a + b ? (100 * (a - b)) / (a + b) : 0)), { c: '#5b45d6' })], refs: [-50, 50, 0] }; });
def('kst', 'Know Sure Thing (KST)', 'Momentum', false, [P('sig', 'Signal', 9)], (A, p) => { const s = (r, m) => sma(roc(A.c, r), m); const a = s(10, 10), b = s(15, 10), c = s(20, 10), d = s(30, 15), v = a.map((x, i) => (num(x) && num(b[i]) && num(c[i]) && num(d[i]) ? x + 2 * b[i] + 3 * c[i] + 4 * d[i] : null)); return { lines: [L('KST', v, { c: '#5b45d6' }), L('Signal', sma(v, p.sig), { c: '#ff9800' })], refs: [0] }; });
def('coppock', 'Coppock Curve', 'Momentum', false, [P('w', 'WMA length', 10), P('a', 'Long ROC', 14), P('b', 'Short ROC', 11)], (A, p) => { const r1 = roc(A.c, p.a), r2 = roc(A.c, p.b); return { lines: [L('Coppock', wma(zip(r1, r2, (a, b) => a + b), p.w), { c: '#5b45d6' })], refs: [0] }; });
def('tsi', 'True Strength Index (TSI)', 'Momentum', false, [P('l', 'Long', 25), P('s', 'Short', 13), P('g', 'Signal', 13)], (A, p) => { const m = A.c.map((c, i) => (i ? c - A.c[i - 1] : null)), am = m.map((x) => (num(x) ? Math.abs(x) : null)), n = ema(ema(m, p.l), p.s), d = ema(ema(am, p.l), p.s), t = zip(n, d, (a, b) => (b ? (100 * a) / b : 0)); return { lines: [L('TSI', t, { c: '#5b45d6' }), L('Signal', ema(t, p.g), { c: '#ff9800' })], refs: [0] }; });
def('fisher', 'Fisher Transform', 'Momentum', false, LEN(9), (A, p) => { const m = hl2(A), hh = highest(m, p.len), ll = lowest(m, p.len), f = nul(A.c.length), t = nul(A.c.length); let v = 0, pf = 0; for (let i = 0; i < m.length; i++) { if (!num(hh[i])) continue; const x = hh[i] === ll[i] ? 0 : (m[i] - ll[i]) / (hh[i] - ll[i]) - 0.5; v = Math.max(-0.999, Math.min(0.999, 0.66 * x + 0.67 * v)); const fi = 0.5 * Math.log((1 + v) / (1 - v)) + 0.5 * pf; t[i] = i ? f[i - 1] : null; f[i] = fi; pf = fi; } return { lines: [L('Fisher', f, { c: '#5b45d6' }), L('Trigger', t, { c: '#ff9800' })], refs: [0] }; });
def('bop', 'Balance of Power', 'Momentum', false, LEN(14), (A, p) => ({ lines: [L('BoP', sma(A.c.map((c, i) => (A.h[i] === A.l[i] ? 0 : (c - A.o[i]) / (A.h[i] - A.l[i]))), p.len), { c: '#5b45d6' })], refs: [0] }));
def('elder', 'Elder Ray (Bull / Bear Power)', 'Momentum', false, LEN(13), (A, p) => { const e = ema(A.c, p.len), bu = A.h.map((h, i) => (num(e[i]) ? h - e[i] : null)), be = A.l.map((l, i) => (num(e[i]) ? l - e[i] : null)); return { lines: [{ n: 'Bull', v: bu, t: 'hist', cols: bu.map((x) => (x == null ? null : UP)) }, { n: 'Bear', v: be, t: 'hist', cols: be.map((x) => (x == null ? null : DN)) }], refs: [0] }; });
def('dpo', 'Detrended Price Oscillator', 'Momentum', false, LEN(21), (A, p) => { const m = sma(A.c, p.len), k = Math.floor(p.len / 2) + 1; return { lines: [L('DPO', A.c.map((_, i) => (num(m[i]) && i - k >= 0 ? A.c[i - k] - m[i] : null)), { c: '#5b45d6' })], refs: [0] }; });
def('vortex', 'Vortex Indicator', 'Momentum', false, LEN(14), (A, p) => { const vp = A.c.map((_, i) => (i ? Math.abs(A.h[i] - A.l[i - 1]) : null)), vm = A.c.map((_, i) => (i ? Math.abs(A.l[i] - A.h[i - 1]) : null)), tr = sumN(trueRange(A).map((x, i) => (i ? x : null)), p.len), a = sumN(vp, p.len), b = sumN(vm, p.len); return { lines: [L('VI+', zip(a, tr, (x, y) => (y ? x / y : 0)), { c: UP }), L('VI-', zip(b, tr, (x, y) => (y ? x / y : 0)), { c: DN })], refs: [1] }; });
def('aroon', 'Aroon', 'Momentum', false, LEN(14), (A, p) => { const n = A.c.length, up = nul(n), dn = nul(n); for (let i = p.len; i < n; i++) { let hi = i, lo = i; for (let j = i - p.len; j <= i; j++) { if (A.h[j] >= A.h[hi]) hi = j; if (A.l[j] <= A.l[lo]) lo = j; } up[i] = (100 * (p.len - (i - hi))) / p.len; dn[i] = (100 * (p.len - (i - lo))) / p.len; } return { lines: [L('Up', up, { c: UP }), L('Down', dn, { c: DN })], fixed: [0, 100], refs: [30, 70] }; });
def('adx', 'Average Directional Index (ADX / DMI)', 'Trend', false, LEN(14), (A, p) => { const r = adxCalc(A, p.len); return { lines: [L('ADX', r.adx, { c: '#a65308', w: 2 }), L('+DI', r.pdi, { c: UP }), L('-DI', r.mdi, { c: DN })], refs: [20, 25] }; });
def('mass', 'Mass Index', 'Trend', false, [P('e', 'EMA length', 9), P('s', 'Sum length', 25)], (A, p) => { const r = A.h.map((h, i) => h - A.l[i]), e1 = ema(r, p.e), e2 = ema(e1, p.e); return { lines: [L('Mass', sumN(zip(e1, e2, (a, b) => (b ? a / b : 1)), p.s), { c: '#5b45d6' })], refs: [27, 26.5] }; });
def('chop', 'Choppiness Index', 'Trend', false, LEN(14), (A, p) => { const s = sumN(trueRange(A), p.len), hh = highest(A.h, p.len), ll = lowest(A.l, p.len); return { lines: [L('CHOP', A.c.map((_, i) => (num(s[i]) && num(hh[i]) && hh[i] !== ll[i] ? (100 * Math.log10(s[i] / (hh[i] - ll[i]))) / Math.log10(p.len) : null)), { c: '#5b45d6' })], refs: [38.2, 61.8], fixed: [0, 100] }; });

// Volatility (own pane)
def('atr', 'Average True Range (ATR)', 'Volatility', false, LEN(14), (A, p) => ({ lines: [L('ATR', atr(A, p.len), { c: '#c9304e' })] }));
def('pctb', 'Bollinger %B', 'Volatility', false, [P('len', 'Length', 20), P('mult', 'StdDev', 2, { step: 0.5 })], (A, p) => { const b = bbCalc(A.c, p.len, p.mult); return { lines: [L('%B', A.c.map((c, i) => (num(b.up[i]) && b.up[i] !== b.lo[i] ? (c - b.lo[i]) / (b.up[i] - b.lo[i]) : null)), { c: '#5b45d6' })], refs: [0, 0.5, 1] }; });
def('bbw', 'Bollinger Bandwidth', 'Volatility', false, [P('len', 'Length', 20), P('mult', 'StdDev', 2, { step: 0.5 })], (A, p) => { const b = bbCalc(A.c, p.len, p.mult); return { lines: [L('BBW', A.c.map((_, i) => (num(b.up[i]) && b.mid[i] ? (100 * (b.up[i] - b.lo[i])) / b.mid[i] : null)), { c: '#5b45d6' })] }; });
def('stdev', 'Standard Deviation', 'Volatility', false, LEN(20), (A, p) => ({ lines: [L('StdDev', stdev(A.c, p.len), { c: '#5b45d6' })] }));
def('hv', 'Historical Volatility', 'Volatility', false, [P('len', 'Length', 10), P('ann', 'Bars per year', 252)], (A, p) => { const r = A.c.map((c, i) => (i ? Math.log(c / A.c[i - 1]) : null)); return { lines: [L('HV', stdev(r, p.len).map((x) => (num(x) ? x * Math.sqrt(p.ann) * 100 : null)), { c: '#5b45d6' })] }; });

// Volume (own pane)
def('vol', 'Volume + MA', 'Volume', false, [P('len', 'MA length', 20)], (A, p) => ({ lines: [{ n: 'Volume', v: A.v.slice(), t: 'hist', cols: A.c.map((c, i) => (c >= A.o[i] ? 'rgba(8,127,91,.6)' : 'rgba(201,48,78,.6)')) }, L('MA', sma(A.v, p.len), { c: '#a65308' })] }));
def('obv', 'On Balance Volume (OBV)', 'Volume', false, [], (A) => ({ lines: [L('OBV', cum(A.c.map((c, i) => (i ? (c > A.c[i - 1] ? A.v[i] : c < A.c[i - 1] ? -A.v[i] : 0) : 0))), { c: '#5b45d6' })] }));
def('ad', 'Accumulation / Distribution', 'Volume', false, [], (A) => ({ lines: [L('A/D', cum(A.c.map((c, i) => (A.h[i] === A.l[i] ? 0 : (((c - A.l[i]) - (A.h[i] - c)) / (A.h[i] - A.l[i])) * A.v[i]))), { c: '#5b45d6' })] }));
def('cmf', 'Chaikin Money Flow (CMF)', 'Volume', false, LEN(20), (A, p) => { const mf = A.c.map((c, i) => (A.h[i] === A.l[i] ? 0 : (((c - A.l[i]) - (A.h[i] - c)) / (A.h[i] - A.l[i])) * A.v[i])); return { lines: [L('CMF', zip(sumN(mf, p.len), sumN(A.v, p.len), (a, b) => (b ? a / b : 0)), { c: '#5b45d6' })], refs: [0] }; });
def('chaikin', 'Chaikin Oscillator', 'Volume', false, [P('f', 'Fast', 3), P('s', 'Slow', 10)], (A, p) => { const ad = cum(A.c.map((c, i) => (A.h[i] === A.l[i] ? 0 : (((c - A.l[i]) - (A.h[i] - c)) / (A.h[i] - A.l[i])) * A.v[i]))); return { lines: [L('Chaikin', zip(ema(ad, p.f), ema(ad, p.s), (a, b) => a - b), { c: '#5b45d6' })], refs: [0] }; });
def('mfi', 'Money Flow Index (MFI)', 'Volume', false, LEN(14), (A, p) => { const t = tp(A), pos = t.map((x, i) => (i && x > t[i - 1] ? x * A.v[i] : 0)), neg = t.map((x, i) => (i && x < t[i - 1] ? x * A.v[i] : 0)), sp = sumN(pos, p.len), sn = sumN(neg, p.len); return { lines: [L('MFI', zip(sp, sn, (a, b) => (b === 0 ? 100 : 100 - 100 / (1 + a / b))), { c: '#5b45d6' })], refs: [20, 80], fixed: [0, 100] }; });
def('fi', 'Force Index', 'Volume', false, LEN(13), (A, p) => ({ lines: [L('FI', ema(A.c.map((c, i) => (i ? (c - A.c[i - 1]) * A.v[i] : null)), p.len), { c: '#5b45d6' })], refs: [0] }));
def('eom', 'Ease of Movement', 'Volume', false, LEN(14), (A, p) => { const m = hl2(A); return { lines: [L('EOM', sma(A.c.map((_, i) => (i && A.v[i] ? (10000 * (m[i] - m[i - 1]) * (A.h[i] - A.l[i])) / A.v[i] : null)), p.len), { c: '#5b45d6' })], refs: [0] }; });
def('pvt', 'Price Volume Trend', 'Volume', false, [], (A) => ({ lines: [L('PVT', cum(A.c.map((c, i) => (i && A.c[i - 1] ? ((c - A.c[i - 1]) / A.c[i - 1]) * A.v[i] : 0))), { c: '#5b45d6' })] }));
def('vosc', 'Volume Oscillator', 'Volume', false, [P('f', 'Fast', 5), P('s', 'Slow', 10)], (A, p) => { const f = ema(A.v, p.f), s = ema(A.v, p.s), v = zip(f, s, (a, b) => (b ? (100 * (a - b)) / b : 0)); return { lines: [{ n: 'VO', v, t: 'hist', cols: signCols(v) }], refs: [0] }; });

const label = (inst) => { const d = C[inst.id]; if (!d) return inst.id; const ps = d.params.map((q) => (inst.p[q.k] != null ? inst.p[q.k] : q.d)).join(', '); const ab = /\(([A-Za-z0-9%]+)(?: \/ [A-Za-z0-9%]+)?\)$/.exec(d.name); return (ab ? ab[1] : d.name.replace(/ \+ .*$/, '')) + (ps ? ` (${ps})` : ''); };
function defaults(id) { const p = {}; for (const q of C[id].params) p[q.k] = q.d; return p; }
// bars: [{t,o,h,l,c,v}] -> result with every line array length >= bars.length. Parameters outside sane ranges fall back to defaults.
function compute(id, bars, params, ctx = {}) {
  const d = C[id]; if (!d) throw new Error('Unknown indicator ' + id);
  const p = { ...defaults(id) }; for (const q of d.params) { const x = Number(params && params[q.k]); if (Number.isFinite(x) && x > 0) p[q.k] = q.step ? x : Math.round(x); }
  const A = { t: bars.map((b) => b.t), o: bars.map((b) => b.o), h: bars.map((b) => b.h), l: bars.map((b) => b.l), c: bars.map((b) => b.c), v: bars.map((b) => b.v || 0) };
  const r = d.calc(A, p, { tf: ctx.tf || '1d' }); r.lines = r.lines.map((ln) => ({ ...ln, v: ln.v.map((x) => (num(x) ? x : null)) })); return r;
}
return { PAL, C, ORDER, def: undefined, compute, defaults, label, catalog: () => ORDER.map((id) => ({ id, name: C[id].name, group: C[id].group, overlay: C[id].overlay, params: C[id].params })),
  lib: { sma, ema, wma, rma, hma, rsi, stdev, highest, lowest, atr, macdCalc, bbCalc, supertrend, adxCalc, psar, linreg, roc, zip } };
});
