'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { GrowwProvider, totp, checksum, parseCsvLine, parseTs, aggregate, tokenExpiry } = require('../src/providers/groww');
const { Hub } = require('../src/hub');
const { walk } = require('./helpers');
const MON_10 = Date.UTC(2026, 11, 21, 4, 30) / 1000; // Mon 21 Dec 2026, 10:00 IST (market open)
const SUN = Date.UTC(2026, 11, 20, 5, 0) / 1000;      // Sunday
const mem = () => { const d = {}; return { get: (k, def) => (d[k] === undefined ? def : JSON.parse(JSON.stringify(d[k]))), set: (k, v) => { d[k] = v; } }; };
const CSV = `exchange,exchange_token,trading_symbol,groww_symbol,name,instrument_type,segment,series,isin,underlying_symbol,underlying_exchange_token,expiry_date,strike_price,lot_size,tick_size,freeze_quantity,is_reserved,buy_allowed,sell_allowed
NSE,2885,RELIANCE,NSE-RELIANCE,Reliance Industries Ltd,EQ,CASH,EQ,INE002A01018,,,,,1,0.1,,0,1,1
NSE,11536,TCS,NSE-TCS,Tata Consultancy Services,EQ,CASH,EQ,INE467B01029,,,,,1,0.05,,0,1,1
NSE,2031,M&M,NSE-M&M,"Mahindra & Mahindra, Ltd",EQ,CASH,EQ,INE101A01026,,,,,1,0.05,,0,1,1
NSE,26000,NIFTY,NSE-NIFTY,Nifty 50,IDX,CASH,,,,,,,,,,,,
NSE,26009,BANKNIFTY,NSE-BANKNIFTY,Nifty Bank,IDX,CASH,,,,,,,,,,,,
NSE,49445,BANKNIFTY25DEC27000PE,NSE-BANKNIFTY-24Dec25-27000-PE,,PE,FNO,,,BANKNIFTY,26009,2025-12-24,27000,35,0.05,601,1,1,1
BSE,500325,RELIANCE,BSE-RELIANCE,Reliance Industries,EQ,CASH,A,INE002A01018,,,,,1,0.05,,0,1,1
`;
const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
// fake fetch: routes is (url, init) => response; every call is recorded
function mkFetch(route) { const calls = []; const f = async (url, init = {}) => { calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null }); return route(url, init, calls); }; f.calls = calls; return f; }
const fmtIst = (t) => new Date((t + 19800) * 1000).toISOString().slice(0, 19);
const gCandle = (b) => [fmtIst(b.t), b.o, b.h, b.l, b.c, b.v, null];
async function loaded(route) { const f = mkFetch((u, i, c) => (u.endsWith('instrument.csv') ? res(CSV) : route(u, i, c))); const p = new GrowwProvider(f, () => MON_10); p.setToken('TOK'); await p.loadInstruments(); p.hq = (t) => t(); p.lq = (t) => t(); return { p, f }; }

