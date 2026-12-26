'use strict';
// Multi-timeframe reading: does the Monthly, Weekly and Daily chart agree, is there a pattern forming/breaking in that direction,
// and do momentum ("leading") indicators point the same way? A checklist of what the charts show, not a prediction.
const I = require('./indicators'), S = require('./signals'), R = require('./resample');
const WT = { M: 0.25, W: 0.35, D: 0.40 };    // higher timeframes carry the trend, daily carries the timing
const PAT = { M: 12, W: 8, D: 5 };           // pattern weight per timeframe
const RECENT = { D: 3, W: 2, M: 2 };        // how many of the latest candles may hold the pattern
const NAME = { D: 'Daily', W: 'Weekly', M: 'Monthly' };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const dirOf = (s) => (s >= 15 ? 1 : s <= -15 ? -1 : 0);

// Momentum indicators that tend to turn before price does.
function leadingSignals(cs) {
  const c = cs.map((b) => b.c), v = cs.map((b) => b.v), i = cs.length - 1, out = [];
  const r = I.rsi(c, 14), m = I.macd(c), st = I.supertrend(cs, 10, 3), h = m.hist;
  if (r[i] != null && r[i - 3] != null) {
    const d = r[i] - r[i - 3];
    if (d >= 4 && r[i] > 40 && r[i] < 70) out.push({ dir: 1, chip: 'RSI\u2191', text: `RSI rising (${r[i - 3].toFixed(0)} to ${r[i].toFixed(0)})` });
    else if (d <= -4 && r[i] < 60 && r[i] > 30) out.push({ dir: -1, chip: 'RSI\u2193', text: `RSI falling (${r[i - 3].toFixed(0)} to ${r[i].toFixed(0)})` });
  }
  if (h[i] != null && h[i - 1] != null && h[i - 2] != null) {
    if (h[i] > h[i - 1] && h[i - 1] > h[i - 2]) out.push({ dir: 1, chip: 'MACD\u2191', text: h[i] < 0 ? 'MACD histogram turning up from below zero' : 'MACD histogram rising' });
    else if (h[i] < h[i - 1] && h[i - 1] < h[i - 2]) out.push({ dir: -1, chip: 'MACD\u2193', text: h[i] > 0 ? 'MACD histogram fading from above zero' : 'MACD histogram falling' });
  }
  if (st.dir[i] != null && st.dir[i - 2] != null && st.dir[i] !== st.dir[i - 2]) out.push({ dir: st.dir[i], chip: st.dir[i] > 0 ? 'ST\u2191' : 'ST\u2193', text: `Supertrend just flipped ${st.dir[i] > 0 ? 'bullish' : 'bearish'}` });
  if (i >= 21) {
    let s = 0; for (let k = i - 20; k < i; k++) s += v[k]; const avg = s / 20;
    if (avg > 0 && v[i] >= 1.5 * avg) out.push({ dir: c[i] >= c[i - 1] ? 1 : -1, chip: 'Vol\u2191', text: `Volume ${(v[i] / avg).toFixed(1)}x the 20-candle average on a ${c[i] >= c[i - 1] ? 'rising' : 'falling'} candle` });
  }
  return out;
}
function tfRead(cs) {
  if (cs.length < 30) return null;
  const b = S.bias(cs); if (b.label === 'Not enough data') return null;
  return { score: b.score, label: b.label, patterns: b.patterns.filter((p) => p.dir), lead: leadingSignals(cs), rsi: b.rsi };
}
// `daily`: finished daily candles, oldest first. `now`: unix seconds (only finished weekly / monthly candles are used).
function confluence(daily, now) {
  if (daily.length < 60) return null;
  const read = { D: tfRead(daily.slice(-700)) };
  for (const tf of ['W', 'M']) { const all = R.resample(daily, tf); read[tf] = tfRead(all.slice(0, R.lastClosed(all, tf, now) + 1)); }
  if (!read.D || !read.W) return null; // a young listing may lack monthly history; daily and weekly are required
  const keys = ['D', 'W', 'M'].filter((k) => read[k]), wsum = keys.reduce((s, k) => s + WT[k], 0);
  const base = keys.reduce((s, k) => s + WT[k] * read[k].score, 0) / wsum;
  let pat = 0, lead = 0; const patterns = [], leads = [];
  for (const k of keys) {
    for (const p of read[k].patterns) if (p.barsAgo < RECENT[k]) { pat += p.dir * PAT[k]; patterns.push({ tf: k, dir: p.dir, label: p.label, barsAgo: p.barsAgo }); }
    for (const l of read[k].lead) { lead += l.dir * WT[k]; leads.push({ tf: k, ...l }); }
  }
  const composite = Math.round(clamp(base * 0.85 + clamp(pat, -20, 20) + clamp(lead * 12, -15, 15), -100, 100));
  const dir = composite >= 20 ? 1 : composite <= -20 ? -1 : 0;
  const dirs = {}, scores = {}; for (const k of ['D', 'W', 'M']) { dirs[k] = read[k] ? dirOf(read[k].score) : 0; scores[k] = read[k] ? read[k].score : null; }
  const out = { dir, composite, dirs, scores, tier: null, agree: 0, patterns: [], lead: [], close: daily[daily.length - 1].c };
  if (!dir) return out;
  out.agree = keys.filter((k) => dirs[k] === dir).length;
  out.patterns = patterns.filter((p) => p.dir === dir).sort((a, b) => WT[b.tf] - WT[a.tf]);
  out.lead = leads.filter((l) => l.dir === dir).sort((a, b) => WT[b.tf] - WT[a.tf]);
  const conflict = keys.some((k) => dirs[k] === -dir && Math.abs(read[k].score) >= 40);
  if (!conflict && dirs.W === dir && (dirs.D === dir || dirs.M === dir)) {
    if (out.agree === 3 && out.patterns.length && out.lead.length) out.tier = 'A';
    else if (out.patterns.length || out.lead.length) out.tier = 'B';
  }
  return out;
}
module.exports = { confluence, leadingSignals, NAME };
