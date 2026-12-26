'use strict';
// Groww Trading API: login, NSE instruments, historical candles, and live prices by polling the REST API.
// Needs an active Groww Trading API subscription. Same provider interface as Kite (mode 'stream': emits 'tick' events).
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { cleanBars } = require('../core/candles');
const { bucketStart, isMarketOpen } = require('../core/time');
const { makeQueue } = require('./util');
const { istString, tokenExpiry } = require('./kite'); // same IST date format and the same 06:00 IST daily token expiry

const BASE = 'https://api.groww.in', CSV_URL = 'https://growwapi-assets.groww.in/instruments/instrument.csv';
// 30m and 1h candles are built from 15m candles here, so they line up with the 09:15 open like every other source.
const INTERVAL = { '1m': '1minute', '5m': '5minute', '15m': '15minute', '30m': '15minute', '1h': '15minute', '1d': '1day' };
const MAX_DAYS = { '1minute': 30, '5minute': 30, '15minute': 90, '1day': 180 }; // Groww's limit per candle request
const DAYS = { '1m': 10, '5m': 30, '15m': 90, '30m': 120, '1h': 200, '1d': 540 }; // how much history to load (several requests when above the limit)
const RECENT_DAYS = { '1m': 2, '5m': 3, '15m': 5, '30m': 5, '1h': 8, '1d': 10 };
const ALIAS = { 'NIFTY 50': 'NIFTY', 'NIFTY BANK': 'BANKNIFTY' }; // names used elsewhere in this app -> Groww trading symbols
const qs = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

// ---- TOTP (RFC 6238, SHA-1, 6 digits) so the app can log in without you typing a code ----
function base32(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', out = []; let bits = 0, val = 0;
  for (const ch of String(s).toUpperCase().replace(/[\s=-]/g, '')) {
    const i = A.indexOf(ch); if (i < 0) throw new Error('The TOTP secret is not valid (it should be letters A-Z and digits 2-7)');
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; }
  }
  return Buffer.from(out);
}
function totp(secret, nowSec = Date.now() / 1000, digits = 6, step = 30) {
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(nowSec / step)));
  const h = crypto.createHmac('sha1', base32(secret)).update(ctr).digest(), o = h[h.length - 1] & 15;
  const code = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}
const checksum = (secret, ts) => crypto.createHash('sha256').update(secret + ts).digest('hex'); // approval flow

function parseCsvLine(s) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}
// Groww candle time: "2025-09-24T10:30:00" in Indian time (also accepts epoch seconds / milliseconds).
function parseTs(x) {
  if (typeof x === 'number') return x > 1e12 ? Math.floor(x / 1000) : x;
  const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?$/.exec(String(x));
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) / 1000 - 19800;
  const d = Date.parse(x); return Number.isFinite(d) ? Math.floor(d / 1000) : NaN;
}
function aggregate(bars, tf) { // 15m candles -> 30m / 1h candles anchored at 09:15
  const out = []; let cur = null;
  for (const b of bars) {
    const t = bucketStart(b.t, tf);
    if (!cur || cur.t !== t) { cur = { t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }; out.push(cur); }
    else { if (b.h > cur.h) cur.h = b.h; if (b.l < cur.l) cur.l = b.l; cur.c = b.c; cur.v += b.v; }
  }
  return out;
}

class GrowwProvider extends EventEmitter {
  constructor(fetchFn = fetch, now = () => Date.now() / 1000) {
    super(); this.mode = 'stream'; this.name = 'Groww (live)'; this.f = fetchFn; this.now = now; this.token = null;
    this.hq = makeQueue(250); this.lq = makeQueue(130); // spacing for history requests / live-price requests (Groww allows 10 live requests a second)
    this.bySym = new Map(); this.byName = new Map(); this.wanted = new Map(); this.cum = new Map(); this.bad = new Set();
    this.running = false; this.timer = null; this.vTimer = null; this.vi = 0; this.vFail = 0; this.okSeen = false;
  }
  setToken(t) { this.token = String(t || '').trim(); }

  // ---- HTTP ----
  async call(q, path, { method = 'GET', params, body, auth } = {}) {
    const url = BASE + path + (params ? '?' + params : '');
    return q(async () => {
      const res = await this.f(url, {
        method, signal: AbortSignal.timeout(20000), body: body ? JSON.stringify(body) : undefined,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-API-VERSION': '1.0', Authorization: 'Bearer ' + (auth || this.token) },
      });
      let j = null; try { j = await res.json(); } catch (e) { /* not JSON */ }
      if (!res.ok || (j && j.status === 'FAILURE')) throw this.fail(res.status, j);
      return j && j.payload !== undefined ? j.payload : j;
    });
  }
  fail(status, j) {
    const msg = (j && j.error && j.error.message) || '';
    let e;
    if (status === 401) { e = new Error('Groww rejected the login (401). Log in again.'); e.auth = true; }
    else if (status === 403) { e = new Error('Groww refused the request (403). Check that your Trading API subscription is active and the key is approved.'); e.forbidden = true; }
    else if (status === 429) e = new Error('Groww rate limit reached. Slowing down.');
    else e = new Error('Groww: ' + (msg || `HTTP ${status || 'error'}`));
    e.status = status; e.code = j && j.error && j.error.code; return e;
  }

