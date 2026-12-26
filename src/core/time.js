'use strict';
// NSE trading hours in IST (UTC+5:30, no daylight saving). All bar times are unix seconds (UTC).
const IST = 19800, OPEN = 33300, CLOSE = 55800; // 09:15 and 15:30, seconds after IST midnight
const TF = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '1d': 86400 };
const dayStart = (t) => Math.floor((t + IST) / 86400) * 86400 - IST; // IST midnight of the day containing t
const weekday = (t) => new Date((t + IST) * 1000).getUTCDay(); // 0 = Sunday
function isMarketOpen(t) {
  const d = weekday(t); if (d === 0 || d === 6) return false;
  const s = t - dayStart(t); return s >= OPEN && s < CLOSE;
}
// Start of the candle that contains time t. Intraday candles are aligned to the 09:15 open.
function bucketStart(t, tf) {
  const day = dayStart(t); if (tf === '1d') return day;
  const sz = TF[tf]; return day + OPEN + Math.floor((t - day - OPEN) / sz) * sz;
}
// When a candle that starts at `start` is finished (the last candle of the day ends at 15:30).
function barEnd(start, tf) {
  const close = dayStart(start) + CLOSE;
  return tf === '1d' ? close : Math.min(start + TF[tf], close);
}
const isClosed = (bar, tf, now) => now >= barEnd(bar.t, tf);
// Index of the last finished candle (-1 if none).
function lastClosedIndex(bars, tf, now) {
  let i = bars.length - 1;
  while (i >= 0 && !isClosed(bars[i], tf, now)) i--;
  return i;
}
module.exports = { IST, OPEN, CLOSE, TF, dayStart, isMarketOpen, bucketStart, barEnd, isClosed, lastClosedIndex };
