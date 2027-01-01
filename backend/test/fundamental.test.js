import test from 'node:test';
import assert from 'node:assert/strict';
import { fuse, parseSignals } from '../fundamental.js';
import { checkEntry } from '../compliance.js';
const tech = { direction: 'LONG', confidence: 0.8, note: '' };
test('fundamentals veto, block and scale', () => {
  assert.equal(fuse(tech, { net: -0.7, scale: 1, blackout: '' }).direction, 'FLAT');
  assert.equal(fuse(tech, { net: 0, scale: 1, blackout: 'CPI' }).direction, 'FLAT');
  assert.ok(fuse(tech, { net: -0.4, scale: 1, blackout: '' }).size < fuse(tech).size);
});
test('bad LLM output is rejected', () => assert.throws(() => parseSignals('{"signals":[{"confidence":5}]}')));
test('dust and halts', () => {
  assert.match(checkEntry({ halts: {} }, 'A', 10), /dust/);
  assert.match(checkEntry({ halts: { A: 'x' } }, 'A', 100), /halted/);
});
