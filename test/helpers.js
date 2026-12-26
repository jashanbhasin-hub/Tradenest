'use strict';
// Build candles from a piecewise-linear close path: legs = [[targetPrice, bars], ...]
const DAY0 = Date.UTC(2026, 0, 5, 3, 45) / 1000; // Mon 5 Jan 2026, 09:15 IST
function fromPath(start, legs, o = {}) {
  const cl = [start];
  for (const [to, n] of legs) { const from = cl[cl.length - 1]; for (let k = 1; k <= n; k++) cl.push(from + ((to - from) * k) / n); }
  const w = o.wick ?? 0.3;
  return cl.map((c, i) => {
    const prev = i ? cl[i - 1] : c;
    return { t: DAY0 + i * 86400, o: prev, h: Math.max(prev, c) + w, l: Math.min(prev, c) - w, c, v: o.vol ?? 1000 };
  });
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function walk(n, { drift = 0, vol = 0.01, start = 100, seed = 7 } = {}) {
  const r = rng(seed), out = []; let p = start;
  for (let i = 0; i < n; i++) {
    const c = p * (1 + drift + (r() - 0.5) * 2 * vol), h = Math.max(p, c) * (1 + r() * vol * 0.5), l = Math.min(p, c) * (1 - r() * vol * 0.5);
    out.push({ t: DAY0 + i * 86400, o: p, h, l, c, v: 1000 + r() * 500 }); p = c;
  }
  return out;
}
const ids = (cs, i, P) => P.allPatternsAt(cs, i).map((x) => x.id);
function firstFire(cs, id, P, from = 30) { for (let i = from; i < cs.length; i++) if (ids(cs, i, P).includes(id)) return i; return -1; }
module.exports = { DAY0, fromPath, walk, rng, ids, firstFire };
