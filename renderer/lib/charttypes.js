(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.CT = factory(); })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// Chart types that are built from ordinary candles: Heikin-Ashi, Renko and Point & Figure.
function heikinAshi(bars) {
  const out = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], c = (b.o + b.h + b.l + b.c) / 4, o = i ? (out[i - 1].o + out[i - 1].c) / 2 : (b.o + b.c) / 2;
    out.push({ t: b.t, o, h: Math.max(b.h, o, c), l: Math.min(b.l, o, c), c, v: b.v });
  }
  return out;
}
function atr(bars, n = 14) {
  if (bars.length < 2) return bars.length ? bars[0].h - bars[0].l : 0;
  const m = Math.min(n, bars.length - 1); let s = 0;
  for (let i = bars.length - m; i < bars.length; i++) s += Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
  return s / m;
}
// A "nice" step near x (1, 2, 2.5, 5 times a power of ten) so boxes and bricks sit on round prices.
function niceStep(x) {
  if (!(x > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e;
  return (f < 1.5 ? 1 : f < 2.25 ? 2 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * e;
}
const autoSize = (bars) => niceStep(atr(bars, 14));
function renko(bars, size) {
  const out = []; if (!bars.length) return out; size = size > 0 ? size : autoSize(bars); if (!(size > 0)) return out;
  let last = Math.round(bars[0].c / size) * size, dir = 0, prevT = -Infinity;
  const push = (b, o, c) => { const t = b.t > prevT ? b.t : prevT + 1; prevT = t; out.push({ t, o, h: Math.max(o, c), l: Math.min(o, c), c, v: 0, src: b.t }); };
  for (const b of bars) {
    for (let guard = 0, moved = true; moved && guard < 2000; guard++) {
      moved = true;
      if (dir >= 0 && b.c >= last + size) { push(b, last, last + size); last += size; dir = 1; }
      else if (dir <= 0 && b.c <= last - size) { push(b, last, last - size); last -= size; dir = -1; }
      else if (dir > 0 && b.c <= last - 2 * size) { push(b, last - size, last - 2 * size); last -= 2 * size; dir = -1; }
      else if (dir < 0 && b.c >= last + 2 * size) { push(b, last + size, last + 2 * size); last += 2 * size; dir = 1; }
      else moved = false;
    }
  }
  return out;
}
// Point & Figure on closing prices. Returns { box, reversal, cols: [{ dir: 'X'|'O', lo, hi, t }] } where lo/hi are box prices (bottom of the lowest / bottom of the highest box).
function pnf(bars, box, reversal = 3) {
  box = box > 0 ? box : autoSize(bars); reversal = Math.max(1, Math.round(reversal) || 3);
  const cols = []; if (bars.length < 2 || !(box > 0)) return { box, reversal, cols };
  const ix = (p) => Math.floor(p / box + 1e-9); let cur = null; const start = ix(bars[0].c);
  for (const b of bars) {
    const k = ix(b.c);
    if (!cur) { if (k > start) { cur = { dir: 'X', lo: start + 1, hi: k, t: b.t }; cols.push(cur); } else if (k < start) { cur = { dir: 'O', lo: k, hi: start - 1, t: b.t }; cols.push(cur); } continue; }
    if (cur.dir === 'X') { if (k > cur.hi) cur.hi = k; else if (k <= cur.hi - reversal) { cur = { dir: 'O', lo: k, hi: cur.hi - 1, t: b.t }; cols.push(cur); } }
    else if (k < cur.lo) cur.lo = k; else if (k >= cur.lo + reversal) { cur = { dir: 'X', lo: cur.lo + 1, hi: k, t: b.t }; cols.push(cur); }
  }
  return { box, reversal, cols: cols.map((c) => ({ dir: c.dir, lo: c.lo * box, hi: c.hi * box, t: c.t })) };
}
return { heikinAshi, renko, pnf, atr, niceStep, autoSize };
});
