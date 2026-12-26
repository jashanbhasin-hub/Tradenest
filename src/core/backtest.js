'use strict';
const P = require('./patterns');
// How did a signal do on this stock's own history? detect(cs, i) -> [{id, dir}] using bars up to i only.
// For each signal we measure the move in the signal's direction over the next h bars and compare it with
// the chance that price simply moved that way on a random bar (the baseline).
function signalStats(cs, detect, horizons = [5, 10, 20], minI = 60) {
  const n = cs.length, up = {}, by = {}, last = {};
  for (const h of horizons) { let u = 0, t = 0; for (let i = minI; i + h < n; i++) { t++; if (cs[i + h].c > cs[i].c) u++; } up[h] = t ? u / t : null; }
  for (let i = minI; i < n - 1; i++) {
    for (const f of detect(cs, i)) {
      if (!f.dir) continue;
      if (last[f.id] != null && i - last[f.id] < 5) continue; // skip repeats of the same signal within 5 bars
      last[f.id] = i;
      const e = by[f.id] || (by[f.id] = { id: f.id, dir: f.dir, n: 0, h: {} });
      e.n++;
      for (const h of horizons) {
        if (i + h >= n) continue;
        const r = (cs[i + h].c / cs[i].c - 1) * f.dir, s = e.h[h] || (e.h[h] = { n: 0, hit: 0, sum: 0 });
        s.n++; if (r > 0) s.hit++; s.sum += r;
      }
    }
  }
  return Object.values(by).map((e) => ({
    id: e.id, dir: e.dir, n: e.n,
    horizons: horizons.map((h) => {
      const s = e.h[h] || { n: 0, hit: 0, sum: 0 };
      return { h, n: s.n, hitRate: s.n ? s.hit / s.n : null, avgReturn: s.n ? s.sum / s.n : null, baseline: up[h] == null ? null : e.dir > 0 ? up[h] : 1 - up[h] };
    }),
  })).sort((a, b) => b.n - a.n);
}
const patternStats = (cs) => signalStats(cs, P.allPatternsAt);
module.exports = { signalStats, patternStats };
