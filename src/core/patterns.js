'use strict';
// Rule-based pattern detection. Every function looks only at candles[0..i] (never the future),
// so the same code is safe for live alerts and for honest backtests.
const INFO = {
  bull_engulfing: { label: 'Bullish engulfing', dir: 1 }, bear_engulfing: { label: 'Bearish engulfing', dir: -1 },
  hammer: { label: 'Hammer', dir: 1 }, shooting_star: { label: 'Shooting star', dir: -1 },
  morning_star: { label: 'Morning star', dir: 1 }, evening_star: { label: 'Evening star', dir: -1 },
  doji: { label: 'Doji (indecision)', dir: 0 },
  double_top: { label: 'Double top break', dir: -1 }, double_bottom: { label: 'Double bottom break', dir: 1 },
  head_shoulders: { label: 'Head & shoulders break', dir: -1 }, inv_head_shoulders: { label: 'Inverse H&S break', dir: 1 },
  triangle_up: { label: 'Triangle breakout (up)', dir: 1 }, triangle_down: { label: 'Triangle breakdown', dir: -1 },
  breakout: { label: 'Resistance breakout', dir: 1 }, breakdown: { label: 'Support breakdown', dir: -1 },
};
// Swing highs/lows confirmed by k bars on each side, using only bars up to `upto`.
function swings(cs, upto, k = 3, window = 250) {
  const out = [];
  for (let i = Math.max(k, upto - window); i + k <= upto; i++) {
    let hi = true, lo = true;
    for (let j = 1; j <= k; j++) {
      if (cs[i].h <= cs[i - j].h || cs[i].h < cs[i + j].h) hi = false;
      if (cs[i].l >= cs[i - j].l || cs[i].l > cs[i + j].l) lo = false;
    }
    if (hi) out.push({ i, p: cs[i].h, t: 'H' }); else if (lo) out.push({ i, p: cs[i].l, t: 'L' });
  }
  return out;
}
// Support/resistance: swing prices that cluster within 0.6% and were touched at least twice.
function levelsFromSwings(sw) {
  const ps = sw.map((s) => s.p).sort((a, b) => a - b), groups = [];
  for (const p of ps) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(p - g.sum / g.n) / p <= 0.006) { g.sum += p; g.n++; } else groups.push({ sum: p, n: 1 });
  }
  return groups.filter((g) => g.n >= 2).map((g) => ({ price: g.sum / g.n, touches: g.n }));
}
const levels = (cs, upto = cs.length - 1) => levelsFromSwings(swings(cs, upto));

