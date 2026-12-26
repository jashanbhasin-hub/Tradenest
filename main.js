'use strict';
const { app, BrowserWindow, ipcMain, Notification, shell, safeStorage, powerSaveBlocker, Menu, Tray } = require('electron');
const path = require('path'), http = require('http');
if (process.env.OPENTICK_USERDATA) app.setPath('userData', process.env.OPENTICK_USERDATA);
else { // keep watchlists and settings saved under the old app name
  const old = ['OpenTick India', 'opentick-india', 'ChartMitra', 'chartmitra', 'BullDesk', 'bulldesk'].map((n) => path.join(app.getPath('appData'), n)).find((d) => require('fs').existsSync(d));
  if (old) app.setPath('userData', old);
}
const { Store } = require('./src/store'), { Hub } = require('./src/hub');
const { YahooProvider } = require('./src/providers/yahoo'), { KiteProvider, tokenExpiry } = require('./src/providers/kite'), { DemoProvider } = require('./src/providers/demo'), { GrowwProvider } = require('./src/providers/groww');
const N = require('./src/notify'), A = require('./src/core/alerts'), P = require('./src/core/patterns'), T = require('./src/core/time');

const PORT = 5678, REDIRECT = `http://127.0.0.1:${PORT}/callback`;
let win = null, store, hub, kiteServer = null, settings;
let status = { state: 'starting', message: 'Starting\u2026', feed: '' };
const mem = {}; // secrets that could not be saved to Windows encrypted storage stay in memory only

// ---- secrets: encrypted with Windows encrypted storage via Electron safeStorage ----
function keep(name, value) {
  mem[name] = value;
  settings.secrets = settings.secrets || {};
  if (value && safeStorage.isEncryptionAvailable()) settings.secrets[name] = safeStorage.encryptString(value).toString('base64'); else delete settings.secrets[name];
  saveSettings();
}
function reveal(name) {
  if (mem[name]) return mem[name];
  try { const b = (settings.secrets || {})[name]; return b ? (mem[name] = safeStorage.decryptString(Buffer.from(b, 'base64'))) : null; } catch (e) { return null; }
}
function saveSettings() { store.set('settings', settings); }
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };
function setStatus(state, message) { status = { ...status, state, message }; send('evt:status', status); }

