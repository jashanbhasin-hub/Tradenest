'use strict';
// Zerodha Kite Connect: live ticks over WebSocket + historical candles. Needs the paid data plan.
const { EventEmitter } = require('events');
const { cleanBars } = require('../core/candles');
const { dayStart } = require('../core/time');
const { makeQueue } = require('./util');
const INTERVAL = { '1m': 'minute', '5m': '5minute', '15m': '15minute', '30m': '30minute', '1h': '60minute', '1d': 'day' };
const DAYS = { '1m': 10, '5m': 30, '15m': 90, '30m': 150, '1h': 300, '1d': 2000 }; // inside Kite's per-interval limits
const RECENT_DAYS = { '1m': 2, '5m': 3, '15m': 5, '30m': 5, '1h': 8, '1d': 10 };
const istString = (d) => new Date(d.getTime() + 19800000).toISOString().slice(0, 19).replace('T', ' ');
// Kite access tokens stop working at about 06:00 IST the next day.
function tokenExpiry(issuedSec) { let e = dayStart(issuedSec) + 6 * 3600; if (issuedSec >= e) e += 86400; return e; }
class KiteProvider extends EventEmitter {
  constructor(apiKey, lib = require('kiteconnect')) {
    super(); this.mode = 'stream'; this.name = 'Zerodha Kite (live)'; this.lib = lib; this.apiKey = apiKey;
    this.kc = new lib.KiteConnect({ api_key: apiKey }); this.q = makeQueue(380); // Kite allows 3 historical requests/second
    this.bySym = new Map(); this.byTok = new Map(); this.cum = new Map(); this.wanted = new Set(); this.ticker = null;
  }
  loginUrl() { return this.kc.getLoginURL(); }
  async login(requestToken, apiSecret) {
    const s = await this.kc.generateSession(requestToken, apiSecret);
    this.accessToken = s.access_token; this.kc.setAccessToken(s.access_token); return s.access_token;
  }
  async restore(token) { this.accessToken = token; this.kc.setAccessToken(token); await this.kc.getProfile(); }
  async loadInstruments() {
    for (const r of await this.kc.getInstruments('NSE')) {
      if (!((r.segment === 'NSE' && r.instrument_type === 'EQ') || r.segment === 'INDICES')) continue;
      const o = { token: Number(r.instrument_token), symbol: r.tradingsymbol, name: r.name || r.tradingsymbol };
      this.bySym.set(o.symbol, o); this.byTok.set(o.token, o);
    }
    if (!this.bySym.size) throw new Error('Zerodha returned no NSE instruments');
  }
  async search(q) {
    const ql = q.toLowerCase(), all = [...this.bySym.values()];
    const a = all.filter((x) => x.symbol.toLowerCase().startsWith(ql)), b = all.filter((x) => !a.includes(x) && (x.symbol.toLowerCase().includes(ql) || x.name.toLowerCase().includes(ql)));
    return [...a, ...b].slice(0, 12).map((x) => ({ symbol: x.symbol, name: x.name }));
  }
  history(sym, tf, { recent = false } = {}) {
    const ins = this.bySym.get(sym); if (!ins) return Promise.reject(new Error(`${sym} is not an NSE symbol on Zerodha`));
    const to = new Date(), from = new Date(to.getTime() - (recent ? RECENT_DAYS[tf] : DAYS[tf]) * 86400000);
    return this.q(async () => {
      const rows = await this.kc.getHistoricalData(ins.token, INTERVAL[tf], istString(from), istString(to));
      if (!Array.isArray(rows)) throw new Error(`${sym}: ${(rows && rows.message) || 'no data'}`);
      return cleanBars(rows.map((r) => ({ t: Math.floor(new Date(r.date).getTime() / 1000), o: r.open, h: r.high, l: r.low, c: r.close, v: r.volume })), tf);
    });
  }
  start() {
    if (this.ticker) return;
    const t = (this.ticker = new this.lib.KiteTicker({ api_key: this.apiKey, access_token: this.accessToken }));
    t.autoReconnect(true, 100, 10);
    t.on('connect', () => { this.emit('status', 'connected'); this.sub([...this.wanted]); });
    t.on('disconnect', () => this.emit('status', 'disconnected'));
    t.on('error', (e) => this.emit('status', 'error', String(e && e.message || e)));
    t.on('ticks', (ticks) => { for (const k of ticks) this.onTick(k); });
    t.connect();
  }
  onTick(k) {
    const ins = this.byTok.get(k.instrument_token); if (!ins || !(k.last_price > 0)) return;
    let vol = 0; const prev = this.cum.get(k.instrument_token);
    if (k.volume_traded != null) { if (prev != null && k.volume_traded >= prev) vol = k.volume_traded - prev; this.cum.set(k.instrument_token, k.volume_traded); }
    const d = k.exchange_timestamp || k.last_trade_time, ts = d ? Math.floor(new Date(d).getTime() / 1000) : Math.floor(Date.now() / 1000);
    this.emit('tick', { symbol: ins.symbol, price: k.last_price, vol, ts });
  }
  sub(tokens) { if (this.ticker && this.ticker.connected() && tokens.length) { this.ticker.subscribe(tokens); this.ticker.setMode(this.ticker.modeQuote, tokens); } }
  setSymbols(symbols) {
    const next = new Set(symbols.map((s) => this.bySym.get(s)).filter(Boolean).map((x) => x.token));
    const drop = [...this.wanted].filter((x) => !next.has(x)), add = [...next].filter((x) => !this.wanted.has(x));
    this.wanted = next;
    if (this.ticker && this.ticker.connected()) { if (drop.length) this.ticker.unsubscribe(drop); this.sub(add); }
  }
  stop() { if (this.ticker) { try { this.ticker.disconnect(); } catch (e) {} this.ticker = null; } this.removeAllListeners(); }
}
module.exports = { KiteProvider, tokenExpiry, istString };
