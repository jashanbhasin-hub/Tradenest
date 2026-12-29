'use strict';
// Portfolio, dark mode, plain-language tips, first-run guide
(function () {
  const { api, S, $, esc, inr, pct, cls, toast, guard } = window.OT;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('Could not save'); } };
  let held = read('holdings', []); const prices = read('prices', {});

  const dark = (on) => { document.documentElement.classList.toggle('dark', on); write('dark', on); };
  dark(read('dark', false));
  $('darkBtn').onclick = () => dark(!read('dark', false));

  function draw() {
    for (const r of S.rows) if (r.last != null) prices[r.symbol] = r.last;
    write('prices', prices);
    const p = window.PF.summarise(held, prices);
    $('pfTotal').innerHTML = `Invested ₹${inr(p.cost)} · Now ₹${inr(p.value)} · <b class="${cls(p.pnl)}">${p.pnl >= 0 ? 'Profit' : 'Loss'} ₹${inr(Math.abs(p.pnl))} (${pct(p.pct)})</b>`;
    $('pfRows').innerHTML = p.rows.map((r, i) => `<tr><td>${esc(r.symbol)}</td><td>${r.qty}</td><td>${inr(r.buy)}</td><td>${inr(r.last)}</td><td class="${cls(r.pnl)}">${inr(r.pnl)}</td><td class="${cls(r.pct)}">${pct(r.pct)}</td><td><button class="btn" data-i="${i}" title="Remove">✕</button></td></tr>`).join('') || '<tr><td colspan="7">No holdings yet. Add one above.</td></tr>';
  }
  const save = () => { write('holdings', held); draw(); };
  $('pfBtn').onclick = () => { draw(); $('pf').showModal(); };
  setInterval(() => { if ($('pf').open) draw(); }, 3000);
  $('pfRows').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) { held.splice(+b.dataset.i, 1); save(); } };

  // Adding to the watchlist is what makes the app fetch a price
  async function addHoldings(list) {
    let skipped = 0;
    for (const h of list) {
      const hit = (await api.search(h.symbol)).find((x) => x.symbol === h.symbol);
      if (!hit) { skipped++; continue; }
      await api.addSymbol({ symbol: hit.symbol, name: hit.name });
      held.push(h);
    }
    await window.OT.loadState(); save();
    if (skipped) toast(`${skipped} symbol(s) not found`);
  }
  $('pfAdd').onclick = guard(async () => {
    const list = window.PF.parseCsv([$('pfSym').value, $('pfQty').value, $('pfBuy').value].join(','));
    if (!list.length) return toast('Enter a symbol, quantity and buy price');
    await addHoldings(list); $('pfSym').value = $('pfQty').value = $('pfBuy').value = '';
  });
  $('pfExport').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['symbol,quantity,buy_price\n' + held.map((h) => `${h.symbol},${h.qty},${h.buy}`).join('\n')], { type: 'text/csv' }));
    a.download = 'tradenest-portfolio.csv'; a.click();
  };
  $('pfImport').onchange = guard(async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const list = window.PF.parseCsv(await f.text()); e.target.value = '';
    held = []; await addHoldings(list);
  });

  const TIPS = { RSI: 'RSI: how fast price has risen or fallen (0-100). Above 70 is high, below 30 is low.', MACD: 'MACD: shows whether momentum is turning up or down.', EMA: 'EMA: average price that gives recent days more weight.', Supertrend: 'Supertrend: a line that flips when the trend changes.', Bollinger: 'Bollinger Bands: the usual price range around the average.', ADX: 'ADX: how strong the trend is, up or down.', 'Support/Resist': 'Price levels where the stock has often stopped or turned.' };
  document.addEventListener('mouseover', (e) => {
    const el = e.target; if (el.title || el.children.length > 1) return;
    const k = Object.keys(TIPS).find((t) => el.textContent.length < 80 && el.textContent.includes(t));
    if (k) el.title = TIPS[k];
  });

  $('helpBtn').onclick = () => $('guide').showModal();
  if (!read('seenGuide', false)) { $('guide').showModal(); write('seenGuide', true); }
})();
