'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { Hub } = require('../src/hub');
const { rng } = require('./helpers');
const MON = Date.UTC(2026, 11, 21, 3, 45) / 1000; // Mon 21 Dec 2026, 09:15 IST
const mem = () => { const d = {}; return { get: (k, def) => (d[k] === undefined ? def : JSON.parse(JSON.stringify(d[k]))), set: (k, v) => { d[k] = v; } }; };
// 15m candles for the 4 previous trading days plus today up to `lastStart`, flat noise around 100
function bars15(lastStart, jump) {
  const out = [], r = rng(5); let p = 100;
  const days = [-4, -3, -2, -1, 0].map((d) => MON + d * 86400).filter((t) => ![0, 6].includes(new Date((t + 19800) * 1000).getUTCDay()));
  for (const day of days) for (let k = 0; k < 25; k++) {
    const t = day + k * 900; if (t > lastStart) break;
    const o = p, c = 100 + (r() - 0.5) * 0.6 + (jump && t === lastStart ? jump : 0);
    out.push({ t, o, h: Math.max(o, c) + 0.1, l: Math.min(o, c) - 0.1, c, v: 1000 }); p = c;
  }
  return out;
}
class FakeStream extends EventEmitter {
  constructor() { super(); this.mode = 'stream'; this.syms = []; }
  async history(sym, tf) { return tf === '15m' ? bars15(MON + 2 * 900) : bars15(MON + 2 * 900).filter((_, i) => i % 25 === 0).map((b, i) => ({ ...b, t: MON - 400 * 86400 + i * 86400 })); }
  setSymbols(s) { this.syms = s; } stop() {}
}

test('live feed: candle-close and price alerts fire once, history never alerts', async () => {
  let clock = MON + 3600 + 60; // 10:16... use 10:01 below
  clock = MON + 2700 + 60;     // 10:01 IST, the 10:00 candle is forming
  const hub = new Hub(mem(), { now: () => clock }), prov = new FakeStream(), alerts = [];
  hub.on('alert', (a) => alerts.push(a));
  hub.setProvider(prov); await hub.ensure('RELIANCE', '15m'); await hub.ensure('RELIANCE', '1d');
  hub.addRule({ type: 'rsi', symbol: 'RELIANCE', tf: '15m', params: { level: 30, mode: 'below' } });
  hub.addRule({ type: 'price_cross', symbol: 'RELIANCE', params: { level: 95, mode: 'below' } });
  hub.addRule({ type: 'pct_move', symbol: '*', tf: '15m', params: { pct: 5 } });
  await new Promise((r) => setTimeout(r, 20));
  hub.evaluateAll(); assert.equal(alerts.length, 0, 'history must not raise alerts');
  prov.emit('tick', { symbol: 'RELIANCE', price: 100, vol: 10, ts: clock });
  clock += 120; prov.emit('tick', { symbol: 'RELIANCE', price: 91, vol: 10, ts: clock }); // -9%, crosses 95
  assert.equal(alerts.length, 1); assert.match(alerts[0].text, /crossed below 95/); assert.equal(alerts[0].tf, 'live');
  assert.equal(hub.rules.find((r) => r.type === 'price_cross').enabled, false, 'one-shot price alert disables itself');
  hub.evaluateAll(); assert.equal(alerts.length, 1, 'candle still forming: no candle alerts yet');
  clock = MON + 3600 + 5; hub.evaluateAll(); // 10:15:05, the 10:00 candle has closed
  const texts = alerts.map((a) => a.text).sort();
  assert.equal(alerts.length, 3, JSON.stringify(texts));
  assert.ok(alerts.some((a) => /RSI\(14\) fell below 30/.test(a.text)) && alerts.some((a) => /moved -/.test(a.text)));
  hub.evaluateAll(); hub.evaluateAll(); assert.equal(alerts.length, 3, 'no duplicates');
  prov.emit('tick', { symbol: 'RELIANCE', price: 50, vol: 1, ts: MON - 7200 }); // 07:15 IST, ignored
  assert.equal(hub.series.get('RELIANCE|15m').bars.at(-1).c, 91);
  assert.equal(hub.log.length, 3);
});

