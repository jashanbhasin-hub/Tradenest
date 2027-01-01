'use strict';
// Chart window: chart types, timeframes, indicators (overlays + panes), compare / invert / log / %, back-forward history, Point & Figure.
(() => {
const OT = window.OT, { api, S, $, esc, inr, toast, guard, errMsg } = OT, LW = window.LightweightCharts, IND = window.IND, CT = window.CT;
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } } };
const INTRA = ['1m', '5m', '15m', '30m', '1h', '1d'];
const HTF = { W: ['Wk', 'Weekly'], M: ['Mo', 'Monthly'], Q: ['Qtr', 'Quarterly'], Y: ['Yr', 'Yearly'] }; // built from daily candles
const TFS = [...INTRA, ...Object.keys(HTF)];
const TYPES = [['candles', 'Candles'], ['hollow', 'Hollow candles'], ['bars', 'Bars (OHLC)'], ['line', 'Line'], ['area', 'Area'], ['baseline', 'Baseline'], ['ha', 'Heikin-Ashi'], ['renko', 'Renko'], ['pnf', 'Point & Figure']];
const CANDLE_LIKE = new Set(['candles', 'hollow', 'bars', 'ha']);
const SHORT = { bull_engulfing: 'Engulfing', bear_engulfing: 'Engulfing', hammer: 'Hammer', shooting_star: 'Shooting star', morning_star: 'Morning star', evening_star: 'Evening star', double_top: 'Double top', double_bottom: 'Double bottom', head_shoulders: 'H&S', inv_head_shoulders: 'Inv H&S', triangle_up: 'Triangle up', triangle_down: 'Triangle down', breakout: 'Breakout', breakdown: 'Breakdown' };
const CANDLE = new Set(['bull_engulfing', 'bear_engulfing', 'hammer', 'shooting_star', 'morning_star', 'evening_star']);
const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const mk = (id, p, color) => ({ uid: uid(), id, p: { ...IND.defaults(id), ...(p || {}) }, on: true, color: color || IND.PAL[0] });
const DEFAULT_INDS = () => [mk('ema', { len: 20 }, '#a65308'), mk('ema', { len: 50 }, '#5b45d6')];
const ST = {
  type: ls.get('ot.type', 'candles'), rs: ls.get('ot.renko', 0), pb: ls.get('ot.pnfBox', 0), pr: ls.get('ot.pnfRev', 3),
  inds: (ls.get('ot.inds', null) || DEFAULT_INDS()).filter((i) => IND.C[i.id]), vol: ls.get('ot.vol', true), sr: ls.get('ot.sr', true), pat: ls.get('ot.pat', true),
  log: false, pct: false, inv: false, cmp: [], bars: [], disp: [], dispT: [], dt: 86400, sig: '', n: 0, calc: new Map(), hoverI: null, lastP: null, pnfOff: 0,
};
const save = () => ls.set('ot.inds', ST.inds);

// ---------------- charts ----------------
const base = { layout: { background: { type: 'solid', color: '#ffffff' }, textColor: '#62657d' }, grid: { vertLines: { color: '#eef0f8' }, horzLines: { color: '#eef0f8' } }, rightPriceScale: { borderColor: '#dfe1ee', minimumWidth: 74 }, crosshair: { mode: LW.CrosshairMode.Normal }, autoSize: true };
const main = LW.createChart($('main'), { ...base, leftPriceScale: { visible: false, borderColor: '#dfe1ee', minimumWidth: 60 }, timeScale: { borderColor: '#dfe1ee', timeVisible: true, secondsVisible: false, rightOffset: 6 } });
const vol = main.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
main.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
let ps = null, psType = null, plines = [], ovl = new Map(), panes = new Map(), syncing = false;
const toTime = (t) => t + 19800; // show Indian time on the axis
const charts = () => [main, ...[...panes.values()].map((p) => p.chart)];
function hookSync(c) { c.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (!r || syncing) return; syncing = true; for (const o of charts()) if (o !== c) o.timeScale().setVisibleLogicalRange(r); syncing = false; }); }
hookSync(main);

