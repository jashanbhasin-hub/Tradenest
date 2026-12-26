'use strict';
(() => {
const api = window.api, LW = window.LightweightCharts;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n, d = 2) => (n == null ? '\u2014' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (n) => (n == null ? '' : (n > 0 ? '+' : '') + n.toFixed(2) + '%');
const cls = (n) => (n > 0 ? 'up' : n < 0 ? 'dn' : '');
const errMsg = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const S = { view: { list: 'My Watchlist', tier: 'All' }, sym: null, tf: '1d', tab: 'signals', st: null, rows: [], placing: false, sig: '', symSig: '', n: 0, lineSig: '' };
let toastT; function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3500); }
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(errMsg(e)); } };
const OT = window.OT = { api, S, $, esc, inr, pct, cls, toast, guard, errMsg, loadState: () => loadState(), onVisit: () => { rowSig = ''; renderRows(S.rows); refreshSignals(true); } }; // shared with chart.js and draw.js

const refreshChart = () => { if (OT.chart) OT.chart.refresh(); };
const INTRA = ['1m', '5m', '15m', '30m', '1h', '1d']; // timeframes alerts can use (weekly and longer are chart-only)
// ---------------- watchlist ----------------
let rowSig = '';
function renderRows(rows) {
  const sig = JSON.stringify(rows) + S.sym; if (sig === rowSig) return; rowSig = sig; S.rows = rows;
  const tn = {}; for (const r of rows) if (r.tier) tn[r.tier] = (tn[r.tier] || 0) + 1; let lastTier;
  $('watch').innerHTML = rows.map((r) => {
    const head = r.tier && r.tier !== lastTier ? `<div class="tier">${r.tier === 'Other' ? 'Added by you' : esc(r.tier) + ' cap'} \u00b7 ${tn[r.tier]}</div>` : ''; lastTier = r.tier;
    const b = r.bias, bp = b ? `<span class="pill ${b.cat > 0 ? 'up' : b.cat < 0 ? 'dn' : ''}" title="${esc(b.label)} (daily, score ${b.score})">${b.cat > 0 ? '\u25b2 Bull' : b.cat < 0 ? '\u25bc Bear' : '\u25cf Neutral'}</span>` : '<span class="pill mut">\u2026</span>';
    return head + `<div class="row ${r.symbol === S.sym ? 'on' : ''}" data-s="${esc(r.symbol)}" title="${esc(r.error || r.name)}"><span class="sym">${esc(r.symbol)}</span>${bp}<span class="px">${r.last == null ? (r.error ? '<span class="dn">err</span>' : '\u2026') : inr(r.last)}</span><span class="nm">${esc(r.name)}</span><span class="ca ${cls(r.chgAbs)}">${r.chgAbs == null ? '' : (r.chgAbs > 0 ? '+' : '') + inr(r.chgAbs)}</span><span class="cg ${cls(r.chg)}">${pct(r.chg)}</span><button class="x" data-x="${esc(r.symbol)}" title="Remove">\u2715</button></div>`;
  }).join('') || '<div class="note" style="padding:14px">This list is empty. Search above to add a stock.</div>';
  const cur = rows.find((r) => r.symbol === S.sym); if (cur) { $('chg').textContent = pct(cur.chg); $('chg').className = cls(cur.chg); }
}
let listSig = '';
function renderLists() {
  const st = S.st; if (!st || !st.lists) return;
  const cur = st.lists.find((l) => l.name === S.view.list) || st.lists[0], sig = JSON.stringify([st.lists, S.view, st.provider, S.rows.length]); if (sig === listSig) return; listSig = sig;
  $('listSel').innerHTML = st.lists.map((l) => `<option value="${esc(l.name)}" ${l.name === cur.name ? 'selected' : ''}>${l.name === 'My Watchlist' ? '\u2605 ' : ''}${esc(l.name)} (${l.count})</option>`).join('');
  $('tierChips').innerHTML = cur.tiers.length ? ['All', ...cur.tiers.map((t) => t.tier)].map((t) => { const c = t === 'All' ? cur.count : cur.tiers.find((x) => x.tier === t).count; return `<button data-t="${t}" class="${S.view.tier === t ? 'on' : ''}">${t === 'Other' ? 'Added' : t} ${c}</button>`; }).join('') : '';
  const n = S.rows.length;
  $('listInfo').textContent = st.provider === 'yahoo' && n > 40 ? `Showing ${n} stocks. Free data can rate-limit with this many: pick a tier to narrow it.` : `Showing ${n} stock${n === 1 ? '' : 's'}. Only the stocks shown here are tracked for alerts.`;
}
async function switchView(list, tier) {
  await api.setView(list, tier); S.sym = null; rowSig = ''; listSig = '';
  await loadState(); const t = await api.tick(); S.view = t.view; renderRows(t.rows); renderLists(); pickDefault(t.rows);
}
$('listSel').onchange = guard(() => switchView($('listSel').value, 'All'));
$('tierChips').onclick = guard((e) => { const b = e.target.closest('button'); if (b) return switchView(S.view.list, b.dataset.t); });
$('watch').onclick = guard(async (e) => {
  const x = e.target.closest('.x'); if (x) { const s = x.dataset.x; await api.removeSymbol(s); if (S.sym === s) { S.sym = null; } await loadState(); const rows = (await api.tick()).rows; pickDefault(rows); renderRows(rows); return; }
  const r = e.target.closest('.row'); if (r) selectSym(r.dataset.s);
});
function pickDefault(rows) { if (!S.sym && rows.length) selectSym(rows[0].symbol); }
function selectSym(s) { OT.chart.visit(s, S.tf); }
// ---------------- top setups (Monthly + Weekly + Daily confluence) ----------------
const TFN = { D: 'Daily', W: 'Weekly', M: 'Monthly' };
let setSig = '', setDir = 1, setOpen = true;
function setupRow(it) {
  if (it.kind === 'simple') return `<div class="srow" data-s="${esc(it.symbol)}" title="${esc(it.name + (it.capTier ? ' \u00b7 ' + it.capTier + ' cap' : '') + '\n' + it.note)}"><span class="sym">${esc(it.symbol)}</span><span class="tr">${esc(it.capTier || '')}</span><span></span><span class="sc ${it.dir > 0 ? 'up' : 'dn'}">${it.composite > 0 ? '+' : ''}${it.composite}</span><div class="ss">${it.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}${esc(it.note)}</div></div>`;
  const dots = ['M', 'W', 'D'].map((k) => `<i class="${it.dirs[k] > 0 ? 'up' : it.dirs[k] < 0 ? 'dn' : 'mut'}">${k}</i>`).join('');
  const seen = new Set(), chips = it.lead.filter((l) => { const x = l.chip + l.tf; if (seen.has(x)) return false; seen.add(x); return true; }).slice(0, 4).map((l) => `<span class="chip">${esc(l.chip)} ${l.tf}</span>`).join('');
  const pats = it.patterns.slice(0, 2).map((p) => `${esc(p.label)} (${p.tf})`).join(', ');
  const tip = [`${it.name}${it.capTier ? ' \u00b7 ' + it.capTier + ' cap' : ''}`, `Confluence score ${it.composite > 0 ? '+' : ''}${it.composite}, ${it.agree} of 3 timeframes agree`,
    ...['M', 'W', 'D'].map((k) => `${TFN[k]}: ${it.scores[k] == null ? 'not enough history' : (it.scores[k] > 0 ? '+' : '') + it.scores[k]}`),
    ...it.patterns.map((p) => `Pattern (${TFN[p.tf]}): ${p.label}`), ...it.lead.map((l) => `Momentum (${TFN[l.tf]}): ${l.text}`)].join('\n');
  return `<div class="srow" data-s="${esc(it.symbol)}" title="${esc(tip)}"><span class="sym">${esc(it.symbol)}</span><span class="dots">${dots}</span><span class="tr ${it.tier}">${it.agree}/3</span><span class="sc ${it.dir > 0 ? 'up' : 'dn'}">${it.composite > 0 ? '+' : ''}${it.composite}</span><div class="ss">${chips}${pats ? esc(pats).replace(/&amp;/g, '&') : ''}</div></div>`;
}
function renderSetups(su) {
  if (!su) return; const sig = JSON.stringify(su) + setDir + setOpen; if (sig === setSig) return; setSig = sig;
  const p = su.progress;
  $('setProg').textContent = p.running ? `scanning ${p.done}/${p.total}` : p.total ? `${p.total} scanned` : '';
  if ($('setScope') !== document.activeElement) $('setScope').value = su.scope;
  if ($('setScanner').options.length !== su.scanners.length) $('setScanner').innerHTML = su.scanners.map((x) => `<option value="${x.id}" title="${esc(x.desc)}">${esc(x.name)}</option>`).join('');
  if ($('setScanner') !== document.activeElement) $('setScanner').value = su.scanner;
  $('setBody').hidden = !setOpen; $('setTog').textContent = setOpen ? '\u25be' : '\u25b4';
  const tb = $('setTabs').children; tb[0].textContent = `\u25b2 Bullish ${su.bull.length}`; tb[1].textContent = `\u25bc Bearish ${su.bear.length}`;
  for (const b of tb) b.classList.toggle('on', +b.dataset.d === setDir);
  const list = setDir > 0 ? su.bull : su.bear;
  $('setList').innerHTML = list.length ? list.map(setupRow).join('') : `<div class="note" style="padding:6px 2px">${p.running ? 'Scanning\u2026 setups appear as stocks load.' : 'Nothing qualifies right now: Weekly plus Daily or Monthly must agree, with a pattern or momentum signal.'}</div>`;
}
$('setTabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { setDir = +b.dataset.d; setSig = ''; if (S.lastSetups) renderSetups(S.lastSetups); } };
$('setTog').onclick = () => { setOpen = !setOpen; setSig = ''; if (S.lastSetups) renderSetups(S.lastSetups); };
$('setScanner').onchange = guard(async () => { await api.setScanner($('setScanner').value); setSig = ''; toast('Scanner changed'); });
$('setScope').onchange = guard(async () => { await api.setScope($('setScope').value); toast('Scanning started'); });
$('setList').onclick = (e) => { const r = e.target.closest('.srow'); if (r) selectSym(r.dataset.s); };
let qT; $('q').addEventListener('input', () => {
  clearTimeout(qT); const q = $('q').value.trim(); if (!q) { $('results').hidden = true; return; }
  qT = setTimeout(async () => {
    try { showResults(await api.search(q)); } catch (e) { showResults([], errMsg(e)); }
  }, 250);
});
function showResults(list, err) {
  const r = $('results'); r.hidden = false;
  r.innerHTML = err ? `<div class="dn">${esc(err)}</div>` : list.length ? list.map((x) => `<div data-s="${esc(x.symbol)}" data-n="${esc(x.name)}"><span><b>${esc(x.symbol)}</b> <small>${esc(x.name)}</small></span><span class="up">+ Add</span></div>`).join('') : '<div class="mut">No matches</div>';
}
$('results').onclick = guard(async (e) => {
  const d = e.target.closest('[data-s]'); if (!d) return;
  await api.addSymbol({ symbol: d.dataset.s, name: d.dataset.n }); $('results').hidden = true; $('q').value = '';
  toast(d.dataset.s + ' added to watchlist'); await loadState(); const rows = (await api.tick()).rows; renderRows(rows); selectSym(d.dataset.s);
});
document.addEventListener('click', (e) => { if (!e.target.closest('.search')) $('results').hidden = true; });

// ---------------- right panel ----------------
$('tabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; showTab(b.dataset.t); };
function showTab(t) {
  S.tab = t; for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.t === t);
  for (const k of ['signals', 'alerts', 'settings']) $('pane-' + k).hidden = k !== t;
  if (t === 'signals') refreshSignals(true); if (t === 'alerts') renderAlerts(true); if (t === 'settings') renderSettings();
}
let insSig = '';
async function refreshSignals(force) {
  if (S.tab !== 'signals' || !S.sym) return;
  const sym = S.sym, tf = S.tf, el = $('pane-signals');
  let ins; try { ins = await api.insight(sym, tf); } catch (e) { ins = { error: errMsg(e) }; }
  if (sym !== S.sym || tf !== S.tf) return;
  if (ins.error) { el.innerHTML = `<div class="note">${esc(ins.error)}</div>`; insSig = ''; return; }
  const b = ins.bias, sc = b.score, col = sc > 0 ? 'var(--up)' : sc < 0 ? 'var(--dn)' : 'var(--mut)';
  const lv = b.levels || {}, c = b.close;
  const lvl = (name, p) => (p ? `<div>${name} <b>\u20b9${inr(p)}</b> <span class="mut">(${pct((p / c - 1) * 100)})</span></div>` : '');
  const stats = ins.stats.length ? `<table><tr><th>Pattern</th><th>Seen</th><th>5 bars</th><th>10 bars</th><th>20 bars</th></tr>${ins.stats.map((s) => {
    const few = s.n < 20;
    return `<tr class="${few ? 'mut' : ''}"><td>${s.dir > 0 ? '<span class="up">\u25b2</span>' : '<span class="dn">\u25bc</span>'} ${esc(s.label)}</td><td>${s.n}${few ? '*' : ''}</td>${s.horizons.map((h) => h.n ? `<td title="avg move in the signal's direction: ${pct(h.avgReturn * 100)} (${h.n} cases)">${Math.round(h.hitRate * 100)}% <span class="mut">/${Math.round(h.baseline * 100)}</span></td>` : '<td>\u2014</td>').join('')}</tr>`;
  }).join('')}</table><div class="note">Each cell: how often price moved the pattern's way after that many candles / how often it did so on an ordinary candle. * = fewer than 20 cases, too few to trust. Hover for the average move.</div>` : '<div class="note">No patterns found in the loaded history for this timeframe.</div>';
  const html = `<h4>Chart reading \u00b7 ${esc(sym)} \u00b7 ${esc(tf)}</h4><div class="big" style="color:${col}">${esc(b.label)}</div><div class="mut">Score ${sc} (range \u2212100 to +100) from ${ins.bars} closed candles</div>
    <div class="meter"><span class="fill" style="background:${col};opacity:.55;left:${sc >= 0 ? 50 : 50 + sc / 2}%;width:${Math.abs(sc) / 2}%"></span><i style="left:calc(${50 + sc / 2}% - 1px)"></i></div>
    <ul class="rs">${b.reasons.map((r) => `<li><span class="d ${r.dir > 0 ? 'up' : r.dir < 0 ? 'dn' : 'mut'}">${r.dir > 0 ? '\u25b2' : r.dir < 0 ? '\u25bc' : '\u2022'}</span><span>${esc(r.text)}</span></li>`).join('')}</ul>
    <h4>Nearest levels</h4>${lvl('Resistance', lv.resistance)}${lvl('Support', lv.support) || ''}${!lv.support && !lv.resistance ? '<div class="mut">No clear levels yet</div>' : ''}
    <h4>Patterns on the last 3 candles</h4>${b.patterns.length ? b.patterns.map((p) => `<div><span class="${p.dir > 0 ? 'up' : p.dir < 0 ? 'dn' : 'mut'}">${p.dir > 0 ? '\u25b2' : p.dir < 0 ? '\u25bc' : '\u2022'}</span> ${esc(p.label)} <span class="mut">(${p.barsAgo ? p.barsAgo + ' candle' + (p.barsAgo > 1 ? 's' : '') + ' ago' : 'latest candle'})</span></div>`).join('') : '<div class="mut">None</div>'}
    <h4>How these patterns did on this stock</h4>${stats}
    <div class="note warn">This is a reading of the chart, not a prediction or investment advice. Patterns often fail, especially around results, news and market-wide moves.</div>`;
  if (html !== insSig || force) { el.innerHTML = html; insSig = html; }
}

// ----- alerts tab -----
const dirOpts = '<option value="any">Either direction</option><option value="up">Upward only</option><option value="down">Downward only</option>';
const F = (label, inner) => `<div class="field"><label>${label}</label>${inner}</div>`;
function paramHtml(t) {
  const num = (n, v, step = '1') => `<input name="${n}" type="number" step="${step}" value="${v}">`;
  return ({
    price_cross: `<div class="f2">${F('Price level (\u20b9)', num('level', '', '0.05'))}${F('Direction', '<select name="mode"><option value="cross">Crosses either way</option><option value="above">Rises above</option><option value="below">Falls below</option></select>')}</div>`,
    ema_cross: `<div class="f2">${F('Fast EMA', num('fast', 20))}${F('Slow EMA', num('slow', 50))}</div>${F('Direction', `<select name="dir">${dirOpts}</select>`)}`,
    rsi: `<div class="f2">${F('Period', num('period', 14))}${F('Level', num('level', 30))}</div>${F('When', '<select name="mode"><option value="below">Falls below level (oversold)</option><option value="above">Rises above level (overbought)</option></select>')}`,
    macd_cross: F('Direction', `<select name="dir">${dirOpts}</select>`), bb_break: F('Direction', `<select name="dir">${dirOpts}</select>`),
    supertrend_flip: F('Direction', `<select name="dir">${dirOpts}</select>`), bias_flip: F('Direction', `<select name="dir">${dirOpts}</select>`),
    vol_spike: F('Volume at least this many times the 20-candle average', num('mult', 2, '0.1')), pct_move: F('Candle moves more than (%)', num('pct', 2, '0.1')),
    pattern: F('Which pattern', `<select name="which"><option value="any">Any pattern</option><option value="bullish">Any bullish pattern</option><option value="bearish">Any bearish pattern</option>${(S.st.patterns || []).map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('')}</select>`),
  })[t] || '';
}
function readRule() {
  const f = $('ruleForm'), t = f.querySelector('[name=type]').value, params = {};
  f.querySelectorAll('#params [name]').forEach((i) => { params[i.name] = i.type === 'number' ? (i.value === '' ? '' : +i.value) : i.value; });
  return { type: t, symbol: f.querySelector('[name=symbol]').value, tf: f.querySelector('[name=tf]').value, params };
}
function renderAlerts(full) {
  const el = $('pane-alerts');
  if (full || !$('ruleForm')) {
    const st = S.st, types = Object.entries(st.types);
    el.innerHTML = `<h4>New alert</h4><div class="form" id="ruleForm">
      ${F('Alert me when', `<select name="type">${types.map(([k, v]) => `<option value="${k}" ${k === 'rsi' ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`)}
      <div id="params"></div>
      <div class="f2">${F('Timeframe (candle close)', `<select name="tf">${INTRA.filter((x) => x !== '1m').map((x) => `<option ${x === '15m' ? 'selected' : ''}>${x}</option>`).join('')}</select>`)}
      ${F('Stock', `<select name="symbol"><option value="*">All stocks in this list</option>${st.rows.map((r) => `<option ${r.symbol === S.sym ? 'selected' : ''}>${esc(r.symbol)}</option>`).join('')}</select>`)}</div>
      <div class="f2"><button class="btn" id="btBack">Backtest it</button><button class="btn primary" id="btAdd">Add alert</button></div>
      <div id="btOut" class="note"></div></div>
      <h4>Your alerts</h4><div id="ruleList"></div><h4>Alert history <button class="btn small" id="clrLog" style="float:right;text-transform:none">Clear</button></h4><div id="logList"></div>
      <div class="note">Candle-based alerts fire once, when a candle <b>closes</b> (avoids false signals from a candle that is still moving). Price-level alerts fire instantly and switch themselves off. Alerts only run while the app is open (closing the window is fine).</div>`;
    const sync = () => { const t = $('ruleForm').querySelector('[name=type]').value; $('params').innerHTML = paramHtml(t); $('ruleForm').querySelector('[name=tf]').disabled = t === 'price_cross'; const sy = $('ruleForm').querySelector('[name=symbol]'); if (t === 'price_cross') { if (sy.value === '*') sy.value = S.sym || sy.options[1] && sy.options[1].value; sy.options[0].disabled = true; } else sy.options[0].disabled = false; };
    $('ruleForm').querySelector('[name=type]').onchange = sync; sync();
    $('btAdd').onclick = guard(async () => { await api.addRule(readRule()); toast('Alert added'); await loadState(); });
    $('btBack').onclick = guard(async () => {
      const r = readRule(); let sym = r.symbol === '*' ? (S.sym || S.rows[0].symbol) : r.symbol; $('btOut').textContent = 'Backtesting on ' + sym + '\u2026';
      const o = await api.ruleStats(r, sym);
      if (o.unsupported) { $('btOut').textContent = 'This alert type cannot be backtested.'; return; }
      if (o.error) { $('btOut').textContent = o.error; return; }
      if (!o.stats) { $('btOut').textContent = `Would not have fired in the ${o.bars} candles of history loaded for ${sym}.`; return; }
      $('btOut').innerHTML = `<b>${esc(sym)} \u00b7 ${esc(o.tf)} \u00b7 fired ${o.stats.n} times</b> in ${o.bars} candles. Share of times price then moved the alert's way (vs an ordinary candle):<br>` + o.stats.horizons.filter((h) => h.n).map((h) => `${h.h} candles later: <b>${Math.round(h.hitRate * 100)}%</b> (vs ${Math.round(h.baseline * 100)}%), avg ${pct(h.avgReturn * 100)}`).join('<br>') + (o.stats.n < 20 ? '<br><span class="warn">Only ' + o.stats.n + ' cases: too few to trust.</span>' : '');
    });
    $('clrLog').onclick = guard(async () => { await api.clearLog(); await loadState(); });
    $('ruleList').onclick = guard(async (e) => {
      const d = e.target.closest('[data-del]'), t = e.target.closest('[data-tog]');
      if (d) { await api.deleteRule(d.dataset.del); await loadState(); } else if (t) { await api.toggleRule(t.dataset.tog, t.checked); await loadState(); }
    });
  }
  const st = S.st;
  $('ruleList').innerHTML = st.rules.length ? st.rules.map((r) => `<div class="rule"><input type="checkbox" data-tog="${r.id}" ${r.enabled ? 'checked' : ''} title="On / off"><span class="d ${r.enabled ? '' : 'mut'}">${esc(r.desc)}</span><button class="btn small" data-del="${r.id}" title="Delete">\u2715</button></div>`).join('') : '<div class="mut">No alerts yet.</div>';
  const fmtT = (ts) => new Date(ts * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  $('logList').innerHTML = st.log.length ? st.log.map((a) => `<div class="logrow"><span class="t">${fmtT(a.ts)}</span><span class="b"><span class="${a.dir > 0 ? 'up' : a.dir < 0 ? 'dn' : ''}">${a.dir > 0 ? '\u25b2' : a.dir < 0 ? '\u25bc' : '\u25cf'}</span> <b>${esc(a.symbol)}</b> <span class="mut">${esc(a.tf)}</span><br>${esc(a.text)} <span class="mut">@ \u20b9${inr(a.price)}</span></span></div>`).join('') : '<div class="mut">Nothing has triggered yet.</div>';
}