  // ---- login ----
  // method 'totp': API key = TOTP token, secret = TOTP secret. 'approval': API key + secret, approved on groww.in. 'token': a pasted access token.
  async login({ method = 'totp', apiKey, secret, token } = {}) {
    let tok = token;
    if (method !== 'token') {
      if (!apiKey || !secret) throw new Error('Enter both the API key and the secret');
      let body;
      if (method === 'totp') body = { key_type: 'totp', totp: totp(secret, this.now()) };
      else { const ts = String(Math.floor(this.now())); body = { key_type: 'approval', checksum: checksum(secret, ts), timestamp: ts }; }
      try { const r = await this.call(this.hq, '/v1/token/api/access', { method: 'POST', body, auth: apiKey }); tok = r && r.token; }
      catch (e) { if (method === 'approval') e.message += ' Did you press Approve next to your key at groww.in/trade-api/api-keys today?'; throw e; }
      if (!tok) throw new Error('Groww did not return an access token');
    }
    if (!tok) throw new Error('Enter the access token');
    this.setToken(tok); await this.check(); return this.token;
  }
  async check() { await this.call(this.lq, '/v1/live-data/ltp', { params: 'segment=CASH&exchange_symbols=NSE_RELIANCE' }); } // proves the token works and market data is allowed

  // ---- instruments ----
  async loadInstruments() {
    const res = await this.f(CSV_URL, { signal: AbortSignal.timeout(90000) });
    if (!res.ok) throw new Error(`Could not download the Groww instruments list (${res.status})`);
    this.parseInstruments(await res.text());
  }
  parseInstruments(text) {
    const lines = text.split(/\r?\n/), head = parseCsvLine(lines[0] || '').map((h) => h.trim());
    const [iEx, iTs, iGs, iNm, iTy, iSg, iSr] = ['exchange', 'trading_symbol', 'groww_symbol', 'name', 'instrument_type', 'segment', 'series'].map((n) => head.indexOf(n));
    if ([iEx, iTs, iTy, iSg].some((i) => i < 0)) throw new Error('The Groww instruments file has an unexpected format');
    for (let k = 1; k < lines.length; k++) {
      const ln = lines[k]; if (!ln.includes(',CASH,')) continue; // skips futures and options quickly
      const c = parseCsvLine(ln);
      if (c[iEx] !== 'NSE' || c[iSg] !== 'CASH' || (c[iTy] !== 'EQ' && c[iTy] !== 'IDX') || !c[iTs]) continue;
      const o = { symbol: c[iTs], groww: (iGs >= 0 && c[iGs]) || 'NSE-' + c[iTs], name: (iNm >= 0 && c[iNm]) || c[iTs], idx: c[iTy] === 'IDX', series: iSr >= 0 ? c[iSr] : '' };
      const prev = this.bySym.get(o.symbol); if (prev && prev.series === 'EQ' && o.series !== 'EQ') continue;
      this.bySym.set(o.symbol, o); if (o.idx) this.byName.set(o.name.toUpperCase(), o);
    }
    if (!this.bySym.size) throw new Error('Groww returned no NSE instruments');
  }
  lookup(sym) { return this.bySym.get(sym) || this.bySym.get(ALIAS[sym]) || this.byName.get(String(sym).toUpperCase()); }
  async search(q) {
    const ql = q.toLowerCase(), all = [...this.bySym.values()];
    const a = all.filter((x) => x.symbol.toLowerCase().startsWith(ql)), b = all.filter((x) => !a.includes(x) && (x.symbol.toLowerCase().includes(ql) || x.name.toLowerCase().includes(ql)));
    return [...a, ...b].slice(0, 12).map((x) => ({ symbol: x.symbol, name: x.name }));
  }

