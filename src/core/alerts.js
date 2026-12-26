'use strict';
const I = require('./indicators');
const P = require('./patterns');
const { bias } = require('./signals');
// Alert rule: { id, symbol ('*' = every watchlist stock), tf, type, params, enabled }
// Candle rules are checked once, when a candle closes. price_cross is checked on every live price.
const TYPES = {
  price_cross: 'Price crosses a level', ema_cross: 'EMA crossover', rsi: 'RSI level', macd_cross: 'MACD crossover',
  bb_break: 'Bollinger Band breakout', vol_spike: 'Volume spike', pct_move: 'Big candle move', supertrend_flip: 'Supertrend flip',
  pattern: 'Chart / candle pattern', bias_flip: 'Bias turns bullish / bearish',
};
const NO_STATS = new Set(['price_cross', 'bias_flip']);
// Returns detect(i) -> null | {dir, text} for bar index i of cs (closed candles). Indicators are computed once.
function makeDetector(rule, cs) {
  const p = rule.params || {}, c = cs.map((b) => b.c);
  const cross = (a, b, i) => { // tiny differences count as equal, so rounding noise is never a crossover
    const e = 1e-9 * Math.max(1, Math.abs(b[i]));
    return { up: a[i - 1] <= b[i - 1] + e && a[i] > b[i] + e, dn: a[i - 1] >= b[i - 1] - e && a[i] < b[i] - e };
  };
  const ok = (...x) => x.every((v) => v != null);
  switch (rule.type) {
    case 'ema_cross': {
      const fa = p.fast || 20, sl = p.slow || 50, f = I.ema(c, fa), s = I.ema(c, sl);
      return (i) => {
        if (i < 1 || !ok(f[i], s[i], f[i - 1], s[i - 1])) return null;
        const x = cross(f, s, i);
        if (x.up && p.dir !== 'down') return { dir: 1, text: `${fa} EMA crossed above ${sl} EMA` };
        if (x.dn && p.dir !== 'up') return { dir: -1, text: `${fa} EMA crossed below ${sl} EMA` };
        return null;
      };
    }
    case 'rsi': {
      const n = p.period || 14, lv = p.level ?? 30, r = I.rsi(c, n);
      return (i) => {
        if (i < 1 || !ok(r[i], r[i - 1])) return null;
        if (p.mode === 'above') return r[i - 1] <= lv && r[i] > lv ? { dir: -1, text: `RSI(${n}) rose above ${lv} (${r[i].toFixed(0)})` } : null;
        return r[i - 1] >= lv && r[i] < lv ? { dir: 1, text: `RSI(${n}) fell below ${lv} (${r[i].toFixed(0)})` } : null;
      };
    }
    case 'macd_cross': {
      const m = I.macd(c);
      return (i) => {
        if (i < 1 || !ok(m.macd[i], m.signal[i], m.macd[i - 1], m.signal[i - 1])) return null;
        const x = cross(m.macd, m.signal, i);
        if (x.up && p.dir !== 'down') return { dir: 1, text: 'MACD crossed above its signal line' };
        if (x.dn && p.dir !== 'up') return { dir: -1, text: 'MACD crossed below its signal line' };
        return null;
      };
    }
    case 'bb_break': {
      const b = I.bollinger(c, p.period || 20, p.k || 2);
      return (i) => {
        if (i < 1 || !ok(b.upper[i], b.upper[i - 1])) return null;
        if (c[i] > b.upper[i] && c[i - 1] <= b.upper[i - 1] && p.dir !== 'down') return { dir: 1, text: 'Closed above the upper Bollinger Band' };
        if (c[i] < b.lower[i] && c[i - 1] >= b.lower[i - 1] && p.dir !== 'up') return { dir: -1, text: 'Closed below the lower Bollinger Band' };
        return null;
      };
    }
    case 'vol_spike': {
      const mult = p.mult || 2;
      return (i) => {
        if (i < 21) return null;
        let a = 0; for (let j = i - 20; j < i; j++) a += cs[j].v; a /= 20;
        if (a > 0 && cs[i].v >= mult * a) return { dir: Math.sign(cs[i].c - cs[i].o), text: `Volume ${(cs[i].v / a).toFixed(1)}x the 20-candle average` };
        return null;
      };
    }
    case 'pct_move': {
      const pct = p.pct || 2;
      return (i) => {
        if (i < 1) return null;
        const ch = (c[i] / c[i - 1] - 1) * 100;
        return Math.abs(ch) >= pct ? { dir: Math.sign(ch), text: `Candle moved ${ch > 0 ? '+' : ''}${ch.toFixed(2)}%` } : null;
      };
    }
    case 'supertrend_flip': {
      const st = I.supertrend(cs, 10, 3);
      return (i) => {
        if (i < 1 || !ok(st.dir[i], st.dir[i - 1]) || st.dir[i] === st.dir[i - 1]) return null;
        if (st.dir[i] > 0 && p.dir !== 'down') return { dir: 1, text: 'Supertrend flipped bullish' };
        if (st.dir[i] < 0 && p.dir !== 'up') return { dir: -1, text: 'Supertrend flipped bearish' };
        return null;
      };
    }
    case 'pattern': {
      const w = p.which || 'any';
      return (i) => {
        const hit = P.allPatternsAt(cs, i).filter((x) => (w === 'any' ? x.dir !== 0 : w === 'bullish' ? x.dir > 0 : w === 'bearish' ? x.dir < 0 : x.id === w));
        return hit.length ? { dir: hit[0].dir, text: hit.map((x) => x.label).join(', ') } : null;
      };
    }
    case 'bias_flip':
      return (i) => {
        if (i !== cs.length - 1 || i < 31) return null; // live use only: needs the previous bias too
        const now = bias(cs), prev = bias(cs.slice(0, -1));
        if (now.cat !== prev.cat && now.cat !== 0 && (p.dir === 'any' || !p.dir || (p.dir === 'up') === (now.cat > 0))) return { dir: now.cat, text: `Bias turned ${now.cat > 0 ? 'bullish' : 'bearish'} (score ${now.score})` };
        return null;
      };
    default: return () => null;
  }
}
// Live price check: did the price cross the rule's level between the previous and the new price?
function priceCrossed(rule, prev, price) {
  const lv = (rule.params || {}).level, mode = (rule.params || {}).mode || 'cross';
  if (prev == null || !(lv > 0)) return null;
  if ((mode === 'above' || mode === 'cross') && prev < lv && price >= lv) return { dir: 1, text: `Price crossed above ${lv}` };
  if ((mode === 'below' || mode === 'cross') && prev > lv && price <= lv) return { dir: -1, text: `Price crossed below ${lv}` };
  return null;
}
function describe(r) {
  const p = r.params || {}, who = r.symbol === '*' ? 'every watchlist stock' : r.symbol;
  const d = { up: ' (upward only)', down: ' (downward only)' }[p.dir] || '';
  const what = {
    price_cross: `Price crosses ${p.level}`, ema_cross: `${p.fast || 20} EMA crosses ${p.slow || 50} EMA${d}`,
    rsi: `RSI(${p.period || 14}) ${p.mode === 'above' ? 'rises above' : 'falls below'} ${p.level ?? 30}`, macd_cross: `MACD crosses signal line${d}`,
    bb_break: `Closes outside Bollinger Band${d}`, vol_spike: `Volume above ${p.mult || 2}x average`, pct_move: `Candle moves more than ${p.pct || 2}%`,
    supertrend_flip: `Supertrend flips${d}`, pattern: `Pattern: ${p.which || 'any'}`, bias_flip: `Bias turns bullish/bearish${d}`,
  }[r.type] || r.type;
  return `${what} \u00b7 ${r.type === 'price_cross' ? 'live' : r.tf} \u00b7 ${who}`;
}
module.exports = { TYPES, NO_STATS, makeDetector, priceCrossed, describe };