const body = (b) => Math.abs(b.c - b.o), rng = (b) => b.h - b.l;
function candlesAt(cs, i) {
  const out = []; if (i < 7) return out;
  const b = cs[i], p = cs[i - 1], p2 = cs[i - 2];
  const mv = (cs[i - 1].c / cs[i - 6].c) - 1, down = mv < -0.01, up = mv > 0.01;
  const lower = Math.min(b.o, b.c) - b.l, upper = b.h - Math.max(b.o, b.c);
  if (down && p.c < p.o && b.c > b.o && b.o <= p.c && b.c >= p.o && body(b) > body(p)) out.push('bull_engulfing');
  if (up && p.c > p.o && b.c < b.o && b.o >= p.c && b.c <= p.o && body(b) > body(p)) out.push('bear_engulfing');
  if (down && rng(b) > 0 && body(b) > 0 && lower >= 2 * body(b) && upper <= 0.5 * body(b)) out.push('hammer');
  if (up && rng(b) > 0 && body(b) > 0 && upper >= 2 * body(b) && lower <= 0.5 * body(b)) out.push('shooting_star');
  const mid2 = (p2.o + p2.c) / 2;
  if (cs[i - 2].c < cs[i - 7].c && p2.c < p2.o && body(p2) >= 0.6 * rng(p2) && body(p) < 0.4 * body(p2) && b.c > b.o && b.c > mid2) out.push('morning_star');
  if (cs[i - 2].c > cs[i - 7].c && p2.c > p2.o && body(p2) >= 0.6 * rng(p2) && body(p) < 0.4 * body(p2) && b.c < b.o && b.c < mid2) out.push('evening_star');
  if (rng(b) > 0 && body(b) <= 0.1 * rng(b)) out.push('doji');
  return out;
}
const minLow = (cs, a, b) => { let m = Infinity; for (let j = a; j <= b; j++) if (cs[j].l < m) m = cs[j].l; return m; };
const maxHigh = (cs, a, b) => { let m = -Infinity; for (let j = a; j <= b; j++) if (cs[j].h > m) m = cs[j].h; return m; };
function fit(pts) { // least-squares line through [{i,p}] -> {a (intercept), b (slope)}
  const n = pts.length, sx = pts.reduce((s, q) => s + q.i, 0), sy = pts.reduce((s, q) => s + q.p, 0);
  const sxx = pts.reduce((s, q) => s + q.i * q.i, 0), sxy = pts.reduce((s, q) => s + q.i * q.p, 0);
  const d = n * sxx - sx * sx; if (d === 0) return null;
  const b = (n * sxy - sx * sy) / d; return { b, a: (sy - b * sx) / n };
}
function chartAt(cs, i) {
  const out = []; if (i < 30) return out;
  const sw = swings(cs, i), rec = sw.filter((s) => s.i >= i - 150);
  const hs = rec.filter((s) => s.t === 'H'), ls = rec.filter((s) => s.t === 'L');
  const c = cs[i].c, pc = cs[i - 1].c, tol = 0.015;
  if (hs.length >= 2) { // double top
    const a = hs[hs.length - 2], b = hs[hs.length - 1], tr = minLow(cs, a.i, b.i), lo = Math.min(a.p, b.p);
    if (Math.abs(a.p - b.p) / a.p <= tol && b.i - a.i >= 5 && b.i - a.i <= 60 && (lo - tr) / lo >= 0.02 && i - b.i <= 30 && c < tr && pc >= tr) out.push('double_top');
  }
  if (ls.length >= 2) { // double bottom
    const a = ls[ls.length - 2], b = ls[ls.length - 1], pk = maxHigh(cs, a.i, b.i), hi = Math.max(a.p, b.p);
    if (Math.abs(a.p - b.p) / a.p <= tol && b.i - a.i >= 5 && b.i - a.i <= 60 && (pk - hi) / hi >= 0.02 && i - b.i <= 30 && c > pk && pc <= pk) out.push('double_bottom');
  }
  if (hs.length >= 3) { // head & shoulders
    const [a, h, r] = hs.slice(-3), neck = (minLow(cs, a.i, h.i) + minLow(cs, h.i, r.i)) / 2;
    if (h.p > a.p * 1.02 && h.p > r.p * 1.02 && Math.abs(a.p - r.p) / a.p <= 0.03 && r.i - a.i <= 120 && i - r.i <= 30 && c < neck && pc >= neck) out.push('head_shoulders');
  }
  if (ls.length >= 3) { // inverse head & shoulders
    const [a, h, r] = ls.slice(-3), neck = (maxHigh(cs, a.i, h.i) + maxHigh(cs, h.i, r.i)) / 2;
    if (h.p < a.p * 0.98 && h.p < r.p * 0.98 && Math.abs(a.p - r.p) / a.p <= 0.03 && r.i - a.i <= 120 && i - r.i <= 30 && c > neck && pc <= neck) out.push('inv_head_shoulders');
  }
  { // triangles: converging trend lines through recent swing highs and lows
    const H = hs.filter((s) => s.i >= i - 80).slice(-4), Lw = ls.filter((s) => s.i >= i - 80).slice(-4);
    if (H.length >= 2 && Lw.length >= 2) {
      const fh = fit(H), fl = fit(Lw);
      if (fh && fl) {
        const sh = fh.b / c, sl = fl.b / c, flat = 0.0004, x0 = Math.min(H[0].i, Lw[0].i);
        const gap0 = fh.a + fh.b * x0 - (fl.a + fl.b * x0), gap1 = fh.a + fh.b * i - (fl.a + fl.b * i);
        const kind = (Math.abs(sh) < flat && sl > flat) || (Math.abs(sl) < flat && sh < -flat) || (sh < -flat && sl > flat);
        if (kind && gap0 > 0 && gap1 > 0 && gap1 < gap0) {
          const uh = fh.a + fh.b * i, uhp = fh.a + fh.b * (i - 1), ll = fl.a + fl.b * i, llp = fl.a + fl.b * (i - 1);
          if (c > uh * 1.002 && pc <= uhp) out.push('triangle_up');
          else if (c < ll * 0.998 && pc >= llp) out.push('triangle_down');
        }
      }
    }
  }
  { // support / resistance breaks, confirmed by volume when volume data exists
    let av = 0; for (let j = i - 20; j < i; j++) av += cs[j].v; av /= 20;
    const volOk = av === 0 || cs[i].v >= 1.3 * av, lv = levelsFromSwings(sw);
    if (volOk && lv.some((l) => pc <= l.price && c > l.price * 1.002)) out.push('breakout');
    else if (volOk && lv.some((l) => pc >= l.price && c < l.price * 0.998)) out.push('breakdown');
  }
  return out;
}
// All patterns completed on bar i: [{id, label, dir}]
function allPatternsAt(cs, i) {
  return [...candlesAt(cs, i), ...chartAt(cs, i)].map((id) => ({ id, label: INFO[id].label, dir: INFO[id].dir }));
}
module.exports = { INFO, swings, levels, levelsFromSwings, candlesAt, chartAt, allPatternsAt };
