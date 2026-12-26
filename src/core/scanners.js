'use strict';
// Popular chart scanners. Each run(cs, now) looks at finished daily candles (oldest first) and returns null or
// { dir: 1 | -1, score: 0..100, tags: [short text], note } for the latest candles. Chart readings, not predictions.
const I = require('./indicators'), CF = require('./confluence');
const last = (a, k = 0) => a[a.length - 1 - k];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pct = (a, b) => (b ? (a / b - 1) * 100 : 0);
const crossUp = (a, b, k) => a[k - 1] != null && b[k - 1] != null && a[k] != null && b[k] != null && a[k - 1] <= b[k - 1] && a[k] > b[k];
const crossDn = (a, b, k) => a[k - 1] != null && b[k - 1] != null && a[k] != null && b[k] != null && a[k - 1] >= b[k - 1] && a[k] < b[k];
const volAvg = (cs, i, n = 20) => { let s = 0; for (let k = i - n; k < i; k++) s += cs[k].v; return s / n; };
// the most recent candle k (within `within` candles of the end) for which test(k) is true, or -1
const recent = (len, within, test) => { for (let a = 0; a < within; a++) if (test(len - 1 - a)) return a; return -1; };

const SCANNERS = [
  { id: 'confluence', name: 'Monthly + Weekly + Daily confluence', desc: 'Patterns and momentum agreeing on three timeframes' },
  {
    id: 'cross', name: 'Golden / Death cross (50 & 200 SMA)', desc: 'The 50-day average crossed the 200-day in the last 5 days', min: 215,
    run(cs) {
      const c = cs.map((b) => b.c), a = I.sma(c, 50), b = I.sma(c, 200);
      const u = recent(cs.length, 5, (k) => crossUp(a, b, k)); if (u >= 0) return { dir: 1, score: 80 - u * 4, tags: ['Golden cross'], note: `50 SMA crossed above 200 SMA ${u ? u + ' days ago' : 'today'}` };
      const d = recent(cs.length, 5, (k) => crossDn(a, b, k)); if (d >= 0) return { dir: -1, score: 80 - d * 4, tags: ['Death cross'], note: `50 SMA crossed below 200 SMA ${d ? d + ' days ago' : 'today'}` };
      return null;
    },
  },
  {
    id: 'rsi', name: 'RSI reversal (30 / 70)', desc: 'RSI(14) crossed back above 30 or back below 70 in the last 3 days', min: 40,
    run(cs) {
      const r = I.rsi(cs.map((b) => b.c), 14);
      const u = recent(cs.length, 3, (k) => r[k - 1] != null && r[k - 1] < 30 && r[k] >= 30); if (u >= 0) return { dir: 1, score: 70 - u * 5 + clamp(30 - Math.min(...r.slice(-8).filter((x) => x != null)), 0, 10), tags: ['RSI bounce'], note: `RSI back above 30 (now ${last(r).toFixed(0)})` };
      const d = recent(cs.length, 3, (k) => r[k - 1] != null && r[k - 1] > 70 && r[k] <= 70); if (d >= 0) return { dir: -1, score: 70 - d * 5 + clamp(Math.max(...r.slice(-8).filter((x) => x != null)) - 70, 0, 10), tags: ['RSI rollover'], note: `RSI back below 70 (now ${last(r).toFixed(0)})` };
      return null;
    },
  },
  {
    id: 'high52', name: '52-week high / low breakout', desc: 'Closed at a new 52-week high or low in the last 3 days', min: 260,
    run(cs) {
      const n = cs.length;
      for (let a = 0; a < 3; a++) {
        const k = n - 1 - a; let hi = -Infinity, lo = Infinity; for (let j = k - 252; j < k; j++) { if (cs[j].h > hi) hi = cs[j].h; if (cs[j].l < lo) lo = cs[j].l; }
        const vr = cs[k].v / (volAvg(cs, k) || 1);
        if (cs[k].c > hi) return { dir: 1, score: clamp(60 + (vr - 1) * 15 - a * 5, 40, 100), tags: ['52w high'], note: `New 52-week high ${a ? a + ' days ago' : 'today'}, volume ${vr.toFixed(1)}x average` };
        if (cs[k].c < lo) return { dir: -1, score: clamp(60 + (vr - 1) * 15 - a * 5, 40, 100), tags: ['52w low'], note: `New 52-week low ${a ? a + ' days ago' : 'today'}, volume ${vr.toFixed(1)}x average` };
      }
      return null;
    },
  },
  {
    id: 'macd', name: 'MACD crossover', desc: 'MACD crossed its signal line in the last 2 days', min: 60,
    run(cs) {
      const m = I.macd(cs.map((b) => b.c)), u = recent(cs.length, 2, (k) => crossUp(m.macd, m.signal, k)), d = recent(cs.length, 2, (k) => crossDn(m.macd, m.signal, k));
      if (u >= 0) return { dir: 1, score: 60 + (last(m.macd) < 0 ? 12 : 0) - u * 5, tags: ['MACD cross up'], note: last(m.macd) < 0 ? 'Bullish cross below the zero line (early reversal)' : 'Bullish cross above the zero line (trend continuation)' };
      if (d >= 0) return { dir: -1, score: 60 + (last(m.macd) > 0 ? 12 : 0) - d * 5, tags: ['MACD cross down'], note: last(m.macd) > 0 ? 'Bearish cross above the zero line (early reversal)' : 'Bearish cross below the zero line (trend continuation)' };
      return null;
    },
  },
  {
    id: 'supertrend', name: 'Supertrend flip', desc: 'Supertrend(10,3) changed direction in the last 3 days', min: 40,
    run(cs) {
      const s = I.supertrend(cs, 10, 3), k = recent(cs.length, 3, (j) => s.dir[j] != null && s.dir[j - 1] != null && s.dir[j] !== s.dir[j - 1]); if (k < 0) return null;
      const d = last(s.dir, k); return { dir: d, score: 75 - k * 8, tags: ['Supertrend flip'], note: `Flipped ${d > 0 ? 'bullish' : 'bearish'} ${k ? k + ' days ago' : 'today'}` };
    },
  },
  {
    id: 'volume', name: 'Volume breakout', desc: 'Volume at least 2x the 20-day average on a move of 2% or more', min: 40,
    run(cs) {
      const i = cs.length - 1, vr = cs[i].v / (volAvg(cs, i) || 1), mv = pct(cs[i].c, cs[i - 1].c);
      if (vr >= 2 && Math.abs(mv) >= 2) return { dir: mv > 0 ? 1 : -1, score: clamp(50 + vr * 6 + Math.abs(mv) * 3, 0, 100), tags: [`Vol ${vr.toFixed(1)}x`, `${mv > 0 ? '+' : ''}${mv.toFixed(1)}%`], note: `Volume ${vr.toFixed(1)}x the 20-day average, price ${mv > 0 ? 'up' : 'down'} ${Math.abs(mv).toFixed(1)}%` };
      return null;
    },
  },
  {
    id: 'squeeze', name: 'Bollinger squeeze breakout', desc: 'Bands were at a 6-month narrowest, then price closed outside them', min: 140,
    run(cs) {
      const b = I.bollinger(cs.map((x) => x.c), 20, 2), w = b.mid.map((m, i) => (b.upper[i] != null && m ? (b.upper[i] - b.lower[i]) / m : null)), n = cs.length;
      const k = recent(n, 2, (j) => { if (w[j - 1] == null) return false; const win = w.slice(j - 125, j).filter((x) => x != null); if (win.length < 100) return false; const tight = Math.min(...w.slice(j - 6, j).filter((x) => x != null)) <= Math.min(...win) * 1.1; return tight && (cs[j].c > b.upper[j] || cs[j].c < b.lower[j]); });
      if (k < 0) return null; const j = n - 1 - k, up = cs[j].c > b.upper[j]; return { dir: up ? 1 : -1, score: 72 - k * 6, tags: ['Squeeze'], note: `Tight bands, then a close ${up ? 'above the upper' : 'below the lower'} band` };
    },
  },
  {
    id: 'adx', name: 'Strong trend (ADX > 25)', desc: 'ADX above 25 with price and the 20 and 50 EMAs stacked in one direction', min: 70,
    run(cs) {
      const c = cs.map((b) => b.c), a = I.adx(cs, 14), e20 = I.ema(c, 20), e50 = I.ema(c, 50), i = cs.length - 1; if (a[i] == null || e50[i] == null || a[i] < 25) return null;
      if (c[i] > e20[i] && e20[i] > e50[i]) return { dir: 1, score: clamp(a[i] + 20, 0, 100), tags: [`ADX ${a[i].toFixed(0)}`], note: 'Price above 20 EMA above 50 EMA, strong trend' };
      if (c[i] < e20[i] && e20[i] < e50[i]) return { dir: -1, score: clamp(a[i] + 20, 0, 100), tags: [`ADX ${a[i].toFixed(0)}`], note: 'Price below 20 EMA below 50 EMA, strong trend' };
      return null;
    },
  },
  {
    id: 'gap', name: 'Gap up / gap down', desc: 'Opened 2% or more away from the previous close and held the gap', min: 30,
    run(cs) {
      const i = cs.length - 1, g = pct(cs[i].o, cs[i - 1].c);
      if (g >= 2 && cs[i].c > cs[i - 1].c) return { dir: 1, score: clamp(50 + g * 8, 0, 100), tags: [`Gap +${g.toFixed(1)}%`], note: 'Gap up that held above the previous close' };
      if (g <= -2 && cs[i].c < cs[i - 1].c) return { dir: -1, score: clamp(50 + Math.abs(g) * 8, 0, 100), tags: [`Gap ${g.toFixed(1)}%`], note: 'Gap down that held below the previous close' };
      return null;
    },
  },
];
function run(id, cs, now) {
  const s = SCANNERS.find((x) => x.id === id); if (!s) throw new Error('Unknown scanner');
  if (id === 'confluence') return CF.confluence(cs, now);
  if (cs.length < (s.min || 30)) return null;
  const r = s.run(cs, now); if (!r) return null;
  return { kind: 'simple', dir: r.dir, composite: Math.round(r.dir * r.score), tier: 'A', agree: 0, dirs: {}, scores: {}, patterns: [], lead: [], tags: r.tags, note: r.note, close: last(cs).c };
}
module.exports = { SCANNERS, run };