function makeMain(type) {
  if (ps) { plines = []; main.removeSeries(ps); ps = null; }
  const up = '#087f5b', dn = '#c9304e';
  if (type === 'line') ps = main.addLineSeries({ color: '#5b45d6', lineWidth: 2 });
  else if (type === 'area') ps = main.addAreaSeries({ lineColor: '#5b45d6', topColor: 'rgba(91,69,214,.35)', bottomColor: 'rgba(91,69,214,.02)', lineWidth: 2 });
  else if (type === 'baseline') ps = main.addBaselineSeries({ topLineColor: up, bottomLineColor: dn, topFillColor1: 'rgba(8,127,91,.28)', topFillColor2: 'rgba(8,127,91,.03)', bottomFillColor1: 'rgba(201,48,78,.03)', bottomFillColor2: 'rgba(201,48,78,.28)', lineWidth: 2 });
  else if (type === 'bars') ps = main.addBarSeries({ upColor: up, downColor: dn });
  else if (type === 'hollow') ps = main.addCandlestickSeries({ upColor: 'rgba(0,0,0,0)', downColor: dn, borderVisible: true, borderUpColor: up, borderDownColor: dn, wickUpColor: up, wickDownColor: dn });
  else ps = main.addCandlestickSeries({ upColor: up, downColor: dn, borderVisible: false, wickUpColor: up, wickDownColor: dn });
  psType = type; clearOverlays(); // overlays are re-created so they draw above the price series
}
function clearOverlays() { for (const arr of ovl.values()) for (const o of arr) main.removeSeries(o.s); ovl = new Map(); }
const cwrap = (c) => ({ visible: c });

// ---------------- data -> series ----------------
function medianDt(bars) { if (bars.length < 3) return 86400; const d = []; for (let i = Math.max(1, bars.length - 60); i < bars.length; i++) d.push(bars[i].t - bars[i - 1].t); d.sort((a, b) => a - b); return d[d.length >> 1] || 86400; }
const timeAt = (i) => toTime(i < ST.bars.length ? ST.bars[i].t : ST.bars[ST.bars.length - 1].t + (i - ST.bars.length + 1) * ST.dt);
function feed(s, arr, full, n0) {
  if (full) { s.setData(arr); return; }
  const n = arr.length; if (n === n0 + 1 && n > 1) s.update(arr[n - 2]); if (n) s.update(arr[n - 1]);
}
function priceData(type, disp) {
  if (type === 'line' || type === 'area' || type === 'baseline') return disp.map((b) => ({ time: toTime(b.t), value: b.c }));
  return disp.map((b) => ({ time: toTime(b.t), open: b.o, high: b.h, low: b.l, close: b.c }));
}
function lineColor(inst, ln, k) { return ln.c || (k === 0 ? inst.color : IND.PAL[(Math.max(0, IND.PAL.indexOf(inst.color)) + k) % IND.PAL.length]); }
function pointsOf(ln, inst, k, n) {
  const out = [], col = lineColor(inst, ln, k);
  for (let i = 0; i < ln.v.length; i++) { const time = timeAt(i), v = ln.v[i]; if (v == null) out.push({ time }); else out.push(ln.t === 'hist' ? { time, value: v, color: (ln.cols && ln.cols[i]) || col } : { time, value: v }); }
  return out;
}
function syncOverlays(full, n0) {
  const want = new Set();
  for (const inst of ST.inds) {
    const d = IND.C[inst.id]; if (!d.overlay || !inst.on) continue; const res = ST.calc.get(inst.uid); if (!res) continue; want.add(inst.uid);
    let arr = ovl.get(inst.uid);
    if (!arr || arr.length !== res.lines.length) {
      if (arr) for (const o of arr) main.removeSeries(o.s);
      arr = res.lines.map((ln, k) => ({ s: main.addLineSeries({ color: lineColor(inst, ln, k), lineWidth: ln.w || 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...(ln.t === 'dots' ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 2 } : {}) }), ln: k })); ovl.set(inst.uid, arr); full = true;
    }
    res.lines.forEach((ln, k) => { arr[k].s.applyOptions({ color: lineColor(inst, ln, k) }); feed(arr[k].s, pointsOf(ln, inst, k), full, n0); });
  }
  for (const [u, arr] of [...ovl]) if (!want.has(u)) { for (const o of arr) main.removeSeries(o.s); ovl.delete(u); }
}
function syncPanes(full, n0) {
  const want = ST.inds.filter((i) => !IND.C[i.id].overlay && i.on && ST.calc.get(i.uid));
  for (const [u, p] of [...panes]) if (!want.some((i) => i.uid === u)) { p.chart.remove(); p.el.remove(); panes.delete(u); }
  for (const inst of want) {
    const res = ST.calc.get(inst.uid); let p = panes.get(inst.uid);
    if (!p || p.nl !== res.lines.length) {
      if (p) { p.chart.remove(); p.el.remove(); panes.delete(inst.uid); }
      const el = document.createElement('div'); el.className = 'pane-c'; el.dataset.u = inst.uid;
      el.innerHTML = `<div class="ph"><span class="pl"></span><span class="pv"></span><span class="pb"><button data-a="gear" title="Settings">\u2699</button><button data-a="del" title="Remove">\u2715</button></span></div><div class="pc"></div>`;
      $('panes').appendChild(el);
      const chart = LW.createChart(el.querySelector('.pc'), { ...base, timeScale: { visible: false, rightOffset: 6 } }); hookSync(chart);
      chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });
      const rg = main.timeScale().getVisibleLogicalRange(); if (rg) chart.timeScale().setVisibleLogicalRange(rg);
      p = { chart, el, nl: res.lines.length, series: res.lines.map((ln, k) => {
        const common = { priceLineVisible: false, lastValueVisible: ln.t !== 'hist', ...(res.fixed ? { autoscaleInfoProvider: () => ({ priceRange: { minValue: res.fixed[0], maxValue: res.fixed[1] } }) } : {}) };
        return ln.t === 'hist' ? chart.addHistogramSeries({ ...common, color: lineColor(inst, ln, k) }) : chart.addLineSeries({ ...common, color: lineColor(inst, ln, k), lineWidth: ln.w || 1 });
      }) };
      (res.refs || []).forEach((r) => p.series[res.lines.findIndex((l) => l.t !== 'hist') >= 0 ? res.lines.findIndex((l) => l.t !== 'hist') : 0].createPriceLine({ price: r, color: '#b9bdd3', lineStyle: 2, lineWidth: 1, axisLabelVisible: false }));
      panes.set(inst.uid, p); full = true;
    }
    p.el.querySelector('.pl').textContent = IND.label(inst);
    res.lines.forEach((ln, k) => { p.series[k].applyOptions({ color: lineColor(inst, ln, k) }); feed(p.series[k], pointsOf(ln, inst, k), full, n0); });
  }
  const order = ST.inds.filter((i) => panes.has(i.uid)); for (const i of order) $('panes').appendChild(panes.get(i.uid).el);
  $('panes').classList.toggle('has', panes.size > 0);
}
function setPriceLines(p) {
  const want = [];
  if (ST.sr && CANDLE_LIKE.has(ST.type) && ST.type !== 'ha') for (const l of p.levels) want.push({ price: l.price, color: '#5b6b82', style: 2, title: 'S/R x' + l.touches });
  for (const a of p.priceLines) want.push({ price: a.price, color: '#a65308', style: 0, title: 'Alert' });
  const pl = ST.plan; if (pl && pl.sym === S.sym) for (const [k, price, color, style] of [['Entry', pl.entry, '#1d1b34', 0], ['Stop', pl.stop, '#c9304e', 2], ['Target 1', pl.t1, '#087f5b', 2], ['Target 2', pl.t2, '#087f5b', 3]]) want.push({ price, color, style, title: (pl.dir > 0 ? 'L ' : 'S ') + k });
  const sig = JSON.stringify(want) + psType; if (sig === ST.lineSig) return; ST.lineSig = sig;
  plines.forEach((l) => { try { ps.removePriceLine(l); } catch (e) { /* series was replaced */ } });
  plines = want.map((w) => ps.createPriceLine({ price: w.price, color: w.color, lineWidth: 1, lineStyle: w.style, axisLabelVisible: true, title: w.title }));
}

