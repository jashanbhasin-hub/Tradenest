'use strict';
const { EventEmitter } = require('events');
const T = require('./core/time'), C = require('./core/candles'), I = require('./core/indicators');
const P = require('./core/patterns'), S = require('./core/signals'), B = require('./core/backtest'), A = require('./core/alerts');
const { TIERS, UNIVERSE, buildLists } = require('./universe');
const SW = require('./core/swing'), FUND = require('./fundamentals');
const SECTOR_OF = new Map(); for (const [sector, byTier] of Object.entries(UNIVERSE)) { if (/^Micro Caps/.test(sector)) continue; for (const t of TIERS) for (const [sym] of byTier[t] || []) if (!SECTOR_OF.has(sym)) SECTOR_OF.set(sym, sector); }
const HT = require('./core/resample'), SC = require('./core/scanners');
const TOP = 6, SCOPES = ['view', 'large', 'all'];
const MY = 'My Watchlist', TIER_ORDER = [...TIERS, 'Other'];
const DEFAULT_WATCH = [
  { symbol: 'NIFTY 50', name: 'Nifty 50 index' }, { symbol: 'NIFTY BANK', name: 'Nifty Bank index' }, { symbol: 'RELIANCE', name: 'Reliance Industries' },
  { symbol: 'TCS', name: 'Tata Consultancy Services' }, { symbol: 'HDFCBANK', name: 'HDFC Bank' }, { symbol: 'INFY', name: 'Infosys' }, { symbol: 'ICICIBANK', name: 'ICICI Bank' },
];
const key = (s, tf) => `${s}|${tf}`;
const num = (x, d) => (Number.isFinite(+x) && x !== '' && x !== null ? +x : d);