test('watchlist rows, chart payload, insight and rule backtest', async () => {
  const hub = new Hub(mem(), { now: () => MON + 2760 }), prov = new FakeStream(); hub.setProvider(prov);
  await new Promise((r) => setTimeout(r, 50));
  const rows = hub.watchRows(); assert.equal(rows.length, 7); assert.ok(rows[0].last > 0);
  const ch = await hub.chart('TCS', '15m');
  assert.ok(ch.bars.length > 0 && ch.bars.length <= 1500 && !ch.ind, 'chart sends candles only; the screen computes indicators');
  const row = hub.watchRows().find((r) => r.last != null); assert.ok(Math.abs(row.chgAbs - (row.last - row.prev)) < 1e-9 && Math.abs(row.chg - (row.chgAbs / row.prev) * 100) < 1e-9, 'rows carry change and change %');
  assert.ok(Array.isArray(ch.markers) && Array.isArray(ch.levels));
  const ins = await hub.insight('TCS', '15m'); assert.ok(ins.bias && Array.isArray(ins.stats));
  const st = await hub.ruleStats({ type: 'ema_cross', tf: '15m', params: { fast: 5, slow: 20 } }, 'TCS'); assert.ok(st.bars > 50);
  assert.equal((await hub.ruleStats({ type: 'price_cross', tf: '15m', params: {} }, 'TCS')).unsupported, true);
  assert.throws(() => hub.addRule({ type: 'ema_cross', symbol: 'TCS', tf: '15m', params: { fast: 50, slow: 20 } }), /Fast EMA/);
  assert.throws(() => hub.addRule({ type: 'price_cross', symbol: '*', params: { level: 5 } }), /one specific/);
  assert.throws(() => hub.addRule({ type: 'rsi', symbol: 'NOTINLIST', tf: '15m', params: {} }), /watchlist/);
  hub.addRule({ type: 'rsi', symbol: 'TCS', tf: '15m', params: {} }); hub.removeSymbol('TCS');
  assert.equal(hub.watch.some((w) => w.symbol === 'TCS'), false, 'gone from My Watchlist');
  assert.equal(hub.rules.length, 1, 'TCS is still in the IT sector list, so its alert stays');
  assert.ok(hub.monitored().includes('TCS'), 'a stock with its own alert stays monitored');
  hub.setView('IT & Software', 'All'); hub.removeSymbol('TCS');
  assert.equal(hub.rules.length, 0, 'removed from every list: its alerts go too');
  hub.stop();
});

test('sector lists: seeded per sector with cap tiers, only the visible list is tracked', async () => {
  const store = mem(), hub = new Hub(store, { now: () => MON + 2760 }), prov = new FakeStream(); hub.setProvider(prov);
  const info = hub.listInfo(), names = info.map((l) => l.name);
  assert.equal(names[0], 'My Watchlist'); assert.ok(names.includes('Banks') && names.includes('IT & Software'));
  assert.ok(info.reduce((n, l) => n + l.count, 0) > 900, 'about 950 stocks seeded');
  assert.deepEqual(info.find((l) => l.name === 'Banks').tiers.map((t) => t.tier).slice(0, 3), ['Large', 'Mid', 'Small']);
  hub.setView('Banks', 'Large'); await new Promise((r) => setTimeout(r, 50));
  const rows = hub.watchRows(); assert.ok(rows.length > 3 && rows.every((r) => r.tier === 'Large'));
  assert.ok(rows.some((r) => r.symbol === 'HDFCBANK'));
  assert.deepEqual(prov.syms.sort(), hub.monitored().sort(), 'stream subscribes to the visible list only');
  assert.ok(prov.syms.length < 20, 'not the whole universe');
  hub.setView('Banks', 'Nonexistent'); assert.equal(hub.view.tier, 'All', 'unknown tier falls back to All');
  assert.throws(() => hub.setView('No such sector', 'All'), /Unknown list/);
  hub.setView('Banks', 'Mid'); hub.addSymbol({ symbol: 'NEWBANK', name: 'New Bank' });
  assert.equal(hub.lists.Banks.find((w) => w.symbol === 'NEWBANK').tier, 'Mid', 'added stock takes the tier you are viewing');
  const saved = store.get('lists'); assert.ok(saved.Banks.some((w) => w.symbol === 'NEWBANK'), 'edits are persisted');
  hub.resetLists(); assert.equal(hub.lists.Banks.some((w) => w.symbol === 'NEWBANK'), false);
  assert.equal(hub.lists['My Watchlist'].length, 7, 'reset keeps My Watchlist');
  hub.stop();
});