// ---------------- apply a payload ----------------
function applyChart(p) {
  const msg = $('chartMsg');
  if (!p.error && p.bars.length && OT.replayCut) p = OT.replayCut(p);
  if (p.error || !p.bars.length) { msg.style.display = 'flex'; msg.textContent = p.error || 'No data for this stock / timeframe'; return; }
  msg.style.display = 'none';
  const bars = p.bars, n = bars.length, type = ST.type, isP = type === 'pnf';
  ST.bars = bars; ST.dt = medianDt(bars); ST.lastP = p.last;
  $('mainBox').classList.toggle('pnfOn', isP); $('pnf').style.display = isP ? 'block' : 'none'; $('panes').style.display = isP ? 'none' : '';
  $('price').textContent = '\u20b9' + inr(p.last);
  if (isP) { drawPnf(bars); updateLegend(); OT.draw && OT.draw.refresh(); return; }
  if (psType !== (type === 'renko' || type === 'ha' ? 'candles' : type)) { makeMain(type === 'renko' || type === 'ha' ? 'candles' : type); ST.sig = ''; ST.lineSig = ''; }
  const disp = type === 'ha' ? CT.heikinAshi(bars) : type === 'renko' ? CT.renko(bars, ST.rs) : bars;
  const noInd = type === 'renko'; // indicators, volume and markers are tied to real candles
  const symSig = p.symbol + '|' + p.tf + '|' + type, sig = symSig + '|' + disp[0].t + '|' + ST.rs + '|' + (noInd ? disp.length : '');
  const full = sig !== ST.sig || disp.length < ST.n || disp.length > ST.n + 1, n0 = ST.n;
  ST.disp = disp; ST.dispT = disp.map((b) => b.t);
  feed(ps, priceData(psType, disp), full, n0);
  if (psType === 'baseline') ps.applyOptions({ baseValue: { type: 'price', price: disp[Math.max(0, disp.length - 120)].c } });
  const showVol = ST.vol && !noInd; vol.applyOptions({ visible: showVol });
  if (showVol) feed(vol, bars.map((b) => ({ time: toTime(b.t), value: b.v, color: b.c >= b.o ? 'rgba(8,127,91,.45)' : 'rgba(201,48,78,.45)' })), full || bars.length !== n0, n0); else if (full) vol.setData([]);
  ST.calc = new Map();
  if (!noInd) for (const inst of ST.inds) if (inst.on) { try { ST.calc.set(inst.uid, IND.compute(inst.id, bars, inst.p, { tf: p.tf })); } catch (e) { ST.calc.set(inst.uid, null); } }
  syncOverlays(full, n0); syncPanes(full, n0);
  if (full && symSig !== ST.symSig) main.timeScale().setVisibleLogicalRange({ from: Math.max(0, disp.length - 120), to: disp.length + 6 });
  ST.sig = sig; ST.symSig = symSig; ST.n = disp.length;
  ps.setMarkers(ST.pat && CANDLE_LIKE.has(type) && type !== 'ha' ? p.markers.map((m) => ({ time: toTime(m.t), position: m.dir > 0 ? 'belowBar' : 'aboveBar', color: m.dir > 0 ? '#087f5b' : '#c9304e', shape: m.dir > 0 ? 'arrowUp' : 'arrowDown', text: CANDLE.has(m.id) ? '' : (SHORT[m.id] || m.label) })).sort((a, b) => a.time - b.time) : []);
  setPriceLines(noInd ? { levels: [], priceLines: p.priceLines } : p);
  syncCompare(full); updateLegend(); OT.draw && OT.draw.refresh();
}
let busy = false;
async function refresh() {
  if (!S.sym || busy) return; busy = true; const sym = S.sym, tf = S.tf;
  try {
    const p = await api.chart(sym, tf); if (sym === S.sym && tf === S.tf) applyChart(p);
    for (const c of ST.cmp) { try { const q = await api.chart(c.sym, tf); c.bars = q.error ? [] : q.bars; } catch (e) { c.bars = []; } }
    if (sym === S.sym && tf === S.tf && ST.cmp.length) syncCompare(false);
  } catch (e) { $('chartMsg').style.display = 'flex'; $('chartMsg').textContent = errMsg(e); } finally { busy = false; }
}