class Hub extends EventEmitter {
  constructor(store, opts = {}) {
    super(); this.store = store; this.now = opts.now || (() => Date.now() / 1000);
    this.provider = null; this.series = new Map(); this.last = new Map(); this.prevClose = new Map();
    this.cache = new Map(); this.timer = null; this.pollTimer = null; this.pollMs = opts.pollMs || 60000;
    this.rules = store.get('rules', []); this.log = store.get('log', []);
    // Lists: 'My Watchlist' (free-form) plus one list per sector, each stock tagged Large/Mid/Small/Micro. The app only loads and
    // polls the stocks of the list + tier you are looking at (plus stocks with their own alerts), so a ~1000 stock universe stays usable.
    this.lists = store.get('lists', null);
    if (!this.lists) { this.lists = { [MY]: store.get('watch', DEFAULT_WATCH), ...buildLists() }; this.saveLists(); }
    this.view = store.get('view', { list: MY, tier: 'All' }); this.gen = 0;
    this.htf = new Map(); // weekly / monthly / quarterly / yearly candles derived from the daily series
    this.scope = SCOPES.includes(store.get('scope', 'large')) ? store.get('scope', 'large') : 'large'; // which stocks the Top setups scanner covers
    this.scanner = SC.SCANNERS.some((x) => x.id === store.get('scanner', 'confluence')) ? store.get('scanner', 'confluence') : 'confluence'; this.extra = new Set(); // extra: symbols shown only as chart comparisons
    this.swRaw = new Map(); this.swCache = null; this.fundUser = store.get('fund', {}); this.fundVer = 0; // swing-trade analysis per stock; fundamentals you entered
    this.scanRes = new Map(); this.scanning = false; this.scanDirty = true; this.scanEnd = 0; this.scanVer = 0; this.scanHold = 0; this.prog = { done: 0, total: 0 }; this.topCache = null; this.scanTimer = null;
    if (!this.lists[this.view.list]) this.view = { list: MY, tier: 'All' };
  }
  get watch() { const l = this.lists[this.view.list] || []; return this.view.tier === 'All' ? l : l.filter((w) => w.tier === this.view.tier); }
  saveLists() { this.store.set('lists', this.lists); this.scanVer++; }
  hasSymbol(sym) { return Object.values(this.lists).some((l) => l.some((w) => w.symbol === sym)); }
  // Everything that needs data right now: the visible list plus any stock that has its own alert.
  monitored() { const s = new Set(this.watch.map((w) => w.symbol)); for (const r of this.rules) if (r.enabled && r.symbol !== '*') s.add(r.symbol); for (const x of this.extra) s.add(x); return [...s]; }
  // Create or replace a named list (used by the Themes window to save a shortlist).
  saveList(name, items) {
    name = String(name || '').trim().slice(0, 40); if (!name || name === MY) throw new Error('Choose a different list name');
    const seen = new Set(), out = []; for (const it of Array.isArray(items) ? items : []) { const symbol = String(it && it.symbol || '').trim(); if (/^[A-Za-z0-9&.\-]{1,20}$/.test(symbol) && !seen.has(symbol)) { seen.add(symbol); out.push({ symbol, name: String(it.name || symbol).slice(0, 60), tier: 'Other' }); } if (out.length >= 200) break; }
    if (!out.length) throw new Error('Nothing to save'); this.lists[name] = out; this.saveLists(); return out.length;
  }
  setCompare(list) { this.extra = new Set((Array.isArray(list) ? list : []).map(String).filter((x) => /^[A-Za-z0-9&.\-]{1,20}$/.test(x)).slice(0, 8)); if (this.provider && this.provider.mode === 'stream') this.provider.setSymbols(this.monitored()); }
  listInfo() {
    return Object.entries(this.lists).map(([name, items]) => ({ name, count: items.length, tiers: TIER_ORDER.map((t) => ({ tier: t, count: items.filter((w) => w.tier === t).length })).filter((x) => x.count) }));
  }
  setView(list, tier) {
    if (!this.lists[list]) throw new Error('Unknown list');
    const has = this.lists[list].some((w) => w.tier === tier);
    this.view = { list, tier: tier !== 'All' && has ? tier : 'All' }; this.store.set('view', this.view); this.refreshView();
  }
  refreshView() {
    this.gen++; if (this.scope === 'view') this.scanDirty = true; this.scanVer++;
    if (this.provider && this.provider.mode === 'stream') this.provider.setSymbols(this.monitored());
    this.warm(); this.emit('data');
  }
  resetLists() { this.lists = { [MY]: this.lists[MY] || [], ...buildLists() }; this.saveLists(); this.setView(this.view.list, this.view.tier); }
  save(k) { this.store.set(k, this[k]); }
  start() { if (!this.timer) this.timer = setInterval(() => this.evaluateAll(), 5000); if (!this.scanTimer) this.scanTimer = setInterval(() => this.scanTick(), 3000); }
  stop() { clearInterval(this.timer); clearInterval(this.scanTimer); clearTimeout(this.pollTimer); this.timer = this.pollTimer = this.scanTimer = null; this.scanDirty = true; if (this.provider) this.provider.stop(); }

