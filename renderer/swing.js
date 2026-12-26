'use strict';
// Floating "Swing trades" box: ranked long and short ideas with entry, stop, targets, reasons, back-test evidence and a fundamentals editor.
(() => {
const OT = window.OT, { $, esc, toast, guard, api, inr } = OT;
const S = { dir: 1, data: null, open: new Set(), timer: null };
const p2 = (x) => inr(x, x >= 100 ? 2 : 3);
const card = (it) => {
  const k = it.symbol + it.dir, up = it.dir > 0, p = it.plan, risk = (p.risk / p.entry) * 100, bt = it.bt, f = it.fund || {}, o = S.open.has(k);
  const ev = bt.n ? `${bt.n} past setups: ${(bt.hit * 100).toFixed(0)}% hit target, avg ${bt.avgR >= 0 ? '+' : ''}${bt.avgR.toFixed(1)}R` : 'no history of this setup';
  return `<div class="sw" data-k="${k}" data-s="${esc(it.symbol)}"><div class="t1"><b>${esc(it.symbol)}</b><span class="side ${up ? 'L' : 'S'}">${up ? 'LONG' : 'SHORT'}</span><span class="mut">${esc(it.sector || '')}${it.capTier && it.capTier !== 'Other' ? ' \u00b7 ' + esc(it.capTier) : ''}</span><span class="scr ${it.score >= 75 ? 'up' : ''}">${it.score}</span></div>
    <div class="lv"><div><span>Entry</span>${p2(p.entry)}</div><div><span>Stop</span>${p2(p.stop)}</div><div><span>Target 1 (2R)</span>${p2(p.t1)}</div><div><span>Target 2 (3R)</span>${p2(p.t2)}</div></div>
    <div class="meta">Risk ${risk.toFixed(1)}% \u00b7 about ${p.estDays} days to target 1 \u00b7 ${esc(it.confidence)} \u00b7 ${esc(ev)}</div>
    ${o ? `<div class="det"><ul>${it.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${it.warnings.map((w) => `<div class="wn">\u26a0 ${esc(w)}</div>`).join('')}
      <div class="fe"><span>Fundamentals:</span><input data-f="pat" type="number" placeholder="PAT %" title="PAT growth year on year, %" value="${f.pat ?? ''}"><select data-f="debt" title="Debt trend">${[['', 'debt?'], ['none', 'no debt'], ['reducing', 'reducing'], ['stable', 'stable'], ['rising', 'rising']].map(([v, l]) => `<option value="${v}" ${f.debt === v || (!f.debt && !v) ? 'selected' : ''}>${l}</option>`).join('')}</select><select data-f="guide" title="Management guidance">${[['', 'guidance?'], ['strong', 'strong'], ['neutral', 'neutral'], ['weak', 'weak']].map(([v, l]) => `<option value="${v}" ${f.guide === v || (!f.guide && !v) ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn small" data-a="fund">Save</button></div>
      <div class="acts"><button class="btn small primary" data-a="chart">Chart with levels</button><button class="btn small" data-a="copy">Copy plan</button></div></div>` : '<div class="meta" style="margin-top:4px">Click for the reasons and levels</div>'}</div>`;
};
function render() {
  const d = S.data; if (!d) return; const list = S.dir > 0 ? d.long : d.short, pr = d.progress;
  $('swProg').textContent = pr.running ? `scanning ${pr.done}/${pr.total}` : pr.total ? `${pr.total} scanned` : '';
  const tb = $('swTabs').children; tb[0].textContent = `\u25b2 Long ${d.long.length}`; tb[1].textContent = `\u25bc Short ${d.short.length}`; for (const b of tb) b.classList.toggle('on', +b.dataset.d === S.dir);
  const secs = d.sectors; $('swSec').textContent = secs.length >= 4 ? (S.dir > 0 ? 'Strongest sectors: ' + secs.slice(0, 3).map((x) => `${x.name} (${x.ret >= 0 ? '+' : ''}${x.ret.toFixed(1)}%)`).join(', ') : 'Weakest sectors: ' + secs.slice(-3).reverse().map((x) => `${x.name} (${x.ret >= 0 ? '+' : ''}${x.ret.toFixed(1)}%)`).join(', ')) : 'Sector strength needs more stocks scanned: set the scope to all large caps.';
  $('swList').innerHTML = list.length ? list.map(card).join('') : `<div class="note" style="padding:10px 2px">${pr.running ? 'Scanning\u2026 ideas appear as stocks load.' : 'No stock passes the full checklist right now (trend, fresh trigger, momentum, weekly chart and sector all agreeing). That is normal: waiting is a valid answer.'}</div>`;
}
async function load() { if ($('swBox').hidden) return; if ($('swList').contains(document.activeElement) && document.activeElement.matches('input,select')) return; try { S.data = await api.swing(); render(); } catch (e) { /* retry on the next poll */ } }
$('swBtn').onclick = () => { $('swBox').hidden = !$('swBox').hidden; if (!$('swBox').hidden) load(); };
$('swClose').onclick = () => { $('swBox').hidden = true; };
$('swTabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.dir = +b.dataset.d; render(); } };
$('swList').onclick = guard(async (e) => {
  const c = e.target.closest('.sw'); if (!c) return; const b = e.target.closest('button[data-a]'), it = (S.data ? [...S.data.long, ...S.data.short] : []).find((x) => x.symbol + x.dir === c.dataset.k);
  if (e.target.closest('.fe') && !b) return; if (e.target.closest('.det') && !b) return;
  if (!b) { if (S.open.has(c.dataset.k)) S.open.delete(c.dataset.k); else S.open.add(c.dataset.k); render(); return; }
  if (!it) return; const a = b.dataset.a, p = it.plan;
  if (a === 'chart') { OT.chart.showPlan({ sym: it.symbol, dir: it.dir, entry: p.entry, stop: p.stop, t1: p.t1, t2: p.t2 }); OT.chart.visit(it.symbol, '1d'); }
  else if (a === 'copy') { await navigator.clipboard.writeText(`${it.dir > 0 ? 'LONG' : 'SHORT'} ${it.symbol}: entry ${p2(p.entry)}, stop ${p2(p.stop)}, target 1 ${p2(p.t1)}, target 2 ${p2(p.t2)}, about ${p.estDays} days (checklist score ${it.score})`); toast('Plan copied'); }
  else if (a === 'fund') { const g = (k) => c.querySelector(`[data-f="${k}"]`).value; await api.setFund(it.symbol, { pat: g('pat'), debt: g('debt'), guide: g('guide') }); toast('Fundamentals saved: the ranking will update after the next scan'); setTimeout(load, 1500); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('swBox').hidden && !document.activeElement.matches('input,select')) $('swBox').hidden = true; });
setInterval(load, 5000);
OT.swing = { state: S, load };
})();