// ---------------- compare ----------------
const CMP_COL = ['#ff9800', '#00bcd4', '#e91e63', '#8bc34a', '#9c27b0', '#a88f00'];
function syncCompare(full) {
  const times = new Set(ST.bars.map((b) => b.t)), want = ST.cmp.length && !['renko', 'pnf'].includes(ST.type);
  main.applyOptions({ leftPriceScale: { visible: !!want && !ST.pct } });
  for (const c of ST.cmp) {
    if (!want) { if (c.s) { main.removeSeries(c.s); c.s = null; } continue; }
    if (!c.s || c.scale !== (ST.pct ? 'right' : 'left')) { if (c.s) main.removeSeries(c.s); c.scale = ST.pct ? 'right' : 'left'; c.s = main.addLineSeries({ color: c.color, lineWidth: 2, priceScaleId: c.scale, priceLineVisible: false, lastValueVisible: true, title: c.sym }); full = true; }
    c.s.setData(c.bars.filter((b) => times.has(b.t)).map((b) => ({ time: toTime(b.t), value: b.c })));
  }
  renderCmpChips();
}
function renderCmpChips() {
  $('cmpChips').innerHTML = ST.cmp.map((c) => `<span class="chip2" style="border-color:${c.color}"><i style="background:${c.color}"></i>${esc(c.sym)}<button data-r="${esc(c.sym)}" title="Remove">\u2715</button></span>`).join('');
  $('cmpBtn').classList.toggle('on', ST.cmp.length > 0);
}
async function addCompare(sym) {
  sym = String(sym || '').trim().toUpperCase().replace(/\.NS$/, ''); if (!sym) return;
  if (sym === S.sym) return toast('That is the chart you are viewing');
  if (ST.cmp.some((c) => c.sym === sym)) return toast(sym + ' is already compared');
  if (ST.cmp.length >= 6) return toast('Up to 6 comparisons');
  const q = await api.chart(sym, S.tf); if (q.error || !q.bars.length) throw new Error(`No data for ${sym}: ${q.error || 'unknown symbol'}`);
  ST.cmp.push({ sym, color: CMP_COL[ST.cmp.length % CMP_COL.length], bars: q.bars, s: null, scale: null }); api.setCompare(ST.cmp.map((c) => c.sym)); syncCompare(true); toast(`Comparing ${sym}`);
}
function removeCompare(sym) { const i = ST.cmp.findIndex((c) => c.sym === sym); if (i < 0) return; if (ST.cmp[i].s) main.removeSeries(ST.cmp[i].s); ST.cmp.splice(i, 1); api.setCompare(ST.cmp.map((c) => c.sym)); syncCompare(true); }
function applyScale() {
  main.priceScale('right').applyOptions({ mode: ST.pct ? 2 : ST.log ? 1 : 0, invertScale: ST.inv });
  main.priceScale('left').applyOptions({ mode: ST.log ? 1 : 0, invertScale: ST.inv });
  for (const k of ['pct', 'log', 'inv']) $('sc-' + k).classList.toggle('on', ST[k]);
  for (const c of ST.cmp) c.scale = null; syncCompare(true); OT.draw && OT.draw.refresh();
}

