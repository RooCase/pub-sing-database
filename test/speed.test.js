import test from 'node:test';
import assert from 'node:assert/strict';
import { memo } from '../src/memo.js';

test('memo works each text out once, and starts over when full', () => {
  let runs = 0; const loud = memo((t) => { runs++; return t.toUpperCase(); }, 2);
  assert.deepEqual([loud('a'), loud('a'), loud('b')], ['A', 'A', 'B']); assert.equal(runs, 2);
  assert.equal(loud('c'), 'C'); assert.equal(loud('a'), 'A'); assert.equal(runs, 4);
});
test('memo is safe to hand to map', () => assert.deepEqual(['x', 'x'].map(memo((t) => t + t)), ['xx', 'xx']));