// ---- data source ----
async function activate(kind) {
  settings.provider = kind; saveSettings(); status.feed = '';
  try {
    if (kind === 'demo') { hub.setProvider(new DemoProvider()); setStatus('ok', 'Demo data (simulated, not real prices)'); }
    else if (kind === 'kite') await activateKite();
    else if (kind === 'groww') await activateGroww();
    else { settings.provider = 'yahoo'; hub.setProvider(new YahooProvider()); setStatus('ok', 'Free data from Yahoo Finance (delayed, unofficial)'); }
  } catch (e) { setStatus('error', e.message); }
}
async function activateKite() {
  const k = settings.kite || {};
  if (!k.apiKey) { hub.setProvider(null); return setStatus('setup', 'Enter your Zerodha API key and secret in Settings'); }
  const tok = reveal('kiteToken');
  if (tok && k.tokenAt && Date.now() / 1000 < tokenExpiry(k.tokenAt)) {
    try { const p = new KiteProvider(k.apiKey); await p.restore(tok); await p.loadInstruments(); hub.setProvider(p); p.start(); return setStatus('ok', 'Zerodha connected (live)'); } catch (e) { /* token no longer valid: log in again */ }
  }
  hub.setProvider(null); setStatus('login', 'Log in to Zerodha to start live data');
}
const page = (m) => `<!doctype html><meta charset="utf-8"><title>TradeNest</title><body style="font:18px -apple-system,sans-serif;background:#ffffff;color:#1d1b34;text-align:center;padding-top:20vh">${m}</body>`;
async function kiteLogin() {
  const k = settings.kite || {}, secret = reveal('kiteSecret');
  if (!k.apiKey || !secret) throw new Error('Save your API key and secret first');
  if (kiteServer) { try { kiteServer.close(); } catch (e) {} }
  const srv = (kiteServer = http.createServer(async (req, res) => {
    const u = new URL(req.url, REDIRECT); if (u.pathname !== '/callback') { res.writeHead(404); return res.end(); }
    const rt = u.searchParams.get('request_token'), ok = u.searchParams.get('status') === 'success' && rt;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(ok ? 'Login complete. You can close this tab and return to TradeNest.' : 'Login failed or was cancelled. Return to TradeNest and try again.'));
    srv.close();
    if (!ok) return;
    try {
      const p = new KiteProvider(k.apiKey), tok = await p.login(rt, secret);
      keep('kiteToken', tok); settings.kite.tokenAt = Math.floor(Date.now() / 1000); saveSettings();
      await p.loadInstruments(); settings.provider = 'kite'; hub.setProvider(p); p.start(); setStatus('ok', 'Zerodha connected (live)');
    } catch (e) { setStatus('error', 'Zerodha login failed: ' + e.message); }
    send('evt:rules');
  }));
  await new Promise((resolve, reject) => { srv.once('error', (e) => reject(new Error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Close other apps using it and try again.` : e.message))); srv.listen(PORT, '127.0.0.1', resolve); });
  setTimeout(() => { try { srv.close(); } catch (e) {} }, 5 * 60 * 1000);
  shell.openExternal(new KiteProvider(k.apiKey).loginUrl());
}

// ---- Groww ----
// Login methods: 'totp' (the app makes the 6-digit code itself, so no daily step), 'approval' (API key + secret, approved on groww.in each day), 'token' (paste today's access token).
const growwMethod = () => ['totp', 'approval', 'token'].includes((settings.groww || {}).method) ? settings.groww.method : 'totp';
function useGroww(p) {
  p.on('auth', () => { setStatus('login', 'Groww session expired. Log in again (Settings).'); });
  settings.provider = 'groww'; hub.setProvider(p); p.start(); setStatus('ok', 'Groww connected (live)');
}
async function activateGroww() {
  const g = settings.groww || {}, method = growwMethod(), tok = reveal('growwToken');
  if (tok && g.tokenAt && Date.now() / 1000 < tokenExpiry(g.tokenAt)) { // today's token is still good
    try { const p = new GrowwProvider(); p.setToken(tok); await p.check(); await p.loadInstruments(); return useGroww(p); } catch (e) { /* expired or refused: log in again below */ }
  }
  if (method === 'totp' && reveal('growwKey') && reveal('growwSecret')) { try { return await growwLogin(); } catch (e) { /* fall through to the login prompt */ } }
  hub.setProvider(null);
  if (method === 'token' ? !tok : !reveal('growwKey')) return setStatus('setup', 'Enter your Groww details in Settings');
  setStatus('login', 'Log in to Groww to start live data');
}
async function growwLogin() {
  const g = settings.groww || {}, method = growwMethod(), p = new GrowwProvider();
  const tok = await p.login({ method, apiKey: reveal('growwKey'), secret: reveal('growwSecret'), token: method === 'token' ? reveal('growwToken') : null });
  keep('growwToken', tok); settings.groww = { ...g, method, tokenAt: Math.floor(Date.now() / 1000) }; saveSettings();
  await p.loadInstruments(); useGroww(p); send('evt:rules');
}

// ---- state for the window ----
const patternList = Object.entries(P.INFO).filter(([, v]) => v.dir !== 0).map(([id, v]) => ({ id, label: v.label }));
function full() {
  const tg = settings.telegram || {}, k = settings.kite || {}, g = settings.groww || {};
  return {
    provider: settings.provider, status, rows: hub.watchRows(), lists: hub.listInfo(), view: hub.view, rules: hub.rules.map((r) => ({ ...r, desc: A.describe(r) })), log: hub.log.slice(0, 100),
    types: A.TYPES, patterns: patternList, notify: settings.notify !== false, market: T.isMarketOpen(Date.now() / 1000),
    telegram: { enabled: !!tg.enabled, hasToken: !!reveal('tgToken'), chatId: tg.chatId || '' },
    kite: { apiKey: k.apiKey || '', hasSecret: !!reveal('kiteSecret'), redirect: REDIRECT, loggedIn: !!reveal('kiteToken') },
    groww: { method: growwMethod(), hasKey: !!reveal('growwKey'), hasSecret: !!reveal('growwSecret'), hasToken: !!reveal('growwToken'), loggedIn: !!reveal('growwToken') && !!g.tokenAt && Date.now() / 1000 < tokenExpiry(g.tokenAt) },
  };
}
const handlers = {
  state: () => full(),
  tick: () => ({ rows: hub.watchRows(), view: hub.view, setups: hub.setups(), status, market: T.isMarketOpen(Date.now() / 1000) }),
  search: async (q) => { if (!hub.provider) throw new Error('Connect a data source first (Settings tab)'); return String(q).trim().length ? hub.provider.search(String(q).trim()) : []; },
  setScope: (s) => hub.setScope(String(s)),
  setScanner: (s) => hub.setScanner(String(s)),
  setCompare: (l) => hub.setCompare(l),
  saveList: (n, items) => hub.saveList(n, items),
  swing: () => hub.swingView(),
  setFund: (s, f) => hub.setFund(String(s), f || {}),
  setView: (list, tier) => hub.setView(String(list), String(tier)),
  resetLists: () => hub.resetLists(),
  addSymbol: (it) => { hub.addSymbol(it); },
  removeSymbol: (s) => { hub.removeSymbol(String(s)); },
  chart: (s, tf) => hub.chart(String(s), String(tf)),
  insight: (s, tf) => hub.insight(String(s), String(tf)),
  ruleStats: (rule, sym) => hub.ruleStats(rule, String(sym)),
  addRule: (r) => hub.addRule(r),
  toggleRule: (id, on) => hub.setRuleEnabled(String(id), on),
  deleteRule: (id) => hub.deleteRule(String(id)),
  clearLog: () => hub.clearLog(),
  setProvider: (k) => activate(String(k)),
  saveKite: ({ apiKey, apiSecret }) => {
    settings.kite = { ...(settings.kite || {}), apiKey: String(apiKey || '').trim() }; if (apiSecret) keep('kiteSecret', String(apiSecret).trim()); saveSettings();
    if (!safeStorage.isEncryptionAvailable()) return { warning: 'Windows encryption unavailable: the secret is kept only until you quit the app.' };
  },
  kiteLogin: () => kiteLogin(),
  saveGroww: ({ method, apiKey, secret, token }) => {
    settings.groww = { ...(settings.groww || {}), method: ['totp', 'approval', 'token'].includes(method) ? method : 'totp' };
    if (apiKey) keep('growwKey', String(apiKey).trim()); if (secret) keep('growwSecret', String(secret).trim());
    if (token) { keep('growwToken', String(token).trim()); settings.groww.tokenAt = Math.floor(Date.now() / 1000); }
    saveSettings();
    if (!safeStorage.isEncryptionAvailable()) return { warning: 'Windows encryption unavailable: your Groww details are kept only until you quit the app.' };
  },
  growwLogin: () => growwLogin(),
  setNotify: (on) => { settings.notify = !!on; saveSettings(); },
  saveTelegram: ({ token, chatId, enabled }) => { settings.telegram = { ...(settings.telegram || {}), chatId: String(chatId || '').trim(), enabled: !!enabled }; if (token) keep('tgToken', String(token).trim()); saveSettings(); },
  detectTelegram: async () => { const t = reveal('tgToken'); if (!t) throw new Error('Save your bot token first'); const id = await N.telegramDetectChat(t); settings.telegram = { ...(settings.telegram || {}), chatId: id }; saveSettings(); return id; },
  testTelegram: async () => { const t = reveal('tgToken'), c = (settings.telegram || {}).chatId; if (!t || !c) throw new Error('Save the bot token and chat ID first'); await N.telegramSend(t, c, 'TradeNest: test alert. Telegram is working.'); },
  testNotify: () => { new Notification({ title: 'TradeNest', body: 'Test alert. Windows notifications are working.', sound: 'Glass' }).show(); },
};
for (const [name, fn] of Object.entries(handlers)) ipcMain.handle('api:' + name, async (_e, ...args) => fn(...args));

function onAlert(a) {
  if (settings.notify !== false && Notification.isSupported()) {
    const n = new Notification({ title: N.alertTitle(a), body: N.alertBody(a), sound: 'Glass' });
    n.on('click', () => { showWindow(); send('evt:select', a.symbol); }); n.show();
  }
  const tg = settings.telegram || {}, tok = reveal('tgToken');
  if (tg.enabled && tok && tg.chatId) N.telegramSend(tok, tg.chatId, N.alertTitle(a) + '\n' + N.alertBody(a)).catch((e) => { status.feed = 'Telegram: ' + e.message; send('evt:status', status); });
  send('evt:alert', a);
}
function showWindow() { if (!win || win.isDestroyed()) createWindow(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } }
function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 1100, minHeight: 700, backgroundColor: '#ffffff', icon: ICON, autoHideMenuBar: true, title: 'TradeNest',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } }); // keep alerts running in the tray
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

let tray = null, quitting = false;
const ICON = path.join(__dirname, 'build', 'icon.png');
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => showWindow());
app.setAppUserModelId(app.isPackaged ? 'com.local.tradenest' : process.execPath); // needed for Windows notifications

app.whenReady().then(async () => {
  store = new Store(path.join(app.getPath('userData'), 'opentick-india.json'));
  settings = store.get('settings', { provider: 'yahoo', notify: true, kite: {}, telegram: {} });
  if (process.env.OPENTICK_PROVIDER) settings.provider = process.env.OPENTICK_PROVIDER;
  hub = new Hub(store);
  hub.on('alert', onAlert);
  hub.on('rules', () => send('evt:rules'));
  hub.on('feed', (s, m) => { if (s === 'error') { status.feed = m; send('evt:status', status); } });
  hub.start();
  powerSaveBlocker.start('prevent-app-suspension'); // keep timers running so alerts fire while the window is in the background
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  tray = new Tray(require('electron').nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('TradeNest (alerts are running)');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open TradeNest', click: showWindow }, { label: 'Quit', click: () => app.quit() }]));
  tray.on('click', showWindow);
  createWindow();
  await activate(settings.provider);
  app.on('activate', showWindow);
});
// Closing the window keeps the app (and your alerts) running; quit from the tray icon.
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; if (store) store.flush(); if (hub) hub.stop(); });