// ---------------- legend ----------------
const fmt = (x) => (x == null ? '\u2014' : Math.abs(x) >= 1000 ? inr(x, 1) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toFixed(4));
function valuesAt(res, i) { return res.lines.filter((l) => l.t !== 'dots').map((l) => ({ v: l.v[i] ?? null, c: l.c })); }
function updateLegend() {
  const n = ST.disp.length; if (!n) return; const i = ST.hoverI != null && ST.hoverI < n ? ST.hoverI : n - 1, b = ST.disp[i], prev = i ? ST.disp[i - 1].c : b.o, ch = b.c - prev;
  const bi = ST.type === 'renko' || ST.type === 'pnf' ? -1 : i; // indicator arrays follow the real candles
  let h = `<div class="lg main"><span class="ohlc">O <b>${fmt(b.o)}</b> H <b>${fmt(b.h)}</b> L <b>${fmt(b.l)}</b> C <b>${fmt(b.c)}</b></span> <span class="${ch >= 0 ? 'up' : 'dn'}">${ch >= 0 ? '+' : ''}${fmt(ch)} (${((ch / prev) * 100).toFixed(2)}%)</span></div>`;
  for (const inst of ST.inds) {
    const d = IND.C[inst.id], res = ST.calc.get(inst.uid), vals = res && inst.on && bi >= 0 ? valuesAt(res, bi) : [];
    const txt = vals.map((x, k) => `<b style="color:${x.c || IND.PAL[(Math.max(0, IND.PAL.indexOf(inst.color)) + k) % 8]}">${fmt(x.v)}</b>`).join(' ');
    if (d.overlay) h += `<div class="lg ${inst.on ? '' : 'off'}" data-u="${inst.uid}"><i style="background:${inst.color}"></i>${esc(IND.label(inst))} ${txt}<span class="lb"><button data-a="eye" title="Show / hide">${inst.on ? '\u{1F441}' : '\u2013'}</button><button data-a="gear" title="Settings">\u2699</button><button data-a="del" title="Remove">\u2715</button></span></div>`;
    else { const p = panes.get(inst.uid); if (p) p.el.querySelector('.pv').innerHTML = txt; else if (!inst.on) h += `<div class="lg off" data-u="${inst.uid}"><i style="background:${inst.color}"></i>${esc(IND.label(inst))}<span class="lb"><button data-a="eye">\u2013</button><button data-a="del">\u2715</button></span></div>`; }
  }
  const sig = h; if (sig !== ST.legSig) { ST.legSig = sig; $('legend').innerHTML = h; }
}
main.subscribeCrosshairMove((p) => { const t = p && p.time; const i = t == null ? null : ST.dispT.indexOf(t - 19800); ST.hoverI = i == null || i < 0 ? null : i; updateLegend(); });
function legendClick(e) {
  const b = e.target.closest('button'); const row = e.target.closest('[data-u]'); if (!b || !row) return;
  const inst = ST.inds.find((i) => i.uid === row.dataset.u); if (!inst) return;
  if (b.dataset.a === 'del') { ST.inds = ST.inds.filter((i) => i !== inst); save(); ST.sig = ''; refresh(); }
  else if (b.dataset.a === 'eye') { inst.on = !inst.on; save(); ST.legSig = ''; refresh(); }
  else if (b.dataset.a === 'gear') openParams(inst, b);
}
$('legend').onclick = legendClick; $('panes').onclick = legendClick2;
function legendClick2(e) { const b = e.target.closest('button'); const el = e.target.closest('.pane-c'); if (!b || !el) return; legendClick({ target: { closest: (s) => (s === 'button' ? b : { dataset: { u: el.dataset.u } }) } }); }

