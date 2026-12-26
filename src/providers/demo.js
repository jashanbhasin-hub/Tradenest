'use strict';
// Simulated data for exploring the app offline or when the market is closed. Not real prices.
const { TF, OPEN, CLOSE, dayStart, IST } = require('../core/time');
const { cleanBars } = require('../core/candles');
const NAMES = ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'ITC', 'LT', 'BHARTIARTL', 'AXISBANK', 'WIPRO', 'MARUTI', 'TATAMOTORS', 'SUNPHARMA', 'NIFTY 50', 'NIFTY BANK'];
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const hash = (str) => [...str].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
class DemoProvider {
  constructor(now = () => Date.now() / 1000) { this.mode = 'poll'; this.name = 'Demo data (simulated)'; this.now = now; }
  async history(sym, tf) {
    const r = rnd(hash(sym)), base = 200 + (hash(sym) % 3000), vol = tf === '1d' ? 0.014 : 0.004;
    // last weekday that has fully finished
    let d = dayStart(this.now()); const fin = (x) => new Date((x + IST) * 1000).getUTCDay();
    if (this.now() < d + CLOSE) d -= 86400; while (fin(d) === 0 || fin(d) === 6) d -= 86400;
    const days = []; for (let x = d; days.length < (tf === '1d' ? 2500 : tf === '1h' ? 120 : tf === '1m' ? 6 : 40); x -= 86400) if (fin(x) !== 0 && fin(x) !== 6) days.unshift(x);
    const rows = []; let p = base, trend = 0;
    for (const day of days) {
      const step = tf === '1d' ? 86400 : TF[tf], n = tf === '1d' ? 1 : Math.ceil((CLOSE - OPEN) / step);
      for (let k = 0; k < n; k++) {
        if (k % 40 === 0) trend = (r() - 0.5) * vol * 0.6;
        const o = p, c = o * (1 + trend + (r() - 0.5) * 2 * vol), h = Math.max(o, c) * (1 + r() * vol * 0.4), l = Math.min(o, c) * (1 - r() * vol * 0.4);
        rows.push({ t: tf === '1d' ? day : day + OPEN + k * step, o, h, l, c, v: Math.round(5e4 + r() * 1e5) }); p = c;
      }
    }
    return cleanBars(rows, tf);
  }
  async search(q) { const ql = q.toLowerCase(); return NAMES.filter((n) => n.toLowerCase().includes(ql)).map((s) => ({ symbol: s, name: s + ' (demo)' })); }
  stop() {}
}
module.exports = { DemoProvider };
