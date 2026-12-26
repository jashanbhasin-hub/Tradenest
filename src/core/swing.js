'use strict';
// Swing-trade checklist (3-90 day holds, long and short). A trade idea needs: a trend, a fresh trigger (breakout, pullback or MACD turn),
// momentum agreeing, the weekly chart not against it, a strong (or for shorts weak) sector, and where entered, supportive fundamentals.
// It also back-tests the same rule on the stock's own history. Ranked checklist ideas, not predictions or advice.
const I = require('./indicators'), R = require('./resample'), SC = require('./scanners');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const SCAN_IDS = ['high52', 'supertrend', 'macd', 'volume', 'squeeze', 'adx', 'cross', 'gap'];
const MIN_TURNOVER = 5e7; // Rs 5 crore average daily traded value
const MIN_SCORE = 60, HOLD_BARS = 30, GAP = 5;

function features(cs) {
  const n = cs.length, c = cs.map((b) => b.c), h = cs.map((b) => b.h), l = cs.map((b) => b.l), v = cs.map((b) => b.v || 0);
  const m = I.macd(c), F = { n, c, h, l, v, o: cs.map((b) => b.o), ema20: I.ema(c, 20), ema50: I.ema(c, 50), ema200: I.ema(c, 200), rsi: I.rsi(c, 14), mh: m.hist, atr: I.atr(cs, 14), adx: I.adx(cs, 14), hh20: new Array(n).fill(null), ll20: new Array(n).fill(null), va: new Array(n).fill(null), cmf: new Array(n).fill(null) };
  for (let i = 20; i < n; i++) { let hi = -Infinity, lo = Infinity, s = 0; for (let k = i - 20; k < i; k++) { if (h[k] > hi) hi = h[k]; if (l[k] < lo) lo = l[k]; s += v[k]; } F.hh20[i] = hi; F.ll20[i] = lo; F.va[i] = s / 20; }
  for (let i = 19; i < n; i++) { let mf = 0, vv = 0; for (let k = i - 19; k <= i; k++) { const r = h[k] - l[k]; mf += r ? (((c[k] - l[k]) - (h[k] - c[k])) / r) * v[k] : 0; vv += v[k]; } F.cmf[i] = vv ? mf / vv : 0; }
  return F;
}
// Triggers present on candle i for direction dir (1 long, -1 short), or null. A trend is required for all of them.
function signalAt(F, i, dir) {
  const { c, h, l, v, ema20, ema50, rsi, mh, hh20, ll20, va } = F;
  if (i < 60 || [ema50[i], ema50[i - 10], ema20[i], rsi[i], rsi[i - 1], mh[i], mh[i - 1], hh20[i], va[i]].some((x) => x == null)) return null;
  const up = dir > 0, out = [], vx = v[i] / (va[i] || 1);
  if (up ? !(c[i] > ema50[i] && ema20[i] > ema50[i] && ema50[i] > ema50[i - 10]) : !(c[i] < ema50[i] && ema20[i] < ema50[i] && ema50[i] < ema50[i - 10])) return null;
  if (up ? c[i] > hh20[i] && vx >= 1.2 && rsi[i] >= 52 && rsi[i] <= 78 : c[i] < ll20[i] && vx >= 1.2 && rsi[i] <= 48 && rsi[i] >= 22) out.push('breakout');
  const touch = up ? Math.min(l[i], l[i - 1], l[i - 2]) <= ema20[i] * 1.005 : Math.max(h[i], h[i - 1], h[i - 2]) >= ema20[i] * 0.995;
  if (touch && (up ? c[i] > ema20[i] && c[i] <= ema20[i] * 1.03 && c[i] > c[i - 1] && rsi[i] > rsi[i - 1] && rsi[i] >= 42 && rsi[i] <= 65 : c[i] < ema20[i] && c[i] >= ema20[i] * 0.97 && c[i] < c[i - 1] && rsi[i] < rsi[i - 1] && rsi[i] <= 58 && rsi[i] >= 35)) out.push('pullback');
  if (up ? mh[i - 1] <= 0 && mh[i] > 0 : mh[i - 1] >= 0 && mh[i] < 0) out.push('macd');
  return out.length ? out : null;
}
// Entry at the close; stop beyond the recent swing (but 1 to 2.5 ATR away); first target 2R, second 3R.
function plan(F, i, dir) {
  const a = F.atr[i]; if (!(a > 0)) return null; const e = F.c[i]; let sw = dir > 0 ? Infinity : -Infinity;
  for (let k = i - 9; k <= i; k++) sw = dir > 0 ? Math.min(sw, F.l[k]) : Math.max(sw, F.h[k]);
  let risk = dir > 0 ? e - (sw - 0.25 * a) : sw + 0.25 * a - e; risk = clamp(risk, 1 * a, 2.5 * a);
  const stop = e - dir * risk, t1 = e + dir * 2 * risk, t2 = e + dir * 3 * risk, est = clamp(Math.round((2 * risk) / a / 0.35), 3, 90);
  return { entry: e, stop, t1, t2, risk, atr: a, estDays: est };
}
function simulate(F, i, dir, p) {
  const end = Math.min(F.n - 1, i + HOLD_BARS);
  for (let j = i + 1; j <= end; j++) { const hitStop = dir > 0 ? F.l[j] <= p.stop : F.h[j] >= p.stop, hitT = dir > 0 ? F.h[j] >= p.t1 : F.l[j] <= p.t1; if (hitStop) return { r: -1, o: 'loss' }; if (hitT) return { r: 2, o: 'win' }; }
  if (i + HOLD_BARS > F.n - 1) return null; // still running: not counted
  return { r: clamp(((F.c[end] - p.entry) * dir) / p.risk, -1, 2), o: 'time' };
}
function backtest(F, dir) {
  let n = 0, w = 0, lo = 0, t = 0, sum = 0, nextOk = Math.max(210, F.n - 1100);
  for (let i = nextOk; i < F.n - 1; i++) {
    if (i < nextOk || !signalAt(F, i, dir)) continue; const p = plan(F, i, dir); if (!p) continue; const r = simulate(F, i, dir, p); if (!r) continue;
    n++; sum += r.r; if (r.o === 'win') w++; else if (r.o === 'loss') lo++; else t++; nextOk = i + GAP;
  }
  return { n, wins: w, losses: lo, timeouts: t, hit: n ? w / n : null, avgR: n ? sum / n : null };
}
function weeklyDir(cs, now) {
  const all = R.resample(cs, 'W'), ci = R.lastClosed(all, 'W', now), wc = all.slice(0, ci + 1).map((b) => b.c); if (wc.length < 30) return 0;
  const e = I.ema(wc, 20), k = wc.length - 1; if (e[k] == null || e[k - 4] == null) return 0;
  return wc[k] > e[k] && e[k] > e[k - 4] ? 1 : wc[k] < e[k] && e[k] < e[k - 4] ? -1 : 0;
}
// Per-stock analysis without sector or fundamentals (those need the whole market and are added by finalize).
function analyse(cs, now) {
  const n = cs.length; if (n < 70) return null; const F = features(cs), i = n - 1, c = F.c;
  const ctx = { r1: n > 22 ? c[i] / c[i - 21] - 1 : null, r3: n > 64 ? c[i] / c[i - 63] - 1 : null, above50: F.ema50[i] != null ? c[i] > F.ema50[i] : null };
  const out = { ctx, close: c[i], long: null, short: null };
  if (n < 230 || !(F.va[i] * c[i] >= MIN_TURNOVER) || !(F.atr[i] > 0)) return out;
  const wd = weeklyDir(cs, now), scans = []; for (const id of SCAN_IDS) { try { const r = SC.run(id, cs, now); if (r) scans.push({ id, dir: r.dir, tags: r.tags }); } catch (e) { /* skip */ } }
  for (const dir of [1, -1]) {
    if (wd === -dir) continue; let j = -1, types = null;
    for (let k = i; k >= i - 2 && !types; k--) { types = signalAt(F, k, dir); if (types) j = k; }
    if (!types || (j < i && Math.abs(c[i] - c[j]) > F.atr[i])) continue;
    const p = plan(F, i, dir); if (!p) continue; const up = dir > 0, hit = scans.filter((s) => s.dir === dir), x = F.adx[i] || 0, vx = F.v[i] / (F.va[i] || 1);
    const stack = (up ? c[i] > F.ema20[i] : c[i] < F.ema20[i]) + (up ? F.ema20[i] > F.ema50[i] : F.ema20[i] < F.ema50[i]) + (F.ema200[i] != null && (up ? F.ema50[i] > F.ema200[i] : F.ema50[i] < F.ema200[i]));
    const trend = stack * 5 + (x >= 30 ? 10 : x >= 20 ? 5 : 0);
    const base = types.includes('breakout') ? 18 : types.includes('pullback') ? 16 : 12, trigger = Math.min(25, base + Math.min(6, (types.length - 1) * 3) + Math.min(9, hit.length * 3));
    const rsiOk = up ? F.rsi[i] >= 50 && F.rsi[i] <= 75 && F.rsi[i] > F.rsi[i - 3] : F.rsi[i] <= 50 && F.rsi[i] >= 25 && F.rsi[i] < F.rsi[i - 3];
    const macdOk = up ? F.mh[i] > F.mh[i - 1] : F.mh[i] < F.mh[i - 1], cmfOk = up ? F.cmf[i] > 0.05 : F.cmf[i] < -0.05, mom = (rsiOk ? 5 : 0) + (macdOk ? 5 : 0) + (cmfOk ? 5 : 0);
    const mtf = wd === dir ? 10 : 4, bt = backtest(F, dir);
    const label = { breakout: (up ? '20-day high breakout' : '20-day low breakdown') + ` on ${vx.toFixed(1)}x volume`, pullback: up ? 'Pullback to the 20 EMA that held' : 'Rally to the 20 EMA that failed', macd: up ? 'MACD turned up' : 'MACD turned down' };
    const reasons = [types.map((t) => label[t]).join('; ') + (j < i ? ` (${i - j} candle${i - j > 1 ? 's' : ''} ago)` : ''), `${up ? 'Above' : 'Below'} the 20 and 50 EMA${F.ema200[i] != null && stack === 3 ? ' and 200 EMA' : ''}; ADX ${x.toFixed(0)}`, `RSI ${F.rsi[i].toFixed(0)}${rsiOk ? (up ? ' rising' : ' falling') : ''}${macdOk ? ', MACD histogram ' + (up ? 'rising' : 'falling') : ''}${cmfOk ? ', money flow ' + (up ? 'positive' : 'negative') : ''}`, wd === dir ? `Weekly chart trending ${up ? 'up' : 'down'}` : 'Weekly chart neutral'];
    if (hit.length) reasons.push('Scanners agreeing: ' + [...new Set(hit.flatMap((s) => s.tags))].slice(0, 4).join(', '));
    out[up ? 'long' : 'short'] = { dir, types, tags: hit.flatMap((s) => s.tags), pts: { trend, trigger, mom, mtf }, max: { trend: 25, trigger: 25, mom: 15, mtf: 10 }, plan: p, bt, reasons, rsi: F.rsi[i], adx: x };
  }
  return out;
}
// Fundamental support 0..1 for a direction, or null when nothing is known. Shorts want the inverse: falling profit, rising debt, weak guidance.
function fundScore(f, dir) {
  if (!f) return null; const up = dir > 0; const parts = [];
  if (Number.isFinite(f.pat)) parts.push([0.4, up ? (f.pat >= 25 ? 1 : f.pat >= 10 ? 0.7 : f.pat >= 0 ? 0.35 : 0) : f.pat < 0 ? (f.pat <= -10 ? 1 : 0.8) : f.pat < 10 ? 0.45 : f.pat < 25 ? 0.15 : 0]);
  if (f.debt) parts.push([0.3, up ? { none: 1, reducing: 1, stable: 0.65, rising: 0.15 }[f.debt] : { rising: 1, stable: 0.4, reducing: 0, none: 0 }[f.debt]]);
  if (f.guide) parts.push([0.3, up ? { strong: 1, neutral: 0.5, weak: 0 }[f.guide] : { weak: 1, neutral: 0.5, strong: 0 }[f.guide]]);
  const ok = parts.filter((p) => p[1] != null); if (!ok.length) return null;
  const w = ok.reduce((s, p) => s + p[0], 0); return ok.reduce((s, p) => s + p[0] * p[1], 0) / w;
}
// Sector strength from the members' returns: pct 1 = strongest sector, 0 = weakest.
function sectorTable(members) { // members: Map sector -> [ctx]
  const rows = [];
  for (const [name, list] of members) { const v = list.filter((x) => x.r1 != null && x.r3 != null); if (v.length < 3) continue; const sc = v.map((x) => 0.4 * x.r1 + 0.6 * x.r3).sort((a, b) => a - b), med = sc[sc.length >> 1]; rows.push({ name, n: v.length, score: med, ret: med * 100, breadth: v.filter((x) => x.above50).length / v.length }); }
  rows.sort((a, b) => b.score - a.score); rows.forEach((r, k) => { r.rank = k + 1; r.of = rows.length; r.pct = rows.length > 1 ? 1 - k / (rows.length - 1) : 0.5; });
  return rows;
}
// Combine a stock's technical analysis with its sector and fundamentals into a ranked, explained idea (or null when rejected).
function finalize(base, sec, f, dir) {
  if (!base) return null; const up = dir > 0, pts = { ...base.pts }, max = { ...base.max }, reasons = base.reasons.slice(), warnings = [];
  if (sec) {
    const p = up ? sec.pct : 1 - sec.pct; if (p < 0.25) return null; pts.sector = p >= 0.67 ? 15 : p >= 0.5 ? 9 : p >= 0.33 ? 4 : 0; max.sector = 15;
    reasons.push(`Sector ${sec.name}: #${sec.rank} of ${sec.of} for momentum (${sec.ret >= 0 ? '+' : ''}${sec.ret.toFixed(1)}% blend of 1 and 3 months), ${(sec.breadth * 100).toFixed(0)}% of its stocks above their 50-day average`);
  }
  const fs = fundScore(f, dir); if (fs != null) { pts.fund = Math.round(20 * fs); max.fund = 20; reasons.push(`Fundamentals: ${[Number.isFinite(f.pat) ? `PAT ${f.pat >= 0 ? '+' : ''}${f.pat}%` : null, f.debt ? `debt ${f.debt}` : null, f.guide ? `guidance ${f.guide}` : null].filter(Boolean).join(', ')}${f.note ? ' (' + f.note + ')' : ''}`); if (fs < 0.35) warnings.push(up ? 'Fundamentals are weak for a long: size down or skip' : 'Fundamentals are strong for a short: higher risk of a squeeze'); }
  const got = Object.values(pts).reduce((s, x) => s + x, 0), tot = Object.values(max).reduce((s, x) => s + x, 0); let score = Math.round((100 * got) / tot);
  const bt = base.bt; if (bt.n >= 8) score = Math.round(clamp(score + clamp(bt.avgR * 8, -6, 6), 0, 100));
  if (bt.n) reasons.push(`This stock's own history: ${bt.n} similar ${up ? 'long' : 'short'} setups, ${(bt.hit * 100).toFixed(0)}% reached the 2R target before the stop, average ${bt.avgR >= 0 ? '+' : ''}${bt.avgR.toFixed(2)}R${bt.n < 8 ? ' (too few to rely on)' : ''}`); else reasons.push('Too little history of this setup on this stock to back-test');
  if (!up) warnings.push('Positional shorts need the stock\'s futures: check it is in F&O and not in the ban list');
  warnings.push('Check for results or events inside the holding period');
  return { dir, score, confidence: sec && fs != null ? 'Full checklist' : sec ? 'Technical + sector' : 'Technical only', plan: base.plan, bt, reasons, warnings, types: base.types, pts, max };
}
module.exports = { features, signalAt, plan, simulate, backtest, analyse, finalize, fundScore, sectorTable, MIN_SCORE, TOP: 7 };
