'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../renderer/lib/paper');

test('paper trading: buy, sell and cash', () => {
  const s = P.fresh();
  assert.strictEqual(P.buy(s, 'TCS', 10, 3000, '', 'x'), '');
  assert.ok(P.buy(s, 'TCS', 100, 3000, '', 'x'));
  P.sell(s, 0, 3100, 'y');
  assert.strictEqual(s.cash, 101000);
  assert.deepStrictEqual(P.stats(s), { n: 1, wins: 1, pnl: 1000 });
});
