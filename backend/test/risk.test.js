import test from 'node:test';
import assert from 'node:assert/strict';
import { updateRisk, positionSize, maxLeverage, liquidationSafe } from '../risk.js';
const state = () => ({ settings: { max_daily_loss: 3, max_drawdown: 8 }, day: '', dayStart: 0, peak: 0, kill: '', scope: '' });
test('daily kill clears next day, drawdown stays', () => {
  const s = state();
  updateRisk(s, 100, 'd1'); updateRisk(s, 96, 'd1'); assert.equal(s.scope, 'DAILY');
  updateRisk(s, 96, 'd2'); assert.equal(s.kill, '');
  updateRisk(s, 91, 'd2'); assert.equal(s.scope, 'DRAWDOWN');
  updateRisk(s, 91, 'd3'); assert.equal(s.scope, 'DRAWDOWN');
});
test('size risks at most the budget, fees included', () => {
  const q = positionSize({ equity: 1000, riskPct: 1, entry: 100, stop: 98, leverage: 3, available: 1000 });
  assert.ok(Math.abs(q * (2 + 0.1) - 10) < 1e-9);
});
test('leverage is capped on the server and stops must sit inside liquidation', () => {
  assert.equal(maxLeverage(), 10);
  assert.equal(liquidationSafe({ entry: 100, stop: 97, leverage: 10 }), true);
  assert.equal(liquidationSafe({ entry: 100, stop: 90, leverage: 10 }), false);
  assert.equal(liquidationSafe({ entry: 100, stop: 90, leverage: 50 }), false);
});
test('a 5 USDT account can size a minimum-notional trade with leverage', () => {
  assert.ok(positionSize({ equity: 5, riskPct: 1, entry: 100, stop: 99.5, leverage: 3, available: 5 }) * 100 >= 5);
});