  // ---------- data source ----------
  setProvider(p) {
    if (this.provider) this.provider.stop();
    clearTimeout(this.pollTimer); this.pollTimer = null;
    this.provider = p; this.series.clear(); this.htf.clear(); this.last.clear(); this.prevClose.clear(); this.cache.clear(); this.scanRes.clear(); this.swRaw.clear(); this.scanVer++; this.scanDirty = true; this.scanHold = 0;
    if (!p) return;
    if (p.mode === 'stream') { p.on('tick', (t) => this.onTick(t.symbol, t.price, t.vol, t.ts)); p.on('status', (s, m) => this.emit('feed', s, m)); p.setSymbols(this.monitored()); }
    else this.pollLoop();
    this.warm();
  }
  async warm() { // background: load daily candles for every stock (bias + prev close), then candles needed by rules
    const prov = this.provider, gen = this.gen, live = () => this.provider === prov && this.gen === gen; // stop early if the data source or the visible list changed
    for (const sym of this.monitored()) { if (!live()) return; await this.ensure(sym, '1d'); }
    for (const r of this.rules) if (r.enabled && r.type !== 'price_cross') { if (!live()) return; await this.warmRule(r); }
    this.emit('data');
  }
  async warmRule(r) { for (const sym of r.symbol === '*' ? this.watch.map((w) => w.symbol) : [r.symbol]) await this.ensure(sym, r.tf); }
  async ensure(sym, tf, quiet = false) {
    if (HT.isHTF(tf)) return this.ensureH(sym, tf);
    const k = key(sym, tf); let s = this.series.get(k);
    if (!s) { s = { bars: [], loaded: false, evalIdx: -1, loading: null, error: null, errAt: 0, fetchedAt: 0 }; this.series.set(k, s); }
    if (s.loaded) return s;
    if (!this.provider) { s.error = 'No data source connected'; return s; }
    if (s.error && this.now() - s.errAt < 15) return s;
    if (!s.loading) {
      const prov = this.provider;
      s.loading = prov.history(sym, tf).then((bars) => {
        if (this.provider !== prov) return;
        s.bars = bars; s.loaded = true; s.error = null; s.fetchedAt = this.now(); s.evalIdx = this.closedIndex(s, tf);
        if (this.last.get(sym) == null && bars.length) this.last.set(sym, bars[bars.length - 1].c);
        if (tf === '1d') this.updatePrev(sym, bars);
      }).catch((e) => { s.error = String((e && e.message) || e); s.errAt = this.now(); if (!quiet) this.emit('feed', 'error', `${sym}: ${s.error}`); }).finally(() => { s.loading = null; });
    }
    await s.loading; return s;
  }
  updatePrev(sym, bars) {
    const n = bars.length; if (!n) return;
    const pc = bars[n - 1].t < T.dayStart(this.now()) && T.isMarketOpen(this.now()) ? bars[n - 1].c : n > 1 ? bars[n - 2].c : null;
    if (pc) this.prevClose.set(sym, pc);
  }
  // Index of the last finished candle. Live feeds use the clock; delayed (polled) feeds only trust a candle once
  // a later candle exists or 20 minutes have passed since it ended, because the data itself lags.
  closedIndex(s, tf) {
    if (HT.isHTF(tf)) return HT.lastClosed(s.bars, tf, this.now());
    const b = s.bars, n = b.length - 1; if (n < 0) return -1;
    if (this.provider && this.provider.mode === 'poll') return T.barEnd(b[n].t, tf) + 1200 <= s.fetchedAt ? n : n - 1;
    return T.lastClosedIndex(b, tf, this.now() - 3);
  }
  async pollLoop() {
    const prov = this.provider; if (!prov || prov.mode !== 'poll') return;
    const t = this.now();
    if (T.isMarketOpen(t) || T.isMarketOpen(t - 1800)) await this.pollOnce(prov);
    if (this.provider === prov) this.pollTimer = setTimeout(() => this.pollLoop(), this.pollMs);
  }
  async pollOnce(prov = this.provider) {
    for (const want of this.monitored()) {
      for (const [k, s] of this.series) {
        if (this.provider !== prov) return;
        const [sym, tf] = k.split('|'); if (sym !== want || !s.loaded) continue;
        try {
          const bars = await prov.history(sym, tf, { recent: true });
          s.bars = C.mergeBars(s.bars, bars); s.fetchedAt = this.now();
          if (bars.length) this.last.set(sym, bars[bars.length - 1].c);
          if (tf === '1d') this.updatePrev(sym, s.bars);
          this.evaluate(sym, tf);
        } catch (e) { this.emit('feed', 'error', `${sym}: ${e.message}`); }
      }
    }
    this.emit('data');
  }

