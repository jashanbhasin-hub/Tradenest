'use strict';
// "Themes & Compounders" window: themes with multi-year tailwinds and a scored shortlist of companies that could grow to Rs 1,000 Cr PAT.
(() => {
const OT = window.OT, TH = window.TH, { $, esc, toast, guard, api } = OT;
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
const T = { theme: 'all', sel: null, w: ls.get('ot.th.w', null) || { ...TH.DEFAULT_W }, ov: ls.get('ot.th.ov', {}), custom: ls.get('ot.th.custom', []), shown: [], editNew: false };
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const cr = (x) => (x == null ? '\u2014' : Math.round(x).toLocaleString('en-IN'));
const all = () => [...TH.CANDS, ...T.custom].map((c) => { const o = T.ov[c.sym] || {}; return { ...c, pat: 'pat' in o ? o.pat : c.pat, prev: 'prev' in o ? o.prev : c.prev, s: o.s || c.s, edited: !!T.ov[c.sym], custom: T.custom.includes(c) }; });
const rows = () => {
  const lo = num($('thLo').value) ?? 0, hi = num($('thHi').value) ?? 1e9, g = num($('thG').value) || 25, un = $('thUn').checked;
  return all().filter((c) => (T.theme === 'all' || c.theme === T.theme) && (c.pat == null ? un : TH.inBand(c.pat, lo, hi))).map((c) => { const sc = TH.score(c.s, T.w); return { ...c, sc, v: TH.verdict(c.s, sc), n5: c.pat ? TH.needCagr(c.pat, 5) : null, n3: c.pat ? TH.needCagr(c.pat, 3) : null, yrs: c.pat ? TH.yearsAt(c.pat, g) : null, yoy: c.pat && c.prev ? (c.pat / c.prev - 1) * 100 : null, g }; })
    .sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1));
};
const dots = (n) => '\u25cf'.repeat(n) + '\u25cb'.repeat(5 - n);
const vcls = (v) => (v === 'Strong candidate' ? 'up' : v === 'Promising, verify' ? 'warn2' : 'mut');
function render() {
  const lo = num($('thLo').value) ?? 0, hi = num($('thHi').value) ?? 1e9, a = all();
  $('thThemes').innerHTML = `<div class="trow ${T.theme === 'all' ? 'on' : ''}" data-t="all"><b>All themes</b></div>` + TH.THEMES.map((t) => `<div class="trow ${T.theme === t.id ? 'on' : ''}" data-t="${t.id}"><b>${esc(t.name)}</b><span class="dots">${dots(t.strength)}</span><em>${a.filter((c) => c.theme === t.id && TH.inBand(c.pat, lo, hi)).length} in band</em></div>`).join('');
  $('thW').innerHTML = TH.DIMS.map(([k, l]) => `<label class="thf">${l}<input type="range" data-w="${k}" min="0" max="50" value="${T.w[k]}"><span>${T.w[k]}</span></label>`).join('');
  T.shown = rows();
  $('thCount').textContent = `${T.shown.filter((r) => r.pat != null).length} companies in the PAT band` + (T.shown.some((r) => r.pat == null) ? `, ${T.shown.filter((r) => r.pat == null).length} not yet researched` : '');
  const g = T.shown[0] ? T.shown[0].g : 25;
  $('thTable').innerHTML = `<thead><tr><th>Company</th><th>FY26 PAT</th><th>vs FY25</th><th>Needs / yr (5y)</th><th>Years at ${g}%</th><th title="Management quality">Mgmt</th><th title="Scalability">Scale</th><th title="Balance sheet">B/S</th><th title="Earnings visibility">Visib.</th><th>Score</th><th>Verdict</th></tr></thead><tbody>` +
    (T.shown.map((r) => `<tr data-s="${esc(r.sym)}" class="${T.sel === r.sym ? 'on' : ''}"><td><b>${esc(r.sym)}</b><br><span class="mut">${esc(r.name)} \u00b7 ${esc((TH.THEMES.find((t) => t.id === r.theme) || {}).name || '')}</span></td><td>${r.pat == null ? '<span class="mut">not set</span>' : '\u20b9' + cr(r.pat) + ' Cr'}</td><td class="${r.yoy == null ? 'mut' : r.yoy >= 0 ? 'up' : 'dn'}">${r.yoy == null ? '\u2014' : (r.yoy >= 0 ? '+' : '') + r.yoy.toFixed(0) + '%'}</td><td>${r.n5 == null ? '\u2014' : r.n5.toFixed(0) + '%'}</td><td>${r.yrs == null ? '\u2014' : r.yrs.toFixed(1)}</td>${['m', 'c', 'b', 'v'].map((k) => `<td>${r.s ? r.s[k] : '\u2014'}</td>`).join('')}<td><b>${r.sc == null ? '\u2014' : r.sc}</b></td><td class="${vcls(r.v)}">${r.v}</td></tr>`).join('') || '<tr><td colspan="11" class="mut" style="padding:14px">No companies match: widen the PAT range or tick "Show names not yet researched".</td></tr>') + '</tbody>';
  detail();
}
function detail() {
  const r = T.editNew ? { sym: '', name: '', theme: T.theme === 'all' ? 'ai' : T.theme, pat: null, prev: null, s: { m: 3, c: 3, b: 3, v: 3 }, facts: [], risk: '', next: '', isNew: true } : T.shown.find((x) => x.sym === T.sel) || all().find((x) => x.sym === T.sel);
  const th = r && TH.THEMES.find((t) => t.id === r.theme);
  if (!r) { $('thDetail').innerHTML = th ? '' : `<div class="note">Select a company to see the reasoning, risks and what to verify. Select a theme on the left to read why it may have a tailwind.</div>`; }
  const tt = T.theme !== 'all' ? TH.THEMES.find((t) => t.id === T.theme) : null;
  const themeBox = tt ? `<div class="tbox"><b>${esc(tt.name)}</b> <span class="dots">${dots(tt.strength)}</span><p>${esc(tt.why)}</p><p><span class="mut">Track:</span> ${esc(tt.watch)}</p><p><span class="mut">Risk:</span> ${esc(tt.risk)}</p></div>` : '';
  if (!r) { $('thDetail').innerHTML = themeBox + srcBox(); return; }
  const sc = r.s ? TH.score(r.s, T.w) : null, wk = r.s ? TH.weakest(r.s) : null, sv = r.s || { m: '', c: '', b: '', v: '' };
  const verified = TH.CANDS.some((c) => c.sym === r.sym && c.pat != null) && !r.edited;
  $('thDetail').innerHTML = themeBox + `<div class="dbox"><div class="dh"><b>${r.isNew ? 'Add a company' : esc(r.sym) + ' \u00b7 ' + esc(r.name)}</b>${verified ? '<span class="tag">FY26 PAT verified from results coverage</span>' : r.edited || r.custom ? '<span class="tag warn">Your numbers</span>' : ''}<span class="sp"></span>${r.isNew ? '' : `<button class="btn small" data-a="chart">Open chart</button><button class="btn small" data-a="scr">Screener</button>`}</div>
    ${r.facts && r.facts.length ? `<ul>${r.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    ${r.risk ? `<p><span class="dn">Risk:</span> ${esc(r.risk)}</p>` : ''}<p><span class="mut">Verify next:</span> ${esc(r.next || 'Check the latest results, promoter holding and pledges, cash flow and debt.')}</p>
    ${wk && sc != null ? `<p class="mut">Weakest area: ${esc(wk.k)} (${wk.v}). To reach \u20b91,000 Cr from \u20b9${cr(r.pat)} Cr the company must compound at about ${TH.needCagr(r.pat, 3).toFixed(0)}% a year for 3 years, ${TH.needCagr(r.pat, 4).toFixed(0)}% for 4 or ${TH.needCagr(r.pat, 5).toFixed(0)}% for 5.</p>` : ''}
    <div class="edit"><span class="mut">Your numbers and scores (1 = weak, 5 = strong)</span><div class="eg">
      ${r.isNew ? `<label>Symbol<input id="eSym" placeholder="e.g. KAYNES" style="text-transform:uppercase"></label><label>Name<input id="eName"></label><label>Theme<select id="eTheme">${TH.THEMES.map((t) => `<option value="${t.id}" ${t.id === r.theme ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
      <label>FY26 PAT (Rs Cr)<input id="ePat" type="number" value="${r.pat ?? ''}"></label><label>FY25 PAT (Rs Cr)<input id="ePrev" type="number" value="${r.prev ?? ''}"></label>
      ${TH.DIMS.map(([k, l]) => `<label>${l}<input data-e="${k}" type="number" min="1" max="5" step="0.5" value="${sv[k]}"></label>`).join('')}
    </div><div class="eb"><button class="btn small primary" data-a="save">${r.isNew ? 'Add' : 'Save my numbers'}</button>${r.edited || r.custom ? '<button class="btn small" data-a="reset">' + (r.custom ? 'Delete' : 'Back to default') + '</button>' : ''}</div></div></div>` + srcBox();
  $('thDetail').dataset.sym = r.sym || '';
}
const srcBox = () => `<div class="srcs"><span class="mut">Theme sources consulted:</span> ${TH.SRC.map(([l, u]) => `<a href="#" data-u="${esc(u)}">${esc(l)}</a>`).join(' \u00b7 ')}</div>`;
$('thBtn').onclick = () => { $('thModal').hidden = false; render(); };
$('thClose').onclick = () => { $('thModal').hidden = true; };
$('thThemes').onclick = (e) => { const r = e.target.closest('.trow'); if (r) { T.theme = r.dataset.t; T.sel = null; T.editNew = false; render(); } };
$('thW').oninput = (e) => { const k = e.target.dataset.w; if (!k) return; T.w[k] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value; ls.set('ot.th.w', T.w); T.shown = rows(); render(); };
for (const id of ['thLo', 'thHi', 'thG', 'thUn']) $(id).onchange = render;
$('thTable').onclick = (e) => { const tr = e.target.closest('tr[data-s]'); if (tr) { T.sel = tr.dataset.s; T.editNew = false; render(); } };
$('thAddCo').onclick = () => { T.editNew = true; T.sel = null; render(); $('thDetail').scrollIntoView({ block: 'nearest' }); };
$('thAddAll').onclick = guard(async () => { const items = T.shown.map((r) => ({ symbol: r.sym, name: r.name })); const n = await api.saveList('Compounder candidates', items); await OT.loadState(); toast(`Saved ${n} stocks as the "Compounder candidates" list: pick it in the list drop-down`); });
$('thDetail').onclick = guard(async (e) => {
  const u = e.target.closest('a[data-u]'); if (u) { e.preventDefault(); window.open(u.dataset.u); return; }
  const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a, sym = $('thDetail').dataset.sym;
  if (a === 'chart') { $('thModal').hidden = true; OT.chart.visit(sym, OT.S.tf); }
  else if (a === 'scr') window.open(`https://www.screener.in/company/${encodeURIComponent(sym)}/consolidated/`);
  else if (a === 'save') {
    const s = {}; for (const i of $('thDetail').querySelectorAll('[data-e]')) s[i.dataset.e] = Math.max(1, Math.min(5, num(i.value) ?? 3));
    if (T.editNew) { const sym2 = $('eSym').value.trim().toUpperCase(); if (!/^[A-Z0-9&.\-]{1,20}$/.test(sym2)) throw new Error('Enter an NSE symbol'); if (all().some((c) => c.sym === sym2)) throw new Error(sym2 + ' is already in the list: select it and edit instead'); T.custom.push({ sym: sym2, name: $('eName').value.trim() || sym2, theme: $('eTheme').value, pat: num($('ePat').value), prev: num($('ePrev').value), s, facts: [], risk: '', next: '' }); ls.set('ot.th.custom', T.custom); T.editNew = false; T.sel = sym2; }
    else { T.ov[sym] = { pat: num($('ePat').value), prev: num($('ePrev').value), s }; ls.set('ot.th.ov', T.ov); }
    toast('Saved'); render();
  } else if (a === 'reset') { if (T.custom.some((c) => c.sym === sym)) { T.custom = T.custom.filter((c) => c.sym !== sym); ls.set('ot.th.custom', T.custom); T.sel = null; } else { delete T.ov[sym]; ls.set('ot.th.ov', T.ov); } render(); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('thModal').hidden) $('thModal').hidden = true; });
OT.themes = { state: T, rows, render };
})();
