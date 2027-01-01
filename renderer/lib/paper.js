'use strict';
(function (root) {
  // Virtual money only. state: { cash, open: [{symbol, qty, price, note, at}], closed: [...] }
  const fresh = () => ({ cash: 100000, open: [], closed: [] });
  function buy(s, symbol, qty, price, note, at) {
    if (!(qty >= 1) || !Number.isInteger(qty) || !(price > 0)) return 'Enter a whole quantity';
    if (qty * price > s.cash) return 'Not enough virtual cash';
    s.cash -= qty * price; s.open.push({ symbol, qty, price, note, at }); return '';
  }
  function sell(s, i, price, at) {
    const [t] = s.open.splice(i, 1); s.cash += t.qty * price;
    s.closed.unshift({ ...t, exit: price, exitAt: at, pnl: (price - t.price) * t.qty });
  }
  const stats = (s) => ({ n: s.closed.length, wins: s.closed.filter((t) => t.pnl > 0).length, pnl: s.closed.reduce((a, t) => a + t.pnl, 0) });
  const api = { fresh, buy, sell, stats };
  if (typeof module !== 'undefined') module.exports = api; else root.PAPER = api;
})(this);