  // ---------- live prices and alerts ----------
  onTick(sym, price, vol, ts) {
    if (!(price > 0)) return;
    const prev = this.last.get(sym); this.last.set(sym, price);
    for (const tf of Object.keys(T.TF)) {
      const s = this.series.get(key(sym, tf)); if (!s || !s.loaded) continue;
      const n = s.bars.length; C.applyTick(s.bars, tf, price, vol, ts);
      if (tf === '1d' && s.bars.length !== n) this.updatePrev(sym, s.bars);
    }
    for (const r of this.rules) {
      if (!r.enabled || r.type !== 'price_cross' || r.symbol !== sym) continue;
      const hit = A.priceCrossed(r, prev, price);
      if (hit) { r.enabled = false; this.save('rules'); this.emit('rules'); this.fire(r, sym, 'live', hit, price); }
    }
    for (const tf of Object.keys(T.TF)) this.evaluate(sym, tf);
  }
  evaluate(sym, tf) {
    const s = this.series.get(key(sym, tf)); if (!s || !s.loaded) return;
    const ci = this.closedIndex(s, tf); if (ci <= s.evalIdx) return;
    s.evalIdx = ci;
    const rules = this.rules.filter((r) => r.enabled && r.type !== 'price_cross' && r.tf === tf && (r.symbol === '*' || r.symbol === sym));
    if (!rules.length) return;
    const closed = s.bars.slice(0, ci + 1);
    for (const r of rules) {
      let res = null; try { res = A.makeDetector(r, closed)(ci); } catch (e) { this.emit('feed', 'error', `rule ${r.id}: ${e.message}`); }
      if (res) this.fire(r, sym, tf, res, closed[ci].c);
    }
  }
  evaluateAll() { const on = new Set(this.monitored()); for (const [k, s] of this.series) if (s.loaded) { const [sym, tf] = k.split('|'); if (on.has(sym)) this.evaluate(sym, tf); } }
  fire(rule, sym, tf, res, price) {
    const a = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), ts: Math.floor(this.now()), symbol: sym, tf, ruleId: rule.id, text: res.text, dir: res.dir || 0, price };
    this.log.unshift(a); this.log.length = Math.min(this.log.length, 300); this.save('log'); this.emit('alert', a);
  }

  // ---------- watchlist ----------
  addSymbol(item) {
    const symbol = String(item.symbol || '').trim(), list = this.lists[this.view.list]; if (!symbol || !list || list.some((w) => w.symbol === symbol)) return;
    const entry = { symbol, name: String(item.name || symbol) };
    if (this.view.list !== MY) entry.tier = TIERS.includes(this.view.tier) ? this.view.tier : 'Other';
    list.push(entry); this.saveLists();
    if (this.provider && this.provider.mode === 'stream') this.provider.setSymbols(this.monitored());
    (async () => { await this.ensure(symbol, '1d'); for (const r of this.rules) if (r.enabled && r.symbol === '*' && r.type !== 'price_cross') await this.ensure(symbol, r.tf); this.emit('data'); })();
  }
  removeSymbol(sym) { // removes it from the list you are viewing; its alerts and data go only when no list holds it any more
    const name = this.view.list; if (this.lists[name]) this.lists[name] = this.lists[name].filter((w) => w.symbol !== sym); this.saveLists();
    if (!this.hasSymbol(sym)) {
      this.rules = this.rules.filter((r) => r.symbol !== sym); this.save('rules');
      for (const k of [...this.series.keys()]) if (k.startsWith(sym + '|')) this.series.delete(k);
      for (const k of [...this.htf.keys()]) if (k.startsWith(sym + '|')) this.htf.delete(k);
      this.scanRes.delete(sym); this.swRaw.delete(sym); this.last.delete(sym); this.prevClose.delete(sym);
    }
    if (this.provider && this.provider.mode === 'stream') this.provider.setSymbols(this.monitored());
  }
  // ---------- weekly / monthly / quarterly / yearly ----------
  async ensureH(sym, tf) {
    const d = await this.ensure(sym, '1d'); if (!d.loaded) return { bars: [], loaded: false, error: d.error || 'Loading\u2026', fetchedAt: 0 };
    const l = d.bars[d.bars.length - 1], sig = l ? `${d.bars.length}|${l.t}|${l.c}|${l.h}|${l.l}|${l.v}` : '0', k = key(sym, tf); let h = this.htf.get(k);
    if (!h || h.sig !== sig) { h = { sig, bars: HT.resample(d.bars, tf), loaded: true, error: null, fetchedAt: d.fetchedAt }; this.htf.set(k, h); }
    return h;
  }

  // ---------- top setups scanner (Monthly + Weekly + Daily confluence) ----------
  setScanner(id) { if (!SC.SCANNERS.some((x) => x.id === id)) throw new Error('Unknown scanner'); this.scanner = id; this.store.set('scanner', id); this.scanRes.clear(); this.scanDirty = true; this.scanHold = 0; this.scanVer++; }
  setFund(sym, f) {
    if (!/^[A-Za-z0-9&.\-]{1,20}$/.test(sym)) throw new Error('Enter an NSE symbol');
    const pat = f && f.pat !== '' && f.pat != null && Number.isFinite(+f.pat) ? Math.max(-100, Math.min(1000, +f.pat)) : null, debt = ['none', 'reducing', 'stable', 'rising'].includes(f && f.debt) ? f.debt : null, guide = ['strong', 'neutral', 'weak'].includes(f && f.guide) ? f.guide : null;
    if (pat == null && !debt && !guide) delete this.fundUser[sym]; else this.fundUser[sym] = { pat, debt, guide, note: 'Entered by you' };
    this.store.set('fund', this.fundUser); this.fundVer++; this.scanDirty = true; this.scanHold = 0;
  }
  // Ranked swing ideas: stock analysis + sector strength across everything scanned + any fundamentals you entered.
  swingView() {
    const vk = `${this.scanVer}|${this.fundVer}|${this.scope}|${this.view.list}|${this.view.tier}`;
    if (!this.swCache || this.swCache.k !== vk) {
      const members = new Map(); for (const [sym, r] of this.swRaw) { const sec = SECTOR_OF.get(sym); if (!r.val || !sec) continue; if (!members.has(sec)) members.set(sec, []); members.get(sec).push(r.val.ctx); }
      const table = SW.sectorTable(members), secBy = new Map(table.map((r) => [r.name, r])), uni = new Set(this.scanUniverse()), fund = { ...FUND, ...this.fundUser }, info = new Map();
      for (const items of Object.values(this.lists)) for (const w of items) if (!info.has(w.symbol)) info.set(w.symbol, w);
      const longs = [], shorts = [];
      for (const sym of uni) { const r = this.swRaw.get(sym); if (!r || !r.val) continue; for (const dir of [1, -1]) { const base = dir > 0 ? r.val.long : r.val.short; if (!base) continue; const it = SW.finalize(base, secBy.get(SECTOR_OF.get(sym)) || null, fund[sym] || null, dir); if (it && it.score >= SW.MIN_SCORE) (dir > 0 ? longs : shorts).push({ symbol: sym, name: (info.get(sym) || {}).name || sym, capTier: (info.get(sym) || {}).tier || null, sector: SECTOR_OF.get(sym) || null, close: r.val.close, fund: fund[sym] || null, ...it }); } }
      const rank = (a, b) => b.score - a.score; this.swCache = { k: vk, long: longs.sort(rank).slice(0, SW.TOP), short: shorts.sort(rank).slice(0, SW.TOP), sectors: table };
    }
    return { long: this.swCache.long, short: this.swCache.short, sectors: this.swCache.sectors, progress: { ...this.prog, running: this.scanning }, scope: this.scope };
  }
  setScope(scope) { if (!SCOPES.includes(scope)) throw new Error('Unknown scan scope'); this.scope = scope; this.store.set('scope', scope); this.scanDirty = true; this.scanHold = 0; this.scanVer++; }
  scanUniverse() {
    if (this.scope === 'view') return this.monitored();
    const seen = new Set(), out = [];
    for (const [name, items] of Object.entries(this.lists)) { if (name === MY) continue; for (const w of items) if (!seen.has(w.symbol) && (this.scope === 'all' || w.tier === 'Large')) { seen.add(w.symbol); out.push(w.symbol); } }
    for (const sym of Object.keys({ ...FUND, ...this.fundUser })) if (!seen.has(sym)) { seen.add(sym); out.push(sym); } // stocks with fundamentals are always scanned
    return out;
  }
  scanTick() { if (this.scanning || !this.provider || this.now() < this.scanHold) return; if (this.scanDirty || this.now() - this.scanEnd > 120) this.scan(); }
  async scan() {
    const prov = this.provider; if (!prov || this.scanning) return; this.scanning = true; this.scanDirty = false;
    try {
      const syms = this.scanUniverse(), mon = new Set(this.monitored()); this.prog = { done: 0, total: syms.length }; let fails = 0;
      for (const sym of syms) {
        if (this.provider !== prov || this.scanDirty) break;
        const s = await this.ensure(sym, '1d', true);
        if (!s.loaded) { if (++fails >= 8) { this.scanHold = this.now() + 300; break; } } else fails = 0; // many failures in a row usually means rate limiting: pause 5 minutes
        if (s.loaded && !mon.has(sym) && this.now() - s.fetchedAt > (T.isMarketOpen(this.now()) ? 900 : 7200)) await this.refreshSeries(sym, '1d');
        this.scanOne(sym); this.prog.done++;
      }
    } finally { this.scanning = false; this.scanEnd = this.now(); this.scanVer++; }
  }
  async refreshSeries(sym, tf) {
    const s = this.series.get(key(sym, tf)), prov = this.provider; if (!s || !prov) return;
    try { const bars = await prov.history(sym, tf, { recent: true }); if (this.provider !== prov) return; s.bars = C.mergeBars(s.bars, bars); s.fetchedAt = this.now(); if (tf === '1d') this.updatePrev(sym, s.bars); } catch (e) { /* keep the older candles */ }
  }
  scanOne(sym) {
    const s = this.series.get(key(sym, '1d')); if (!s || !s.loaded) return;
    const ci = this.closedIndex(s, '1d'); if (ci < 59) { this.scanRes.set(sym, { sig: 'short', val: null }); return; }
    const last = s.bars[ci], bucket = Math.floor(this.now() / 21600), ssig = `${ci}|${last.t}|${last.c}|${bucket}`, sw = this.swRaw.get(sym);
    if (!sw || sw.sig !== ssig) { let sv = null; try { sv = SW.analyse(s.bars.slice(0, ci + 1), this.now()); } catch (e) { sv = null; } this.swRaw.set(sym, { sig: ssig, val: sv }); this.scanVer++; }
    const sig = `${this.scanner}|${ssig}`, c = this.scanRes.get(sym); if (c && c.sig === sig) return;
    let val = null; try { val = SC.run(this.scanner, s.bars.slice(0, ci + 1), this.now()); } catch (e) { val = null; }
    this.scanRes.set(sym, { sig, val }); this.scanVer++;
  }
  setups() {
    const vk = `${this.scanVer}|${this.scanner}|${this.scope}|${this.view.list}|${this.view.tier}|${this.rules.length}`;
    if (!this.topCache || this.topCache.k !== vk) {
      const uni = new Set(this.scanUniverse()), info = new Map(); for (const items of Object.values(this.lists)) for (const w of items) if (!info.has(w.symbol)) info.set(w.symbol, w);
      const bull = [], bear = [];
      for (const [sym, r] of this.scanRes) {
        const v = r.val; if (!v || !v.tier || !uni.has(sym)) continue; const w = info.get(sym) || {};
        (v.dir > 0 ? bull : bear).push({ symbol: sym, name: w.name || sym, capTier: w.tier || null, ...v });
      }
      const rank = (a, b) => (a.tier === b.tier ? 0 : a.tier === 'A' ? -1 : 1) || Math.abs(b.composite) - Math.abs(a.composite);
      this.topCache = { k: vk, bull: bull.sort(rank).slice(0, TOP), bear: bear.sort(rank).slice(0, TOP) };
    }
    return { bull: this.topCache.bull, bear: this.topCache.bear, progress: { ...this.prog, running: this.scanning }, scope: this.scope, scanner: this.scanner, scanners: SC.SCANNERS.map((x) => ({ id: x.id, name: x.name, desc: x.desc })) };
  }

  biasFor(sym) {
    const s = this.series.get(key(sym, '1d')); if (!s || !s.loaded) return null;
    const ci = this.closedIndex(s, '1d'), sig = ci + ':' + (s.bars[ci] && s.bars[ci].t), c = this.cache.get('bias|' + sym);
    if (c && c.sig === sig) return c.val;
    const b = S.bias(s.bars.slice(0, ci + 1)), val = { score: b.score, label: b.label, cat: b.cat };
    this.cache.set('bias|' + sym, { sig, val }); return val;
  }
  watchRows() {
    const ord = (w) => (w.tier ? TIER_ORDER.indexOf(w.tier) : -1);
    return this.watch.slice().sort((a, b) => ord(a) - ord(b)).map((w) => {
      const s = this.series.get(key(w.symbol, '1d')); let last = this.last.get(w.symbol);
      if (last == null && s && s.loaded && s.bars.length) last = s.bars[s.bars.length - 1].c;
      const pc = this.prevClose.get(w.symbol);
      return { symbol: w.symbol, name: w.name, tier: w.tier || null, last: last ?? null, prev: pc ?? null, chgAbs: last != null && pc ? last - pc : null, chg: last != null && pc ? (last / pc - 1) * 100 : null, bias: this.biasFor(w.symbol), error: s && !s.loaded ? s.error : null };
    });
  }

  // ---------- chart + insight for the UI ----------
  async chart(sym, tf) {
    const s = await this.ensure(sym, tf);
    if (!s.loaded) return { symbol: sym, tf, bars: [], error: s.error || 'Loading\u2026' };
    const bars = s.bars, N = Math.min(bars.length, 1500), off = bars.length - N; // the chart computes its own indicators from these candles
    const ci = this.closedIndex(s, tf), sig = `${sym}|${tf}|${ci}|${ci >= 0 ? bars[ci].t : 0}`, cached = this.cache.get('chart|' + sym + '|' + tf);
    let ann = cached && cached.sig === sig ? cached.val : null;
    if (!ann) {
      const closed = bars.slice(0, ci + 1), markers = [];
      for (let k = Math.max(30, ci - 150); k <= ci; k++) for (const p of P.allPatternsAt(closed, k)) if (p.id !== 'doji') markers.push({ t: closed[k].t, id: p.id, label: p.label, dir: p.dir });
      const lastC = closed.length ? closed[closed.length - 1].c : 0;
      ann = { markers, levels: P.levels(closed).filter((l) => Math.abs(l.price / lastC - 1) < 0.15).sort((a, b) => b.touches - a.touches).slice(0, 8) };
      this.cache.set('chart|' + sym + '|' + tf, { sig, val: ann });
    }
    return {
      symbol: sym, tf, bars: bars.slice(-N), closedIdx: ci - off, last: this.last.get(sym) ?? bars[bars.length - 1].c,
      markers: ann.markers.filter((m) => m.t >= bars[off].t), levels: ann.levels,
      priceLines: this.rules.filter((r) => r.type === 'price_cross' && r.enabled && r.symbol === sym).map((r) => ({ id: r.id, price: r.params.level })),
    };
  }
  async insight(sym, tf) {
    const s = await this.ensure(sym, tf);
    if (!s.loaded) return { error: s.error || 'Loading\u2026' };
    const ci = this.closedIndex(s, tf), sig = `${ci}|${ci >= 0 ? s.bars[ci].t : 0}`, ck = 'insight|' + sym + '|' + tf, c = this.cache.get(ck);
    if (c && c.sig === sig) return c.val;
    const closed = s.bars.slice(Math.max(0, ci + 1 - 2500), ci + 1);
    const val = { symbol: sym, tf, bars: closed.length, bias: S.bias(closed), stats: B.patternStats(closed).slice(0, 12).map((x) => ({ ...x, label: P.INFO[x.id].label })) };
    this.cache.set(ck, { sig, val }); return val;
  }
  async ruleStats(rule, sym) {
    if (A.NO_STATS.has(rule.type)) return { unsupported: true };
    const s = await this.ensure(sym, rule.tf); if (!s.loaded) return { error: s.error || 'Loading\u2026' };
    const closed = s.bars.slice(0, this.closedIndex(s, rule.tf) + 1).slice(-2500), det = A.makeDetector(rule, closed);
    const st = B.signalStats(closed, (cs, i) => { const r = det(i); return r ? [{ id: 'rule', dir: r.dir }] : []; });
    return { symbol: sym, tf: rule.tf, bars: closed.length, stats: st[0] || null };
  }

  // ---------- rules ----------
  addRule(r) {
    const type = r.type; if (!A.TYPES[type]) throw new Error('Unknown alert type');
    const rule = { id: 'r' + Date.now() + Math.random().toString(36).slice(2, 5), type, enabled: true, symbol: r.symbol === '*' ? '*' : String(r.symbol), tf: T.TF[r.tf] ? r.tf : '15m', params: {} };
    const p = r.params || {};
    if (type === 'price_cross') {
      if (rule.symbol === '*') throw new Error('Price alerts need one specific stock');
      rule.params = { level: num(p.level, 0), mode: ['above', 'below', 'cross'].includes(p.mode) ? p.mode : 'cross' };
      if (!(rule.params.level > 0)) throw new Error('Enter a price level above 0');
    } else {
      const dir = ['up', 'down', 'any'].includes(p.dir) ? p.dir : 'any';
      rule.params = {
        ema_cross: { fast: num(p.fast, 20), slow: num(p.slow, 50), dir }, rsi: { period: num(p.period, 14), level: num(p.level, 30), mode: p.mode === 'above' ? 'above' : 'below' },
        macd_cross: { dir }, bb_break: { dir }, vol_spike: { mult: num(p.mult, 2) }, pct_move: { pct: num(p.pct, 2) }, supertrend_flip: { dir },
        pattern: { which: String(p.which || 'any') }, bias_flip: { dir },
      }[type];
      if (type === 'ema_cross' && rule.params.fast >= rule.params.slow) throw new Error('Fast EMA must be shorter than slow EMA');
    }
    if (rule.symbol !== '*' && !this.hasSymbol(rule.symbol)) throw new Error('Add the stock to your watchlist first');
    this.rules.push(rule); this.save('rules');
    if (type !== 'price_cross') this.warmRule(rule).then(() => this.emit('data'));
    return rule;
  }
  setRuleEnabled(id, on) { const r = this.rules.find((x) => x.id === id); if (r) { r.enabled = !!on; this.save('rules'); if (on && r.type !== 'price_cross') this.warmRule(r); } }
  deleteRule(id) { this.rules = this.rules.filter((r) => r.id !== id); this.save('rules'); }
  clearLog() { this.log = []; this.save('log'); }
}
module.exports = { Hub, DEFAULT_WATCH };
