import test from 'node:test';
import assert from 'node:assert/strict';
import { typedWriters, writerParts } from '../src/authors.js';
test('words and tune can have different writers, and trad. is not a person', () => {
  assert.deepEqual(writerParts('words: Austin John Marshall; tune: trad.'), [{ label: 'Words', trad: false, names: ['Austin John Marshall'] }, { label: 'Tune', trad: true, names: [] }]);
  assert.deepEqual(typedWriters('words: Jacqueline Steiner and Bess Lomax Hawes; tune: Henry Clay Work'), ['Jacqueline Steiner', 'Bess Lomax Hawes', 'Henry Clay Work']);
  assert.deepEqual(typedWriters('traditional'), []); assert.equal(writerParts('trad')[0].trad, true); assert.deepEqual(writerParts(' ; '), []); assert.deepEqual(typedWriters('Pete Seeger; Lee Hays'), ['Pete Seeger', 'Lee Hays']);
});
