'use strict';
const test = require('node:test');
const assert = require('node:assert');
const PF = require('../renderer/lib/portfolio');

test('portfolio: profit, percentage and unpriced holdings', () => {
  const p = PF.summarise([{ symbol: 'A', qty: 10, buy: 100 }, { symbol: 'B', qty: 1, buy: 50 }], { A: 110 });
  assert.strictEqual(p.pnl, 100);
  assert.ok(Math.abs(p.pct - 10) < 1e-9);
  assert.strictEqual(p.rows[1].pnl, null);
});

test('portfolio: CSV skips header and bad lines', () => {
  assert.deepStrictEqual(PF.parseCsv('symbol,quantity,buy_price\ntcs,2,3000\nbad,0,1'), [{ symbol: 'TCS', qty: 2, buy: 3000 }]);
});