// ---------------- indicator picker + settings ----------------
const GROUPS = ['All', 'Trend', 'Momentum', 'Volatility', 'Volume'];
let group = 'All';
function renderPicker() {
  const q = $('indQ').value.trim().toLowerCase(), cat = IND.catalog().filter((d) => (group === 'All' || d.group === group) && (!q || d.name.toLowerCase().includes(q) || d.id.includes(q)));
  $('indGroups').innerHTML = GROUPS.map((g) => `<button data-g="${g}" class="${g === group ? 'on' : ''}">${g}</button>`).join('');
  $('indList').innerHTML = cat.map((d) => `<div class="irow" data-id="${d.id}"><span>${esc(d.name)}</span><em>${d.overlay ? 'on chart' : 'pane'} \u00b7 ${d.group}</em></div>`).join('') || '<div class="note" style="padding:10px">No indicator matches.</div>';
  $('indActive').innerHTML = ST.inds.map((i) => `<div class="arow" data-u="${i.uid}"><i style="background:${i.color}"></i><span>${esc(IND.label(i))}</span><button data-a="gear">\u2699</button><button data-a="del">\u2715</button></div>`).join('') || '<div class="note">None yet. Click an indicator on the left to add it.</div>';
  $('indCount').textContent = `${IND.ORDER.length} indicators`;
}
$('indBtn').onclick = () => { $('indModal').hidden = false; $('indQ').value = ''; renderPicker(); $('indQ').focus(); };
$('indClose').onclick = () => { $('indModal').hidden = true; };
$('indQ').oninput = renderPicker;
$('indGroups').onclick = (e) => { const b = e.target.closest('button'); if (b) { group = b.dataset.g; renderPicker(); } };
$('indList').onclick = (e) => { const r = e.target.closest('.irow'); if (!r) return; const id = r.dataset.id; const used = ST.inds.filter((i) => i.id === id).length; ST.inds.push(mk(id, null, IND.PAL[(ST.inds.length + used) % IND.PAL.length])); save(); ST.sig = ''; renderPicker(); refresh(); };
$('indActive').onclick = (e) => { const b = e.target.closest('button'), r = e.target.closest('.arow'); if (!b || !r) return; const inst = ST.inds.find((i) => i.uid === r.dataset.u); if (!inst) return; if (b.dataset.a === 'del') { ST.inds = ST.inds.filter((i) => i !== inst); save(); ST.sig = ''; renderPicker(); refresh(); } else openParams(inst, b); };
$('indClear').onclick = () => { ST.inds = []; save(); ST.sig = ''; renderPicker(); refresh(); };
function openParams(inst, anchor) {
  const d = IND.C[inst.id], pop = $('paramPop'), r = anchor.getBoundingClientRect();
  pop.innerHTML = `<div class="pt">${esc(d.name)}</div>${d.params.map((q) => `<label>${esc(q.l)}<input type="number" data-k="${q.k}" value="${inst.p[q.k] ?? q.d}" step="${q.step || 1}" min="0"></label>`).join('')}<label>Colour<input type="color" id="pcol" value="${inst.color}"></label><div class="pbtn"><button class="btn small" id="pcancel">Cancel</button><button class="btn small primary" id="pok">Apply</button></div>`;
  pop.hidden = false; pop.style.left = Math.max(8, Math.min(window.innerWidth - 240, r.left - 180)) + 'px'; pop.style.top = Math.min(window.innerHeight - 60 - d.params.length * 34, r.bottom + 4) + 'px';
  $('pcancel').onclick = () => { pop.hidden = true; };
  $('pok').onclick = () => { for (const q of d.params) { const x = Number(pop.querySelector(`[data-k="${q.k}"]`).value); if (x > 0) inst.p[q.k] = x; } inst.color = $('pcol').value; pop.hidden = true; save(); ST.sig = ''; ST.legSig = ''; renderPicker(); refresh(); };
}
document.addEventListener('mousedown', (e) => { if (!$('paramPop').hidden && !e.target.closest('#paramPop') && !e.target.closest('[data-a="gear"]')) $('paramPop').hidden = true; if (!$('ctMenu').hidden && !e.target.closest('#ctMenu') && e.target !== $('ctBtn')) $('ctMenu').hidden = true; });