// ----- settings tab -----
function renderSettings() {
  const st = S.st, k = st.kite, gw = st.groww, tg = st.telegram, el = $('pane-settings');
  const radio = (v, t, d) => `<label class="radio ${st.provider === v ? 'on' : ''}"><input type="radio" name="prov" value="${v}" ${st.provider === v ? 'checked' : ''}> <b>${t}</b><small>${d}</small></label>`;
  el.innerHTML = `<h4>Data source</h4>${radio('yahoo', 'Free (Yahoo Finance)', 'No account needed. Delayed, unofficial, may be rate limited. Best with 20 stocks or fewer.')}${radio('kite', 'Zerodha Kite (live)', 'Real-time prices over your own Kite Connect account. Needs the paid data plan.')}${radio('groww', 'Groww (live)', 'Real-time prices over your own Groww Trading API account. Needs an active Trading API subscription.')}${radio('demo', 'Demo (simulated)', 'Made-up prices so you can try the app any time, even when the market is closed.')}
    <div id="kiteBox" ${st.provider === 'kite' ? '' : 'hidden'}><h4>Zerodha</h4><div class="form">
      ${F('API key', `<input id="kKey" value="${esc(k.apiKey)}" autocomplete="off" spellcheck="false">`)}${F('API secret', `<input id="kSec" type="password" placeholder="${k.hasSecret ? '\u2022\u2022\u2022\u2022\u2022\u2022 saved (type to replace)' : 'paste secret'}" autocomplete="off">`)}
      <div class="f2"><button class="btn" id="kSave">Save</button><button class="btn primary" id="kLogin">Log in to Zerodha</button></div>
      <div class="note">One-time setup at <code>developers.kite.trade</code>: create an app and set its <b>Redirect URL</b> to <code>${esc(k.redirect)}</code>. Log in once each trading day (Zerodha tokens expire around 6 AM). Your key and secret are stored encrypted in Windows encrypted storage and never leave this PC except to Zerodha.</div></div></div>
    <div id="growwBox" ${st.provider === 'groww' ? '' : 'hidden'}><h4>Groww</h4><div class="form">
      ${F('How to log in', `<select id="gMethod"><option value="totp" ${gw.method === 'totp' ? 'selected' : ''}>TOTP: the app logs in by itself each day</option><option value="approval" ${gw.method === 'approval' ? 'selected' : ''}>API key + secret: approve on groww.in each day</option><option value="token" ${gw.method === 'token' ? 'selected' : ''}>Paste today's access token</option></select>`)}
      <div id="gKeyRow" class="form">${F('API key (for TOTP: the TOTP token)', `<input id="gKey" type="password" placeholder="${gw.hasKey ? '\u2022\u2022\u2022\u2022\u2022\u2022 saved (type to replace)' : 'paste key'}" autocomplete="off">`)}${F('Secret (for TOTP: the TOTP secret)', `<input id="gSec" type="password" placeholder="${gw.hasSecret ? '\u2022\u2022\u2022\u2022\u2022\u2022 saved (type to replace)' : 'paste secret'}" autocomplete="off">`)}</div>
      <div id="gTokRow">${F('Access token', `<input id="gTok" type="password" placeholder="${gw.hasToken ? '\u2022\u2022\u2022\u2022\u2022\u2022 saved (type to replace)' : 'paste access token'}" autocomplete="off">`)}</div>
      <div class="f2"><button class="btn" id="gSave">Save</button><button class="btn primary" id="gLogin">Log in to Groww</button></div>
      <div class="note">Create your key at <code>groww.in/trade-api/api-keys</code> (you need an active Trading API subscription; check Groww for the current price). <b>TOTP:</b> choose Generate TOTP token, paste the token as the API key and its secret as the secret; the app then logs in by itself every morning. <b>Key + secret:</b> press Approve next to the key on that page each day, then Log in. <b>Token:</b> generate an access token there and paste it (it expires around 6 AM). Everything is stored encrypted in Windows encrypted storage and goes only to Groww.${gw.loggedIn ? ' <b>Logged in for today.</b>' : ''}</div></div></div>
    <h4>Notifications</h4><label><input type="checkbox" id="nMac" style="width:auto" ${st.notify ? 'checked' : ''}> Windows notification with sound</label> <button class="btn small" id="nTest" style="float:right">Test</button>
    <h4>Telegram (alerts on your phone)</h4><div class="form">
      ${F('Bot token (from @BotFather)', `<input id="tToken" type="password" placeholder="${tg.hasToken ? '\u2022\u2022\u2022\u2022\u2022\u2022 saved (type to replace)' : '123456:ABC\u2026'}" autocomplete="off">`)}
      ${F('Chat ID', `<input id="tChat" value="${esc(tg.chatId)}" placeholder="auto-detect after messaging your bot">`)}
      <label><input type="checkbox" id="tOn" style="width:auto" ${tg.enabled ? 'checked' : ''}> Send alerts to Telegram</label>
      <div class="f2"><button class="btn" id="tSave">Save</button><button class="btn" id="tDetect">Detect chat ID</button></div><button class="btn" id="tTest">Send test message</button>
      <div class="note">Create a bot with @BotFather in Telegram, paste its token, send your bot any message, then press Detect chat ID.</div></div>
    <h4>Sector lists</h4><button class="btn" id="lReset">Reset sector lists to defaults</button><div class="note">Restores the built-in sector and cap-tier lists (My Watchlist is not touched). The lists are a starter set compiled from memory: a symbol that no longer loads shows "err", remove it with the x. Tiers are approximate.</div>
    <div class="note warn" style="margin-top:16px">Chart signals and alerts are tools for your own analysis, not investment advice or predictions. This app never places orders.</div>`;
  el.querySelectorAll('[name=prov]').forEach((r) => (r.onchange = guard(async () => { await api.setProvider(r.value); await loadState(); if (OT.chart) { OT.chart.state.sig = ''; OT.chart.state.symSig = ''; } rowSig = ''; refreshChart(); renderSettings(); })));
  $('kSave').onclick = guard(async () => { const o = await api.saveKite({ apiKey: $('kKey').value, apiSecret: $('kSec').value }); toast(o && o.warning ? o.warning : 'Saved'); await loadState(); renderSettings(); });
  $('kLogin').onclick = guard(async () => { await api.saveKite({ apiKey: $('kKey').value, apiSecret: $('kSec').value }); await api.kiteLogin(); toast('Zerodha login opened in your browser'); });
  const gShow = () => { const m = $('gMethod').value; $('gKeyRow').hidden = m === 'token'; $('gTokRow').hidden = m !== 'token'; };
  $('gMethod').onchange = gShow; gShow();
  const gForm = () => ({ method: $('gMethod').value, apiKey: $('gKey').value, secret: $('gSec').value, token: $('gTok').value });
  $('gSave').onclick = guard(async () => { const o = await api.saveGroww(gForm()); toast(o && o.warning ? o.warning : 'Saved'); await loadState(); renderSettings(); });
  $('gLogin').onclick = guard(async () => { await api.saveGroww(gForm()); await api.growwLogin(); toast('Logged in to Groww'); await loadState(); renderSettings(); });
  $('lReset').onclick = guard(async () => { if (!confirm('Reset all sector lists to the built-in defaults? Your edits to them will be lost.')) return; await api.resetLists(); S.sym = null; rowSig = ''; listSig = ''; await loadState(); toast('Sector lists reset'); });
  $('nMac').onchange = guard(() => api.setNotify($('nMac').checked)); $('nTest').onclick = guard(() => api.testNotify());
  const saveTg = () => api.saveTelegram({ token: $('tToken').value, chatId: $('tChat').value, enabled: $('tOn').checked });
  $('tSave').onclick = guard(async () => { await saveTg(); toast('Saved'); await loadState(); renderSettings(); });
  $('tDetect').onclick = guard(async () => { await saveTg(); $('tChat').value = await api.detectTelegram(); toast('Chat ID found'); });
  $('tTest').onclick = guard(async () => { await saveTg(); await api.testTelegram(); toast('Test message sent. Check Telegram.'); });
}

// ---------------- state + loops ----------------
async function loadState() { S.st = await api.state(); S.view = S.st.view; renderRows(S.st.rows); renderLists(); if (S.tab === 'alerts' && $('ruleList')) renderAlerts(false); }
function badges(t) {
  const s = t.status, b = $('srcBadge');
  b.textContent = s.message || s.state; b.className = 'badge ' + (s.state === 'ok' ? 'ok' : s.state === 'error' ? 'err' : 'warn'); b.style.cursor = s.state === 'ok' ? '' : 'pointer';
  const m = $('mktBadge'); m.textContent = t.market ? 'NSE open' : 'NSE closed'; m.className = 'badge ' + (t.market ? 'ok' : '');
  $('feedMsg').textContent = s.feed || '';
}
$('srcBadge').onclick = () => { if (S.st && S.st.status.state !== 'ok') showTab('settings'); };
async function loop() { try { const t = await api.tick(); badges(t); S.view = t.view; renderRows(t.rows); renderLists(); pickDefault(t.rows); S.lastSetups = t.setups; renderSetups(t.setups); } catch (e) {} }
api.onAlert(async (a) => { toast(`${a.dir > 0 ? '\u25b2' : a.dir < 0 ? '\u25bc' : '\u25cf'} ${a.symbol}: ${a.text}`); await loadState(); });
api.onRules(() => loadState().then(refreshChart)); api.onStatus((s) => { if (S.st) { S.st.status = s; } $('feedMsg').textContent = s.feed || ''; });
api.onSelect((s) => { if (OT.chart) selectSym(s); });
window.addEventListener('load', async function init() { // wait until chart.js and draw.js have run
  await loadState(); badges({ status: S.st.status, market: S.st.market }); pickDefault(S.st.rows); showTab('signals');
  setInterval(loop, 2000); setInterval(refreshChart, 2000); setInterval(() => refreshSignals(false), 5000);
});
})();
