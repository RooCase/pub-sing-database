import test from 'node:test';
import assert from 'node:assert/strict';
import { titleBook } from '../src/titles.js';
test('imports use the title as the site writes it, or Chicago capitals if it is new', async () => {
  const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ song: 'The BEAR', n: 1 }] }) }) }) }, book = await titleBook(db);
  assert.equal(book('the bear'), 'The BEAR'); assert.equal(book('leaving of liverpool'), 'Leaving of Liverpool');
});
