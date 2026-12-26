'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { parseChart, ysym, YahooProvider } = require('../src/providers/yahoo');
const { KiteProvider, tokenExpiry, istString } = require('../src/providers/kite');
const { DemoProvider } = require('../src/providers/demo');
const { Hub } = require('../src/hub');
const IST = 19800;

test('yahoo: parses the chart payload, skips gaps, normalises daily bars', () => {
  const day = Date.UTC(2026, 11, 18, 3, 45) / 1000; // 09:15 IST Fri 18 Dec
  const json = { chart: { result: [{ timestamp: [day, day + 86400, day + 172800], indicators: { quote: [{ open: [10, null, 12], high: [11, null, 13], low: [9, null, 11], close: [10.5, null, 12.5], volume: [100, null, null] }] } }] } };
  const bars = parseChart(json, '1d');
  assert.equal(bars.length, 2); assert.equal(bars[0].t, Math.floor((day + IST) / 86400) * 86400 - IST);
  assert.equal(bars[1].v, 0); assert.deepEqual(parseChart({ chart: { result: null } }, '1d'), []);
  assert.equal(ysym('NIFTY 50'), '^NSEI'); assert.equal(ysym('M&M'), 'M%26M.NS'); assert.equal(ysym('RELIANCE'), 'RELIANCE.NS');
});
test('yahoo: builds the right URL, surfaces errors, searches NSE only', async () => {
  const urls = [];
  const f = async (u) => { urls.push(u); if (u.includes('/v1/finance/search')) return { ok: true, json: async () => ({ quotes: [{ symbol: 'TATAMOTORS.NS', shortname: 'TATA MOTORS' }, { symbol: 'TTM', shortname: 'US listing' }] }) };
    if (u.includes('BAD')) return { ok: false, status: 429, json: async () => ({}) };
    return { ok: true, json: async () => ({ chart: { result: [{ timestamp: [Date.UTC(2026, 11, 18, 3, 45) / 1000], indicators: { quote: [{ open: [1], high: [2], low: [1], close: [2], volume: [5] }] } }] } }) }; };
  const y = new YahooProvider(f);
  assert.equal((await y.history('INFY', '15m')).length, 1); assert.match(urls[0], /INFY\.NS\?interval=15m&range=60d/);
  await y.history('INFY', '1d', { recent: true }); assert.match(urls[1], /interval=1d&range=1mo/);
  await assert.rejects(y.history('BAD', '1d'), /429/);
  assert.deepEqual((await y.search('tata')).map((x) => x.symbol), ['TATAMOTORS']);
});
test('kite: login, instruments, historical mapping, ticks and subscriptions (fake library)', async () => {
  const calls = []; let ticker;
  class KC { constructor(o) { this.o = o; } getLoginURL() { return 'https://kite.zerodha.com/connect/login?v=3&api_key=' + this.o.api_key; }
    async generateSession(rt, sec) { calls.push(['session', rt, sec]); return { access_token: 'TOK' }; } setAccessToken(t) { calls.push(['tok', t]); } async getProfile() { return {}; }
    async getInstruments(ex) { calls.push(['instr', ex]); return [{ instrument_token: '738561', tradingsymbol: 'RELIANCE', name: 'RELIANCE INDUSTRIES', segment: 'NSE', instrument_type: 'EQ' }, { instrument_token: '256265', tradingsymbol: 'NIFTY 50', name: 'NIFTY 50', segment: 'INDICES', instrument_type: 'EQ' }, { instrument_token: '1', tradingsymbol: 'JUNK', segment: 'NSE', instrument_type: 'BE' }]; }
    async getHistoricalData(tok, iv, from, to) { calls.push(['hist', tok, iv, from, to]); return [{ date: new Date('2026-12-18T09:15:00+05:30'), open: 10, high: 12, low: 9, close: 11, volume: 500 }, { date: new Date('2026-12-18T09:30:00+05:30'), open: 11, high: 13, low: 10, close: 12, volume: 400 }]; } }
  class KT extends EventEmitter { constructor(o) { super(); ticker = this; this.o = o; this.modeQuote = 'quote'; this.on = (e, cb) => EventEmitter.prototype.on.call(this, e, cb); this.sent = []; this.isUp = false; }
    autoReconnect() {} connect() { this.isUp = true; this.emit('connect'); } connected() { return this.isUp; } subscribe(t) { this.sent.push(['sub', t]); } unsubscribe(t) { this.sent.push(['unsub', t]); } setMode(m, t) { this.sent.push(['mode', m, t]); } disconnect() { this.isUp = false; } }
  const k = new KiteProvider('KEY', { KiteConnect: KC, KiteTicker: KT });
  assert.match(k.loginUrl(), /api_key=KEY/); assert.equal(await k.login('RT', 'SEC'), 'TOK'); assert.deepEqual(calls[0], ['session', 'RT', 'SEC']);
  await k.loadInstruments(); assert.equal(k.bySym.size, 2); assert.equal((await k.search('rel'))[0].symbol, 'RELIANCE');
  const bars = await k.history('RELIANCE', '15m'); assert.equal(bars.length, 2); assert.equal(bars[0].t, Date.UTC(2026, 11, 18, 3, 45) / 1000);
  const h = calls.find((c) => c[0] === 'hist'); assert.equal(h[1], 738561); assert.equal(h[2], '15minute'); assert.match(h[3], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  await assert.rejects(k.history('NOPE', '1d'), /not an NSE symbol/);
  k.setSymbols(['RELIANCE', 'NIFTY 50']); k.start(); assert.deepEqual(ticker.sent[0], ['sub', [738561, 256265]]);
  k.setSymbols(['NIFTY 50']); assert.deepEqual(ticker.sent.at(-1), ['unsub', [738561]]);
  const got = []; k.on('tick', (t) => got.push(t)); const ts = new Date('2026-12-21T10:00:00+05:30');
  ticker.emit('ticks', [{ instrument_token: 738561, last_price: 100, volume_traded: 1000, exchange_timestamp: ts }, { instrument_token: 738561, last_price: 101, volume_traded: 1250, exchange_timestamp: ts }, { instrument_token: 999, last_price: 5 }]);
  assert.deepEqual(got.map((g) => [g.symbol, g.price, g.vol]), [['RELIANCE', 100, 0], ['RELIANCE', 101, 250]]); assert.equal(got[0].ts, Math.floor(ts.getTime() / 1000));
});
test('kite: token expiry and IST date string', () => {
  assert.equal(new Date(tokenExpiry(Date.UTC(2026, 11, 21, 5, 0) / 1000) * 1000).toISOString(), '2026-12-22T00:30:00.000Z'); // issued 10:30 IST -> expires 06:00 IST next day
  assert.equal(new Date(tokenExpiry(Date.UTC(2026, 11, 21, 0, 0) / 1000) * 1000).toISOString(), '2026-12-21T00:30:00.000Z'); // issued 05:30 IST -> same morning 06:00
  assert.equal(istString(new Date(Date.UTC(2026, 11, 21, 4, 30))), '2026-12-21 10:00:00');
});
test('demo provider works end to end with the hub', async () => {
  const mem = () => { const d = {}; return { get: (k, def) => (d[k] === undefined ? def : JSON.parse(JSON.stringify(d[k]))), set: (k, v) => { d[k] = v; } }; };
  const hub = new Hub(mem()); hub.setProvider(new DemoProvider()); await new Promise((r) => setTimeout(r, 1500));
  const rows = hub.watchRows(); assert.ok(rows.every((r) => r.last > 0 && r.bias), 'every row has a price and bias');
  for (const tf of ['5m', '15m', '1h', '1d']) { const c = await hub.chart('RELIANCE', tf); assert.ok(c.bars.length > 50, tf); }
  hub.stop();
});