// ---------------- chart type menu ----------------
function renderTypeMenu() {
  $('ctMenu').innerHTML = TYPES.map(([id, l]) => `<div class="mrow ${id === ST.type ? 'on' : ''}" data-t="${id}">${l}</div>`).join('') +
    `<div class="mset"><label>Renko brick (0 = ATR 14)<input type="number" id="rsz" value="${ST.rs}" min="0" step="any"></label><label>P&amp;F box (0 = ATR 14)<input type="number" id="pbx" value="${ST.pb}" min="0" step="any"></label><label>P&amp;F reversal<input type="number" id="prv" value="${ST.pr}" min="1" max="9"></label></div>`;
  $('ctBtn').textContent = (TYPES.find((t) => t[0] === ST.type) || TYPES[0])[1] + ' \u25be';
}
$('ctBtn').onclick = () => { renderTypeMenu(); $('ctMenu').hidden = !$('ctMenu').hidden; };
$('ctMenu').onclick = (e) => { const r = e.target.closest('.mrow'); if (!r) return; ST.type = r.dataset.t; ls.set('ot.type', ST.type); $('ctMenu').hidden = true; renderTypeMenu(); ST.sig = ''; ST.symSig = ''; refresh(); };
$('ctMenu').onchange = () => { ST.rs = Math.max(0, +$('rsz').value || 0); ST.pb = Math.max(0, +$('pbx').value || 0); ST.pr = Math.max(1, Math.min(9, Math.round(+$('prv').value) || 3)); ls.set('ot.renko', ST.rs); ls.set('ot.pnfBox', ST.pb); ls.set('ot.pnfRev', ST.pr); ST.sig = ''; ST.pnfOff = 0; refresh(); };

// ---------------- Point & Figure ----------------
function drawPnf(bars) {
  const cv = $('pnf'), host = $('mainBox'), dpr = window.devicePixelRatio || 1, W = host.clientWidth, H = host.clientHeight; if (!W || !H) return;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const r = CT.pnf(bars, ST.pb, ST.pr); g.font = '11px -apple-system, Segoe UI, sans-serif'; g.fillStyle = '#62657d';
  if (!r.cols.length) { g.fillText('Not enough price movement for a Point & Figure chart at this box size.', 20, 30); return; }
  const AX = 74, cell = 16, maxCols = Math.max(3, Math.floor((W - AX - 20) / cell)), end = r.cols.length - ST.pnfOff, start = Math.max(0, end - maxCols), cols = r.cols.slice(start, end);
  const lo = Math.min(...cols.map((c) => c.lo)) - 2 * r.box, hi = Math.max(...cols.map((c) => c.hi)) + 3 * r.box, rows = Math.max(1, Math.round((hi - lo) / r.box)), ch = Math.min(cell, (H - 30) / rows);
  const y = (p) => H - 15 - ((p - lo) / r.box) * ch;
  g.strokeStyle = '#eef0f8'; g.lineWidth = 1;
  for (let k = 0; k <= rows; k++) { const yy = y(lo + k * r.box); g.beginPath(); g.moveTo(0, yy); g.lineTo(W - AX, yy); g.stroke(); if (ch >= 10 || k % 2 === 0) { g.fillStyle = '#62657d'; g.fillText(inr(lo + k * r.box, r.box < 1 ? 2 : 0), W - AX + 8, yy - 2); } }
  for (let k = 0; k <= cols.length; k++) { g.beginPath(); g.moveTo(k * cell, 0); g.lineTo(k * cell, H); g.stroke(); }
  cols.forEach((c, k) => {
    const x = k * cell + cell / 2; g.lineWidth = 1.6; g.strokeStyle = c.dir === 'X' ? '#087f5b' : '#c9304e';
    for (let p = c.lo; p <= c.hi + 1e-9; p += r.box) {
      const yy = y(p) - ch / 2, s = Math.min(cell, ch) * 0.34; g.beginPath();
      if (c.dir === 'X') { g.moveTo(x - s, yy - s); g.lineTo(x + s, yy + s); g.moveTo(x + s, yy - s); g.lineTo(x - s, yy + s); } else g.arc(x, yy, s, 0, Math.PI * 2);
      g.stroke();
    }
  });
  g.fillStyle = '#62657d'; g.fillText(`P&F \u00b7 box ${r.box} \u00b7 ${r.reversal}-box reversal \u00b7 closing prices \u00b7 scroll to move`, 10, 14);
}
$('pnf').addEventListener('wheel', (e) => { e.preventDefault(); ST.pnfOff = Math.max(0, ST.pnfOff + (e.deltaY > 0 || e.deltaX > 0 ? -2 : 2)); if (ST.bars.length) drawPnf(ST.bars); }, { passive: false });
new ResizeObserver(() => { if (ST.type === 'pnf' && ST.bars.length) drawPnf(ST.bars); }).observe($('mainBox'));

