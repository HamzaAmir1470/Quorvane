import test from 'node:test';
import assert from 'node:assert/strict';
import { rejection } from '../risk.js';
test('manage-only mode refuses every new trade', () => assert.match(rejection({ settings: { manage_only: true }, positions: [] }, { symbol: 'BTCUSDT', equity: 1000, available: 1000, newRisk: 1 }), /manage-only/));