test('totp matches the RFC 6238 test vectors, and the approval checksum is SHA-256(secret + timestamp)', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // ASCII "12345678901234567890"
  assert.equal(totp(secret, 59, 8), '94287082'); assert.equal(totp(secret, 1111111109, 8), '07081804');
  assert.equal(totp(secret, 1234567890, 8), '89005924'); assert.equal(totp(secret, 2000000000, 8), '69279037');
  assert.equal(totp(secret, 59), '287082'); assert.equal(totp('gezd gnbv-gy3t qojq gezd gnbv gy3t qojq', 59), '287082', 'spaces, dashes and lower case are fine');
  assert.throws(() => totp('not*base32', 1), /not valid/);
  assert.equal(checksum('secret', '1719830400'), '88a2717290e5a55d3180bc94e5a9258ae7df766924a6fc2f1c5cbd6e6804930a'); // sha256 of "secret1719830400", computed independently
});
test('csv line and timestamp parsing', () => {
  assert.deepEqual(parseCsvLine('a,"b, c",d,"e ""q"""'), ['a', 'b, c', 'd', 'e "q"']);
  assert.equal(parseTs('2026-12-18T09:15:00'), Date.UTC(2026, 11, 18, 3, 45) / 1000);
  assert.equal(parseTs(1766029500000), 1766029500); assert.equal(parseTs(1766029500), 1766029500); assert.ok(Number.isNaN(parseTs('garbage')));
});
test('login: totp, approval and pasted-token flows call Groww correctly', async () => {
  const f = mkFetch((u) => (u.includes('/token/api/access') ? res({ token: 'ACCESS', expiry: '2026-12-22T06:00:00' }) : res({ status: 'SUCCESS', payload: { NSE_RELIANCE: 2900 } })));
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  let p = new GrowwProvider(f, () => 59); p.hq = p.lq = (t) => t();
  assert.equal(await p.login({ method: 'totp', apiKey: 'KEY', secret }), 'ACCESS');
  const t1 = f.calls[0]; assert.equal(t1.url, 'https://api.groww.in/v1/token/api/access'); assert.equal(t1.init.method, 'POST');
  assert.equal(t1.init.headers.Authorization, 'Bearer KEY'); assert.deepEqual(t1.body, { key_type: 'totp', totp: '287082' });
  assert.equal(f.calls[1].init.headers.Authorization, 'Bearer ACCESS', 'later calls use the access token'); assert.equal(f.calls[1].init.headers['X-API-VERSION'], '1.0'); assert.match(f.calls[1].url, /live-data\/ltp/);
  f.calls.length = 0; p = new GrowwProvider(f, () => 1719830400); p.hq = p.lq = (t) => t();
  await p.login({ method: 'approval', apiKey: 'KEY', secret: 'secret' });
  assert.deepEqual(f.calls[0].body, { key_type: 'approval', checksum: checksum('secret', '1719830400'), timestamp: '1719830400' });
  f.calls.length = 0; p = new GrowwProvider(f, () => 1); p.hq = p.lq = (t) => t();
  assert.equal(await p.login({ method: 'token', token: ' PASTED ' }), 'PASTED'); assert.equal(f.calls.length, 1, 'pasted token: only the check call'); assert.equal(f.calls[0].init.headers.Authorization, 'Bearer PASTED');
  await assert.rejects(p.login({ method: 'totp', apiKey: '', secret: '' }), /both the API key and the secret/);
  await assert.rejects(p.login({ method: 'token', token: '' }), /Enter the access token/);
});
test('errors are explained: expired login, missing subscription, rate limit, approval hint', async () => {
  const mk = (status, body) => { const p = new GrowwProvider(mkFetch(() => res(body, status)), () => 1); p.hq = p.lq = (t) => t(); p.setToken('T'); return p; };
  await assert.rejects(mk(401, {}).check(), (e) => e.auth && /Log in again/.test(e.message));
  await assert.rejects(mk(403, {}).check(), (e) => e.forbidden && /subscription/.test(e.message));
  await assert.rejects(mk(429, {}).check(), /rate limit/);
  await assert.rejects(mk(400, { status: 'FAILURE', error: { code: 'GA001', message: 'Invalid trading symbol.' } }).check(), /Invalid trading symbol/);
  await assert.rejects(mk(400, { status: 'FAILURE', error: { message: 'not approved' } }).login({ method: 'approval', apiKey: 'K', secret: 'S' }), /Approve/);
});
test('instruments: NSE cash equities and indices only, names with commas, aliases', async () => {
  const { p } = await loaded(() => res({}));
  assert.deepEqual([...p.bySym.keys()].sort(), ['BANKNIFTY', 'M&M', 'NIFTY', 'RELIANCE', 'TCS']);
  assert.equal(p.bySym.get('M&M').name, 'Mahindra & Mahindra, Ltd');
  assert.equal(p.lookup('NIFTY 50').symbol, 'NIFTY'); assert.equal(p.lookup('NIFTY BANK').symbol, 'BANKNIFTY'); assert.equal(p.lookup('Nifty 50').symbol, 'NIFTY'); assert.equal(p.lookup('NOPE'), undefined);
  assert.deepEqual((await p.search('rel')).map((x) => x.symbol), ['RELIANCE']); assert.equal((await p.search('tata'))[0].symbol, 'TCS', 'matches on the company name too');
  const bad = new GrowwProvider(mkFetch(() => res('a,b\n1,2')), () => 1); assert.throws(() => bad.parseInstruments('a,b\n1,2'), /unexpected format/);
});
test('history: request shape, Groww per-request day limits, IST times, daily normalisation', async () => {
  const bars = walk(6, { seed: 4 }); // 6 daily bars
  const { p, f } = await loaded((u) => res({ status: 'SUCCESS', payload: { candles: bars.map(gCandle) } }));
  f.calls.length = 0;
  const d = await p.history('RELIANCE', '1d');
  const hist = f.calls.filter((c) => c.url.includes('/historical/candles')); assert.equal(hist.length, 3, '540 days in 180-day pieces');
  assert.match(hist[0].url, /exchange=NSE&segment=CASH&groww_symbol=NSE-RELIANCE&start_time=\d{4}-\d\d-\d\d%20\d\d%3A\d\d%3A\d\d&end_time=.*&candle_interval=1day/);
  assert.equal(d.length, 6); assert.equal(d[0].t, Math.floor((bars[0].t + 19800) / 86400) * 86400 - 19800, 'daily bars sit at IST midnight');
  f.calls.length = 0; await p.history('RELIANCE', '15m'); assert.equal(f.calls.length, 1); assert.match(f.calls[0].url, /candle_interval=15minute/);
  f.calls.length = 0; await p.history('M&M', '5m', { recent: true }); assert.equal(f.calls.length, 1); assert.match(f.calls[0].url, /groww_symbol=NSE-M%26M&.*candle_interval=5minute/);
  f.calls.length = 0; await p.history('NIFTY 50', '1d', { recent: true }); assert.match(f.calls[0].url, /groww_symbol=NSE-NIFTY&/);
  await assert.rejects(p.history('NOPE', '1d'), /not found on Groww/);
});
test('history: 30m and 1h candles are built from 15m candles anchored at 09:15', async () => {
  const day = Date.UTC(2026, 11, 18, 3, 45) / 1000; // 09:15 IST
  const q15 = Array.from({ length: 25 }, (_, i) => ({ t: day + i * 900, o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i, v: 10 }));
  const { p, f } = await loaded(() => res({ status: 'SUCCESS', payload: { candles: q15.map(gCandle) } }));
  f.calls.length = 0; const h = await p.history('TCS', '1h');
  assert.equal(f.calls.length, 3); assert.ok(f.calls.every((c) => /candle_interval=15minute/.test(c.url)), '1h is requested as 15minute candles');
  assert.equal(h.length, 7, '09:15, 10:15 ... 15:15'); assert.equal(h[0].t, day); assert.equal(h[1].t, day + 3600); assert.equal(h[6].t, day + 6 * 3600);
  assert.deepEqual([h[0].o, h[0].h, h[0].l, h[0].c, h[0].v], [100, 104, 99, 103.5, 40]); assert.equal(h[6].v, 10, 'last bucket is the single 15:15 candle');
  const m = await p.history('TCS', '30m'); assert.equal(m.length, 13); assert.equal(m[1].t, day + 1800);
  assert.equal(aggregate(q15, '1h').length, 7);
});
test('live prices: batch polling emits ticks under the app\'s own symbol names', async () => {
  const { p, f } = await loaded((u) => res({ status: 'SUCCESS', payload: { NSE_NIFTY: 26000.5, NSE_RELIANCE: 2900.25, NSE_TCS: 0 } }));
  const ticks = []; p.on('tick', (t) => ticks.push(t)); p.setSymbols(['NIFTY 50', 'RELIANCE', 'TCS', 'UNKNOWN']); assert.deepEqual([...p.wanted.values()], ['NSE_NIFTY', 'NSE_RELIANCE', 'NSE_TCS']);
  f.calls.length = 0; await p.pollPrices();
  assert.equal(f.calls.length, 1); assert.match(f.calls[0].url, /live-data\/ltp\?segment=CASH&exchange_symbols=NSE_NIFTY,NSE_RELIANCE,NSE_TCS$/);
  assert.deepEqual(ticks.map((t) => [t.symbol, t.price, t.vol, t.ts]), [['NIFTY 50', 26000.5, 0, MON_10], ['RELIANCE', 2900.25, 0, MON_10]], 'zero or missing prices are ignored');
});
test('live prices: more than 50 symbols are split, and a symbol Groww rejects is isolated', async () => {
  const { p, f } = await loaded((u) => {
    const syms = decodeURIComponent(u.split('exchange_symbols=')[1]).split(',');
    if (syms.includes('NSE_BAD')) return res({ status: 'FAILURE', error: { code: 'GA001', message: 'Invalid trading symbol.' } }, 400);
    return res({ status: 'SUCCESS', payload: Object.fromEntries(syms.map((s) => [s, 10])) });
  });
  for (let i = 0; i < 120; i++) p.bySym.set('S' + i, { symbol: 'S' + i, groww: 'NSE-S' + i, name: 'S' + i }); p.bySym.set('BAD', { symbol: 'BAD', groww: 'NSE-BAD', name: 'BAD' });
  const ticks = []; p.on('tick', (t) => ticks.push(t.symbol)); p.setSymbols([...Array.from({ length: 120 }, (_, i) => 'S' + i), 'BAD']);
  f.calls.length = 0; await p.pollPrices();
  assert.ok(p.bad.has('BAD')); assert.equal(ticks.length, 120, 'every good symbol still ticks'); assert.ok(!ticks.includes('BAD'));
  f.calls.length = 0; await p.pollPrices(); assert.equal(f.calls.length, 3, 'next cycle: 120 good symbols = 3 batches of at most 50'); assert.equal(ticks.length, 240);
});
test('volume: the quote endpoint\'s day volume is passed on as increases; indices are skipped', async () => {
  let vol = 1000;
  const { p, f } = await loaded((u) => res({ status: 'SUCCESS', payload: { volume: vol, last_price: 2901 } }));
  const ticks = []; p.on('tick', (t) => ticks.push(t)); p.setSymbols(['RELIANCE', 'NIFTY 50']);
  await p.sampleVolume('RELIANCE'); vol = 1600; await p.sampleVolume('RELIANCE'); vol = 100; await p.sampleVolume('RELIANCE'); // 100 = reset to a new day
  assert.deepEqual(ticks.map((t) => t.vol), [0, 600, 0]); assert.match(f.calls.at(-1).url, /live-data\/quote\?exchange=NSE&segment=CASH&trading_symbol=RELIANCE$/);
  f.calls.length = 0; p.start(); await new Promise((r) => setTimeout(r, 80)); p.stop();
  assert.ok(f.calls.some((c) => /ltp/.test(c.url)), 'start() polls prices'); assert.ok(f.calls.some((c) => /live-data\/quote/.test(c.url) && !/NIFTY/.test(c.url)), 'start() samples volume but never for an index');
});
test('no polling while the market is closed, and a bad login stops the feed and says so', async () => {
  const f = mkFetch(() => res({ status: 'SUCCESS', payload: {} })); const p = new GrowwProvider(f, () => SUN); p.bySym.set('TCS', { symbol: 'TCS', groww: 'NSE-TCS', name: 'TCS' }); p.setToken('T');
  p.setSymbols(['TCS']); p.start(); await new Promise((r) => setTimeout(r, 40)); p.stop(); assert.equal(f.calls.length, 0);
  const f2 = mkFetch(() => res({}, 401)), q = new GrowwProvider(f2, () => MON_10), seen = []; q.bySym.set('TCS', { symbol: 'TCS', groww: 'NSE-TCS', name: 'TCS' });
  q.hq = q.lq = (t) => t(); q.setToken('T'); q.setSymbols(['TCS']); q.on('status', (s, m) => seen.push([s, m])); let auth = 0; q.on('auth', () => auth++);
  q.start(); await new Promise((r) => setTimeout(r, 60)); assert.equal(auth, 1); assert.equal(q.running, false); assert.match(seen[0][1], /Log in again/); q.stop();
});
test('token expiry matches Kite: 06:00 IST the next morning', () => {
  assert.equal(new Date(tokenExpiry(Date.UTC(2026, 11, 21, 5, 0) / 1000) * 1000).toISOString(), '2026-12-22T00:30:00.000Z');
});
test('works end to end inside the hub (watchlist price, daily bias, aliases, unknown symbols)', async () => {
  const bars = walk(400, { drift: 0.003, vol: 0.006, seed: 9 });
  const { p } = await loaded((u) => (u.includes('/historical/candles') ? res({ status: 'SUCCESS', payload: { candles: bars.map(gCandle) } }) : res({ status: 'SUCCESS', payload: {} })));
  const hub = new Hub(mem(), { now: () => MON_10 }); hub.setProvider(p); await new Promise((r) => setTimeout(r, 1500));
  const rows = Object.fromEntries(hub.watchRows().map((r) => [r.symbol, r]));
  assert.ok(rows.RELIANCE.last > 0 && rows.RELIANCE.bias, 'stock row has a price and bias'); assert.ok(rows['NIFTY 50'].last > 0 && rows['NIFTY 50'].bias, 'NIFTY 50 resolves through the alias');
  assert.match(rows.HDFCBANK.error, /not found on Groww/, 'a symbol missing from Groww shows an error instead of breaking the list');
  assert.deepEqual([...p.wanted.keys()].sort(), ['NIFTY 50', 'NIFTY BANK', 'RELIANCE', 'TCS'], 'only symbols Groww knows are subscribed');
  const c = await hub.chart('RELIANCE', '1d'); assert.ok(c.bars.length > 300); hub.stop();
});
