'use strict';
const I = require('./indicators');
const P = require('./patterns');
// Chart-based bias for the latest finished candle. A checklist of what the chart currently shows,
// not a prediction. Returns score -100..+100 with the reasons behind it.
function bias(cs) {
  const n = cs.length;
  if (n < 30) return { score: 0, cat: 0, label: 'Not enough data', reasons: [], patterns: [], levels: {} };
  const c = cs.map((b) => b.c), i = n - 1, last = c[i];
  const e20 = I.ema(c, 20), e50 = I.ema(c, 50), e200 = I.ema(c, 200), r = I.rsi(c, 14), m = I.macd(c);
  const st = I.supertrend(cs, 10, 3), ad = I.adx(cs, 14);
  let score = 0, max = 0; const reasons = [];
  const add = (w, dir, text) => { max += w; score += dir * w; reasons.push({ dir, text }); };
  add(10, last > e20[i] ? 1 : -1, last > e20[i] ? 'Price above 20 EMA' : 'Price below 20 EMA');
  if (e50[i] != null) add(10, e20[i] > e50[i] ? 1 : -1, e20[i] > e50[i] ? '20 EMA above 50 EMA' : '20 EMA below 50 EMA');
  if (e200[i] != null) add(10, last > e200[i] ? 1 : -1, last > e200[i] ? 'Price above 200 EMA (long-term uptrend)' : 'Price below 200 EMA (long-term downtrend)');
  if (r[i] != null) {
    const d = r[i] > 55 ? 1 : r[i] < 45 ? -1 : 0; max += 10; score += d * 10;
    reasons.push({ dir: d, text: `RSI ${r[i].toFixed(0)}${r[i] > 70 ? ' (overbought, pullback risk)' : r[i] < 30 ? ' (oversold, bounce possible)' : ''}` });
  }
  if (m.hist[i] != null) {
    const rising = m.hist[i - 1] != null && m.hist[i] > m.hist[i - 1];
    max += 15; score += (m.hist[i] > 0 ? 10 : -10) + (rising ? 5 : -5);
    reasons.push({ dir: m.hist[i] > 0 ? 1 : -1, text: `MACD histogram ${m.hist[i] > 0 ? 'positive' : 'negative'} and ${rising ? 'rising' : 'falling'}` });
  }
  if (st.dir[i] != null) add(15, st.dir[i], st.dir[i] > 0 ? 'Supertrend is bullish' : 'Supertrend is bearish');
  let pat = 0; const recent = [];
  for (let k = Math.max(0, i - 2); k <= i; k++) for (const p of P.allPatternsAt(cs, k)) { recent.push({ ...p, barsAgo: i - k, t: cs[k].t }); pat += p.dir * 10; }
  pat = Math.max(-15, Math.min(15, pat)); max += 15; score += pat;
  if (pat) reasons.push({ dir: Math.sign(pat), text: 'Recent pattern: ' + recent.filter((p) => p.dir).map((p) => p.label).join(', ') });
  let s = Math.round((100 * score) / max);
  if (ad[i] != null) {
    if (ad[i] < 20) { s = Math.round(s * 0.6); reasons.push({ dir: 0, text: `Weak trend (ADX ${ad[i].toFixed(0)}), signals less reliable` }); }
    else if (ad[i] > 25) reasons.push({ dir: 0, text: `Strong trend (ADX ${ad[i].toFixed(0)})` });
  }
  const label = s >= 40 ? 'Bullish bias' : s >= 15 ? 'Mildly bullish' : s <= -40 ? 'Bearish bias' : s <= -15 ? 'Mildly bearish' : 'Neutral / no clear signal';
  const cat = s >= 40 ? 1 : s <= -40 ? -1 : 0;
  const lv = P.levels(cs, i).map((l) => l.price);
  const sup = Math.max(...lv.filter((p) => p < last), -Infinity), res = Math.min(...lv.filter((p) => p > last), Infinity);
  return {
    score: s, cat, label, reasons, patterns: recent, rsi: r[i], adx: ad[i], close: last,
    levels: { support: Number.isFinite(sup) ? sup : null, resistance: Number.isFinite(res) ? res : null },
  };
}
module.exports = { bias };
