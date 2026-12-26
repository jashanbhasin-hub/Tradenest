'use strict';
// Free, unofficial Yahoo Finance data. Delayed, can be rate limited, and can change without notice.
const { cleanBars } = require('../core/candles');
const { makeQueue } = require('./util');
const INDEX = { 'NIFTY 50': '^NSEI', 'NIFTY BANK': '^NSEBANK', 'SENSEX': '^BSESN', 'NIFTY IT': '^CNXIT' };
const FULL = { '1m': ['1m', '5d'], '5m': ['5m', '1mo'], '15m': ['15m', '60d'], '30m': ['30m', '60d'], '1h': ['60m', '6mo'], '1d': ['1d', '10y'] };
const RECENT = { '1m': '1d', '5m': '1d', '15m': '5d', '30m': '5d', '1h': '5d', '1d': '1mo' };
const ysym = (s) => INDEX[s] || encodeURIComponent(s) + '.NS';
function parseChart(json, tf) {
  const r = json && json.chart && json.chart.result && json.chart.result[0];
  if (!r || !r.timestamp || !r.indicators || !r.indicators.quote || !r.indicators.quote[0]) return [];
  const q = r.indicators.quote[0];
  return cleanBars(r.timestamp.map((t, i) => ({ t, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume ? q.volume[i] : 0 })), tf);
}
class YahooProvider {
  constructor(fetchFn = fetch) { this.mode = 'poll'; this.name = 'Free delayed data (Yahoo Finance)'; this.f = fetchFn; this.q = makeQueue(300); }
  async get(url) {
    const res = await this.f(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) TradeNest', Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Yahoo Finance returned ${res.status}` + (res.status === 429 ? ' (too many requests, try fewer stocks)' : ''));
    return res.json();
  }
  history(sym, tf, { recent = false } = {}) {
    const [iv, rg] = FULL[tf], range = recent ? RECENT[tf] : rg;
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ysym(sym)}?interval=${iv}&range=${range}&includePrePost=false`;
    return this.q(async () => {
      const j = await this.get(url);
      if (j.chart && j.chart.error) throw new Error(`${sym}: ${j.chart.error.description || 'no data'}`);
      const bars = parseChart(j, tf); if (!bars.length) throw new Error(`${sym}: no data returned`); return bars;
    });
  }
  async search(q) {
    const out = [], ql = q.toLowerCase();
    for (const s of Object.keys(INDEX)) if (s.toLowerCase().includes(ql)) out.push({ symbol: s, name: s + ' (index)' });
    try {
      const j = await this.get(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0`);
      for (const r of j.quotes || []) if (/\.NS$/.test(r.symbol || '')) out.push({ symbol: r.symbol.replace(/\.NS$/, ''), name: r.shortname || r.longname || r.symbol });
    } catch (e) { if (!out.length) throw e; }
    return out.filter((x, i) => out.findIndex((y) => y.symbol === x.symbol) === i).slice(0, 12);
  }
  stop() {}
}
module.exports = { YahooProvider, parseChart, ysym };