// ---------------- toolbar ----------------
$('tfs').innerHTML = TFS.map((t) => `<button data-tf="${t}" title="${HTF[t] ? HTF[t][1] : t}">${HTF[t] ? HTF[t][0] : t}</button>`).join('');
$('tfs').onclick = (e) => { const b = e.target.closest('button'); if (b) visit(S.sym, b.dataset.tf); };
$('togs').innerHTML = [['vol', 'Volume'], ['sr', 'Support/Resist'], ['pat', 'Patterns']].map(([k, l]) => `<button data-k="${k}" class="${ST[k] ? 'on' : ''}">${l}</button>`).join('');
$('togs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; ST[b.dataset.k] = !ST[b.dataset.k]; ls.set('ot.' + b.dataset.k, ST[b.dataset.k]); b.classList.toggle('on'); ST.lineSig = '\u0000'; ST.sig = ''; refresh(); };
for (const k of ['pct', 'log', 'inv']) $('sc-' + k).onclick = () => { ST[k] = !ST[k]; if (k === 'pct' && ST.pct) ST.log = false; if (k === 'log' && ST.log) ST.pct = false; applyScale(); };
$('sc-auto').onclick = () => { main.priceScale('right').applyOptions({ autoScale: true }); main.priceScale('left').applyOptions({ autoScale: true }); main.timeScale().scrollToRealTime(); };
$('cmpBtn').onclick = () => { $('cmpBox').hidden = !$('cmpBox').hidden; if (!$('cmpBox').hidden) $('cmpIn').focus(); };
$('cmpAdd').onclick = guard(async () => { const v = $('cmpIn').value; $('cmpIn').value = ''; await addCompare(v); });
$('cmpIn').onkeydown = (e) => { if (e.key === 'Enter') $('cmpAdd').click(); };
$('cmpChips').onclick = (e) => { const b = e.target.closest('button'); if (b) removeCompare(b.dataset.r); };
main.subscribeClick(guard(async (param) => {
  if (!S.placing || !param.point || !S.sym) return;
  const price = Math.round(ps.coordinateToPrice(param.point.y) * 20) / 20; if (!(price > 0)) return;
  setPlacing(false); await api.addRule({ type: 'price_cross', symbol: S.sym, params: { level: price, mode: 'cross' } });
  toast(`Price alert set at \u20b9${inr(price)} for ${S.sym}`); await OT.loadState(); refresh();
}));
function setPlacing(on) { S.placing = on; $('alertTool').classList.toggle('on', on); $('main').style.cursor = on ? 'crosshair' : ''; if (on) toast('Click on the chart where you want the alert'); }
$('alertTool').onclick = () => setPlacing(!S.placing);

// ---------------- history: back / forward ----------------
const H = []; let hi = -1;
function navState() { $('navBack').disabled = hi <= 0; $('navFwd').disabled = hi >= H.length - 1; const b = H[hi - 1], f = H[hi + 1]; $('navBack').title = b ? `Back to ${b.sym} ${b.tf} (Alt+\u2190)` : 'Back'; $('navFwd').title = f ? `Forward to ${f.sym} ${f.tf} (Alt+\u2192)` : 'Forward'; }
function visit(sym, tf, nav) {
  if (!sym) return; const symChanged = sym !== S.sym; S.sym = sym; S.tf = tf;
  if (!nav) { const cur = H[hi]; if (!cur || cur.sym !== sym || cur.tf !== tf) { H.splice(hi + 1); H.push({ sym, tf }); if (H.length > 60) H.shift(); hi = H.length - 1; } }
  $('title').textContent = sym; if (symChanged) $('price').textContent = '';
  for (const b of $('tfs').children) b.classList.toggle('on', b.dataset.tf === tf);
  ST.sig = ST.symSig = ''; ST.hoverI = null; ST.legSig = ''; ST.pnfOff = 0; navState();
  if (symChanged && OT.draw) OT.draw.setSymbol(sym);
  OT.onVisit && OT.onVisit(sym, tf); refresh();
}
function back() { if (hi > 0) { hi--; visit(H[hi].sym, H[hi].tf, true); } }
function fwd() { if (hi < H.length - 1) { hi++; visit(H[hi].sym, H[hi].tf, true); } }
$('navBack').onclick = back; $('navFwd').onclick = fwd;
document.addEventListener('keydown', (e) => { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); } else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); fwd(); } });

function showPlan(pl) { ST.plan = pl; ST.lineSig = '\u0000'; }
OT.chart = { showPlan, visit, refresh, back, fwd, main, getSeries: () => ps, state: ST, applyScale, addCompare };
OT.getBars = () => ST.bars; OT.getDt = () => ST.dt;
renderTypeMenu(); applyScale(); navState();
})();
