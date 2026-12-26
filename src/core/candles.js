'use strict';
const { isMarketOpen, bucketStart, dayStart } = require('./time');
// Merge freshly fetched bars into an existing series (same start time replaces).
function mergeBars(bars, incoming) {
  const m = new Map(bars.map((b) => [b.t, b]));
  for (const b of incoming) m.set(b.t, b);
  return [...m.values()].sort((a, b) => a.t - b.t);
}
// Feed one live price into a series. Returns the updated bar, or null if the tick was ignored.
function applyTick(bars, tf, price, vol, tSec) {
  if (!(price > 0) || !isMarketOpen(tSec)) return null;
  const t = bucketStart(tSec, tf), last = bars[bars.length - 1];
  if (last && t < last.t) return null;
  if (last && last.t === t) {
    if (price > last.h) last.h = price; if (price < last.l) last.l = price;
    last.c = price; last.v += vol || 0; return last;
  }
  const b = { t, o: price, h: price, l: price, c: price, v: vol || 0 };
  bars.push(b); return b;
}
// Normalise a bar's start time (daily bars sit at IST midnight) and drop broken rows.
function cleanBars(rows, tf) {
  const out = [];
  for (const r of rows) {
    if (![r.o, r.h, r.l, r.c].every((x) => Number.isFinite(x) && x > 0)) continue;
    out.push({ t: tf === '1d' ? dayStart(r.t) : r.t, o: r.o, h: r.h, l: r.l, c: r.c, v: Number.isFinite(r.v) ? r.v : 0 });
  }
  return mergeBars([], out);
}
module.exports = { mergeBars, applyTick, cleanBars };
