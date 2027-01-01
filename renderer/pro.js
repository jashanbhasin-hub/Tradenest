'use strict';
// Bar replay, paper trading with a journal, and a less crowded toolbar
(function () {
  const { S, $, esc, inr, cls, toast } = window.OT, OT = window.OT, P = window.PAPER;

  // ---- replay: the chart only receives candles up to `end` ----
  let end = null, total = 0, timer = null, key = '';
  OT.replayCut = (p) => {
    if (end != null && p.symbol + p.tf !== key) stop();
    total = p.bars.length; key = p.symbol + p.tf;
    if (end == null) return p;
    const bars = p.bars.slice(0, end), t = bars[bars.length - 1].t;
    // support/resistance and plan lines come from later candles, so hide them
    return { ...p, bars, last: bars[bars.length - 1].c, markers: p.markers.filter((m) => m.t <= t), levels: [], priceLines: [] };
  };
  const redraw = () => { OT.chart.state.sig = ''; OT.chart.refresh(); };
  const pause = () => { clearInterval(timer); timer = null; $('rpPlay').textContent = 'Play'; };
  const step = () => { if (end >= total) return pause(); end++; redraw(); };
  function stop() { pause(); end = null; $('replayBar').hidden = true; }
  $('rpBtn').onclick = () => { if (end != null) { stop(); return redraw(); } if (total < 80) return toast('Not enough candles to replay'); end = total - 60; $('replayBar').hidden = false; redraw(); };
  $('rpStep').onclick = step;
  $('rpPlay').onclick = () => { if (timer) return pause(); timer = setInterval(step, 800); $('rpPlay').textContent = 'Pause'; };
  $('rpExit').onclick = () => { stop(); redraw(); };

  // ---- paper trading ----
  let st; try { st = JSON.parse(localStorage.getItem('paper')) || P.fresh(); } catch { st = P.fresh(); }
  const save = () => { try { localStorage.setItem('paper', JSON.stringify(st)); } catch { toast('Could not save'); } draw(); };
  const price = () => { const b = OT.getBars(); return b.length ? b[b.length - 1].c : null; };
  const when = () => new Date().toLocaleDateString('en-IN') + (end != null ? ' (replay)' : '');
  function draw() {
    const s = P.stats(st), now = price();
    $('ppTitle').textContent = `Paper trading: ${S.sym} at ₹${inr(now)}`;
    $('ppSum').innerHTML = `Virtual cash ₹${inr(st.cash)} · Closed trades ${s.n} · Wins ${s.wins} · <span class="${cls(s.pnl)}">P/L ₹${inr(s.pnl)}</span>`;
    // a position can only be closed at the price of the stock and mode on screen
    $('ppOpen').innerHTML = st.open.map((t, i) => `<tr><td>${esc(t.symbol)}</td><td>${t.qty} @ ${inr(t.price)}</td><td>${esc(t.note)}</td><td>${t.symbol === S.sym && t.at.includes('replay') === (end != null) ? `<button class="btn" data-i="${i}">Sell</button>` : 'open its chart to sell'}</td></tr>`).join('') || '<tr><td>No open trades</td></tr>';
    $('ppLog').innerHTML = st.closed.map((t) => `<tr><td>${esc(t.exitAt)}</td><td>${esc(t.symbol)} × ${t.qty}</td><td>${inr(t.price)} → ${inr(t.exit)}</td><td class="${cls(t.pnl)}">${inr(t.pnl)}</td><td>${esc(t.note)}</td></tr>`).join('') || '<tr><td>Nothing yet</td></tr>';
  }
  $('ppBtn').onclick = () => { draw(); $('paper').showModal(); };
  $('ppBuy').onclick = () => { const err = P.buy(st, S.sym, +$('ppQty').value, price(), $('ppNote').value.trim(), when()); if (err) return toast(err); $('ppQty').value = $('ppNote').value = ''; save(); };
  $('ppOpen').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) { P.sell(st, +b.dataset.i, price(), when()); save(); } };

  // ---- less clutter: rarely used buttons sit behind "More", side panel can be hidden ----
  const adv = ['%', 'Log', 'Invert', 'Auto', 'Compare'];
  for (const b of document.querySelectorAll('#center button')) if (adv.includes(b.textContent.replace(/^[＋+]\s*/, '').trim())) b.classList.add('adv');
  $('moreBtn').onclick = () => { const on = $('center').classList.toggle('more'); $('moreBtn').textContent = on ? 'Less' : 'More'; };
  $('focusBtn').onclick = () => { const on = document.querySelector('main').classList.toggle('focus'); $('focusBtn').textContent = on ? 'Show panel' : 'Focus chart'; };
})();