  // ---- history ----
  async history(sym, tf, { recent = false } = {}) {
    const ins = this.lookup(sym); if (!ins) throw new Error(`${sym} was not found on Groww (NSE cash market)`);
    const iv = INTERVAL[tf], max = MAX_DAYS[iv]; let left = recent ? RECENT_DAYS[tf] : DAYS[tf], to = new Date(this.now() * 1000), rows = [];
    while (left > 0) { // Groww limits each request to a number of days, so long histories are fetched in pieces
      const span = Math.min(left, max), from = new Date(to.getTime() - span * 86400000);
      const p = await this.call(this.hq, '/v1/historical/candles', { params: qs({ exchange: 'NSE', segment: 'CASH', groww_symbol: ins.groww, start_time: istString(from), end_time: istString(to), candle_interval: iv }) });
      rows = rows.concat((p && p.candles) || []); to = from; left -= span;
    }
    let bars = cleanBars(rows.map((r) => ({ t: parseTs(r[0]), o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })), tf);
    if (tf === '30m' || tf === '1h') bars = aggregate(bars, tf);
    if (!bars.length) throw new Error(`${sym}: Groww returned no candles`);
    return bars;
  }

  // ---- live prices: batch last-traded-price polling, plus a slow volume sampler ----
  start() { if (this.running) return; this.running = true; this.loopPrices(); this.loopVolume(); }
  stop() { this.running = false; clearTimeout(this.timer); clearTimeout(this.vTimer); this.removeAllListeners(); }
  setSymbols(symbols) { this.wanted = new Map(); for (const s of symbols) { const ins = this.lookup(s); if (ins) this.wanted.set(s, 'NSE_' + ins.symbol); } }
  problem(e) { // report a failure once (not on every poll) and stop polling if the login is no longer valid
    if (this.lastErr !== e.message) { this.lastErr = e.message; this.emit('status', 'error', e.message); }
    if (e.auth && this.running) { this.running = false; this.emit('auth'); } // once, even if the price and volume loops both hit it
  }
  async loopPrices() {
    if (!this.running) return; let delay = 2000;
    try {
      if (isMarketOpen(this.now()) && this.wanted.size) await this.pollPrices();
      delay = Math.max(2000, Math.ceil(this.wanted.size / 50) * 800); // stay well inside 300 live requests a minute
    } catch (e) { this.problem(e); delay = e.status === 429 ? 15000 : 5000; }
    if (this.running) this.timer = setTimeout(() => this.loopPrices(), delay);
  }
  async pollPrices() {
    const list = [...this.wanted].filter(([s]) => !this.bad.has(s));
    for (let i = 0; i < list.length; i += 50) await this.fetchLtp(list.slice(i, i + 50)); // up to 50 symbols per request
    if (this.lastErr) { this.lastErr = null; this.emit('status', 'connected'); }
  }
  async fetchLtp(part) {
    try {
      const p = await this.call(this.lq, '/v1/live-data/ltp', { params: 'segment=CASH&exchange_symbols=' + part.map(([, k]) => encodeURIComponent(k)).join(',') });
      const ts = Math.floor(this.now());
      for (const [app, key] of part) { const px = Number(p && p[key]); if (px > 0) this.emit('tick', { symbol: app, price: px, vol: 0, ts }); }
    } catch (e) {
      if (e.status === 400 && part.length > 1) { const h = part.length >> 1; await this.fetchLtp(part.slice(0, h)); await this.fetchLtp(part.slice(h)); } // find the symbol Groww rejects
      else if (e.status === 400) this.bad.add(part[0][0]);
      else throw e;
    }
  }
  // The price feed carries no volume, so one stock at a time we read Groww's day volume and pass on the increase.
  async loopVolume() {
    if (!this.running) return; let delay = 3000;
    try {
      const list = [...this.wanted.keys()].filter((s) => !this.bad.has(s) && !this.lookup(s).idx);
      if (isMarketOpen(this.now()) && list.length && this.vFail < 5) {
        delay = Math.min(10000, Math.max(1500, Math.floor(30000 / list.length)));
        await this.sampleVolume(list[this.vi++ % list.length]);
      }
    } catch (e) { if (e.status === 429) delay = 15000; else if (e.auth) this.problem(e); else this.vFail++; }
    if (this.running) this.vTimer = setTimeout(() => this.loopVolume(), delay);
  }
  async sampleVolume(app) {
    const ins = this.lookup(app); if (!ins) return;
    const p = await this.call(this.lq, '/v1/live-data/quote', { params: qs({ exchange: 'NSE', segment: 'CASH', trading_symbol: ins.symbol }) });
    const cum = Number(p && p.volume), px = Number(p && p.last_price), prev = this.cum.get(app);
    if (!(cum >= 0) || !(px > 0)) return;
    this.cum.set(app, cum); this.vFail = 0;
    this.emit('tick', { symbol: app, price: px, vol: prev != null && cum >= prev ? cum - prev : 0, ts: Math.floor(this.now()) });
  }
}
module.exports = { GrowwProvider, totp, base32, checksum, parseCsvLine, parseTs, aggregate, tokenExpiry };
