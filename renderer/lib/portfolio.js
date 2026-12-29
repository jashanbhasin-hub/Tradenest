'use strict';
(function (root) {
  // holdings: [{symbol, qty, buy}], prices: {SYMBOL: last}. Unpriced holdings are left out of the totals.
  function summarise(holdings, prices) {
    let cost = 0, value = 0;
    const rows = holdings.map((h) => {
      const last = prices[h.symbol] ?? null;
      const pnl = last == null ? null : (last - h.buy) * h.qty;
      if (last != null) { cost += h.buy * h.qty; value += last * h.qty; }
      return { ...h, last, pnl, pct: last == null ? null : (last / h.buy - 1) * 100 };
    });
    return { rows, cost, value, pnl: value - cost, pct: cost ? (value / cost - 1) * 100 : 0 };
  }
  // "SYMBOL,quantity,price" per line; header and bad lines are skipped
  const parseCsv = (text) => text.split(/\r?\n/).map((l) => l.split(',').map((c) => c.trim()))
    .filter(([s, q, b]) => s && +q > 0 && +b > 0).map(([s, q, b]) => ({ symbol: s.toUpperCase(), qty: +q, buy: +b }));
  const api = { summarise, parseCsv };
  if (typeof module !== 'undefined') module.exports = api; else root.PF = api;
})(this);
