// Run with: xvfb-run -a npx electron --no-sandbox test/smoke-groww.js
// Launches the real app with a fake Groww server (global fetch is replaced), then drives the real UI and IPC.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
const dir = (process.env.OPENTICK_USERDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-g-')));
process.env.OPENTICK_PROVIDER = 'yahoo';
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const CSV = ['exchange,exchange_token,trading_symbol,groww_symbol,name,instrument_type,segment,series',
  ...['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK'].map((s, i) => `NSE,${i},${s},NSE-${s},${s} Ltd,EQ,CASH,EQ`), 'NSE,9,NIFTY,NSE-NIFTY,Nifty 50,IDX,CASH,', 'NSE,10,BANKNIFTY,NSE-BANKNIFTY,Nifty Bank,IDX,CASH,'].join('\n');
const IST = 19800, ist = (t) => new Date((t + IST) * 1000).toISOString().slice(0, 19);
function candles(url) {
  const q = new URL(url).searchParams, iv = q.get('candle_interval'), seed = [...q.get('groww_symbol')].reduce((a, c) => a + c.charCodeAt(0), 0);
  let day = Math.floor((Date.now() / 1000 + IST) / 86400) * 86400 - IST - 86400; const out = []; let p = 100 + (seed % 900), k = seed;
  const rnd = () => ((k = (k * 1664525 + 1013904223) >>> 0) / 4294967296);
  const days = []; while (days.length < (iv === '1day' ? 400 : 6)) { const wd = new Date((day + IST) * 1000).getUTCDay(); if (wd && wd < 6) days.unshift(day); day -= 86400; }
  for (const d of days) for (let i = 0; i < (iv === '1day' ? 1 : 25); i++) {
    const t = iv === '1day' ? d : d + 33300 + i * 900, o = p, c = o * (1 + 0.0004 + (rnd() - 0.5) * 0.01); p = c;
    out.push([ist(t), +o.toFixed(2), +(Math.max(o, c) * 1.002).toFixed(2), +(Math.min(o, c) * 0.998).toFixed(2), +c.toFixed(2), 1000 + Math.round(rnd() * 500), null]);
  }
  return out;
}
const calls = [];
global.fetch = async (url, init = {}) => {
  const u = String(url), body = init.body ? JSON.parse(init.body) : null; calls.push({ u, body, auth: (init.headers || {}).Authorization });
  const ok = (b) => ({ ok: true, status: 200, json: async () => b, text: async () => (typeof b === 'string' ? b : JSON.stringify(b)) });
  if (u.endsWith('instrument.csv')) return ok(CSV);
  if (u.includes('/token/api/access')) return ok({ token: 'FAKE_ACCESS_TOKEN', expiry: '2099-01-01T06:00:00' });
  if (u.includes('/historical/candles')) return ok({ status: 'SUCCESS', payload: { candles: candles(u) } });
  if (u.includes('/live-data/ltp')) return ok({ status: 'SUCCESS', payload: Object.fromEntries(decodeURIComponent(u.split('exchange_symbols=')[1]).split(',').map((s) => [s, 123.45])) });
  if (u.includes('/live-data/quote')) return ok({ status: 'SUCCESS', payload: { volume: 5000, last_price: 123.45 } });
  return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
};
require('../main.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), errors = [];
app.on('browser-window-created', (_e, w) => w.webContents.on('console-message', (_ev, lv, msg) => { if (lv >= 2) errors.push(msg); }));
app.whenReady().then(async () => {
  await wait(2500); const w = BrowserWindow.getAllWindows()[0], js = (s) => w.webContents.executeJavaScript(s); w.setSize(1500, 940);
  const shot = async (n) => fs.writeFileSync(path.join(process.env.SHOTS || '/tmp', n + '.png'), (await w.webContents.capturePage()).toPNG());
  const r = {};
  await js(`document.querySelector('#tabs [data-t="settings"]').click()`); await wait(500);
  r.radios = await js(`[...document.querySelectorAll('[name=prov]')].map(x=>x.value).join(',')`);
  await js(`document.querySelector('[name=prov][value=groww]').click()`); await wait(1200); // the real radio button, as a person would
  r.beforeLogin = await js(`(async()=>{const s=await window.api.state();return {provider:s.provider,status:s.status.state,msg:s.status.message}})()`);
  r.boxVisible = await js(`!document.getElementById('growwBox').hidden`);
  await shot('g1-setup');
  // fill the form like a person would and press the buttons
  await js(`(()=>{const s=(id,v)=>{const e=document.getElementById(id);e.value=v;};s('gKey','MY_TOTP_TOKEN');s('gSec','${SECRET}');document.getElementById('gLogin').click()})()`); await wait(6000);
  r.afterLogin = await js(`(async()=>{const s=await window.api.state();return {status:s.status.state,msg:s.status.message,loggedIn:s.groww.loggedIn,method:s.groww.method,hasKey:s.groww.hasKey,hasSecret:s.groww.hasSecret}})()`);
  r.rows = await js(`(async()=>{const t=await window.api.tick();return t.rows.map(x=>x.symbol+':'+(x.last?'price':'-')+':'+(x.bias?x.bias.label:'-')+(x.error?':ERR='+x.error.slice(0,40):'')).join(' | ')})()`);
  const tok = calls.find((c) => c.u.includes('/token/api/access'));
  r.tokenCall = { auth: tok && tok.auth, key_type: tok && tok.body.key_type, totpIs6Digits: !!(tok && /^\d{6}$/.test(tok.body.totp)) };
  r.laterCallsUseToken = calls.filter((c) => c.u.includes('/historical/')).every((c) => c.auth === 'Bearer FAKE_ACCESS_TOKEN');
  await js(`document.querySelector('#tfs [data-tf="1h"]').click()`); await wait(4000);
  r.chart1h = await js(`getComputedStyle(document.getElementById('chartMsg')).display`);
  await shot('g2-chart-1h');
  await js(`document.querySelector('#tabs [data-t="settings"]').click()`); await wait(500); await shot('g3-settings-loggedin');
  const f = path.join(dir, 'opentick-india.json'); const raw = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  r.secretsNotInPlainText = !raw.includes('FAKE_ACCESS_TOKEN') && !raw.includes(SECRET) && !raw.includes('MY_TOTP_TOKEN');
  r.errors = errors.slice(0, 6);
  console.log('SMOKE_RESULT ' + JSON.stringify(r, null, 1)); app.exit(0);
});
setTimeout(() => { console.log('SMOKE_TIMEOUT', JSON.stringify(errors)); app.exit(2); }, 90000);
