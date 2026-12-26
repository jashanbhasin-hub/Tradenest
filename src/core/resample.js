'use strict';
// Weekly / monthly / quarterly / yearly candles built from daily candles (so every data source gets them for free).
// Candle times are the IST midnight that starts the period. Weeks run Monday to Friday.
const { IST, CLOSE } = require('./time');
const HTF = { W: 'Weekly', M: 'Monthly', Q: 'Quarterly', Y: 'Yearly' };
const isHTF = (tf) => Object.prototype.hasOwnProperty.call(HTF, tf);
const ymd = (t) => { const d = new Date((t + IST) * 1000); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCDay()]; };
const istMidnight = (y, m, d) => Date.UTC(y, m, d) / 1000 - IST;
const weekday = (t) => new Date((t + IST) * 1000).getUTCDay();
function periodStart(t, tf) {
  const [y, m, d, wd] = ymd(t);
  if (tf === 'W') return istMidnight(y, m, d - ((wd + 6) % 7)); // Monday
  if (tf === 'M') return istMidnight(y, m, 1);
  if (tf === 'Q') return istMidnight(y, m - (m % 3), 1);
  return istMidnight(y, 0, 1);
}
function nextStart(start, tf) {
  const [y, m] = ymd(start);
  return tf === 'W' ? start + 7 * 86400 : tf === 'M' ? istMidnight(y, m + 1, 1) : tf === 'Q' ? istMidnight(y, m + 3, 1) : istMidnight(y + 1, 0, 1);
}
// When the candle that starts at `start` is finished: 15:30 IST on the last weekday of the period (market holidays are not known).
function periodEnd(start, tf) {
  let e = nextStart(start, tf) - 86400; while (weekday(e) === 0 || weekday(e) === 6) e -= 86400;
  return e + CLOSE;
}
function resample(daily, tf) {
  const out = []; let cur = null;
  for (const b of daily) {
    const s = periodStart(b.t, tf);
    if (!cur || cur.t !== s) { cur = { t: s, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }; out.push(cur); }
    else { if (b.h > cur.h) cur.h = b.h; if (b.l < cur.l) cur.l = b.l; cur.c = b.c; cur.v += b.v || 0; }
  }
  return out;
}
// Index of the last finished candle (-1 if none).
function lastClosed(bars, tf, now) { let i = bars.length - 1; while (i >= 0 && now < periodEnd(bars[i].t, tf)) i--; return i; }
module.exports = { HTF, isHTF, periodStart, periodEnd, resample, lastClosed };