test('upgrade: an existing saved watchlist becomes My Watchlist', () => {
  const store = mem(); store.set('watch', [{ symbol: 'ITC', name: 'ITC' }]);
  const hub = new Hub(store); assert.deepEqual(hub.watch.map((w) => w.symbol), ['ITC']); hub.stop();
});

test('delayed (polled) feed: a candle only counts as closed once a later candle exists', async () => {
  let clock = MON + 2700 + 30; const data = bars15(MON + 2 * 900, 3.5); // 09:45 candle jumped ~+3.5% and is still forming
  const prov = { mode: 'poll', async history(sym, tf) { return tf === '15m' ? data.map((b) => ({ ...b })) : data.filter((_, i) => i % 25 === 0).map((b, i) => ({ ...b, t: MON - 400 * 86400 + i * 86400 })); }, stop() {} };
  const hub = new Hub(mem(), { now: () => clock, pollMs: 1e9 }), alerts = []; hub.on('alert', (a) => alerts.push(a));
  hub.setProvider(prov); await hub.ensure('INFY', '15m'); await hub.ensure('INFY', '1d');
  hub.addRule({ type: 'pct_move', symbol: 'INFY', tf: '15m', params: { pct: 3 } });
  await hub.pollOnce(prov); assert.equal(alerts.length, 0, 'forming candle must not alert');
  const last = data.at(-1); data.push({ t: last.t + 900, o: last.c, h: last.c + 0.1, l: last.c - 0.1, c: last.c, v: 10 });
  clock = MON + 3600 + 30; await hub.pollOnce(prov);
  assert.equal(alerts.length, 1, 'alerts after the next candle appears'); assert.match(alerts[0].text, /\+3\./);
  await hub.pollOnce(prov); assert.equal(alerts.length, 1); hub.stop();
});

test('weekly, monthly, quarterly and yearly charts, scanners and compare symbols', async () => {
  const { DemoProvider } = require('../src/providers/demo');
  const hub = new Hub(mem()); hub.setProvider(new DemoProvider());
  for (const tf of ['W', 'M', 'Q', 'Y']) { const ch = await hub.chart('TCS', tf); assert.ok(!ch.error && ch.bars.length >= 8, tf); for (let i = 1; i < ch.bars.length; i++) assert.ok(ch.bars[i].t > ch.bars[i - 1].t, tf + ' ascending'); }
  assert.ok((await hub.chart('TCS', 'W')).bars.length > (await hub.chart('TCS', 'M')).bars.length);
  const ins = await hub.insight('TCS', 'W'); assert.ok(ins.bias);
  hub.setScope('view'); hub.setView('My Watchlist', 'All');
  for (const id of ['confluence', 'cross', 'rsi', 'high52', 'macd', 'supertrend', 'volume', 'squeeze', 'adx', 'gap']) { hub.setScanner(id); await hub.scan(); const su = hub.setups(); assert.equal(su.scanner, id); assert.ok(su.progress.total === 7 && su.progress.done === 7, id); for (const it of [...su.bull, ...su.bear]) assert.ok(it.symbol && Math.sign(it.composite) === it.dir, id); }
  assert.equal(hub.setups().scanners.length, 10);
  assert.throws(() => hub.setScanner('nope'), /Unknown scanner/);
  hub.setCompare(['INFY', 'bad symbol!', 'WIPRO']); assert.deepEqual([...hub.extra].sort(), ['INFY', 'WIPRO']); assert.ok(hub.monitored().includes('INFY'));
  hub.stop();
});

test('saveList stores a named shortlist and rejects bad input', () => {
  const hub = new Hub(mem());
  assert.equal(hub.saveList('Compounder candidates', [{ symbol: 'SYRMA', name: 'Syrma' }, { symbol: 'SYRMA' }, { symbol: 'bad symbol!' }, { symbol: 'NETWEB' }]), 2);
  assert.deepEqual(hub.lists['Compounder candidates'].map((w) => w.symbol), ['SYRMA', 'NETWEB']);
  assert.ok(hub.listInfo().some((l) => l.name === 'Compounder candidates' && l.count === 2));
  assert.throws(() => hub.saveList('My Watchlist', [{ symbol: 'TCS' }]), /different list name/); assert.throws(() => hub.saveList('x', []), /Nothing to save/);
  hub.setView('Compounder candidates', 'All'); assert.equal(hub.watch.length, 2); hub.stop();
});
