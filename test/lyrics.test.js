import test from 'node:test';
import assert from 'node:assert/strict';
import { songsWithWords, wordsFor } from '../src/lyrics.js';
import { songPage } from '../src/views.js';

const page = async (song_key) => String(await songPage([{ song: 'A Song', song_key, credit: '', comment: '', singer: 'Ann', date: '2026-01-01', slug: 'merlins', venue: 'Zoom' }], false));
test('only the songs meant to have words get them', async () => {
  assert.equal(songsWithWords().length, 10);
  assert.equal(wordsFor('study-war-no-more'), wordsFor('down-by-the-riverside'));
  assert.match(await page('amazing-grace'), /Show the words[^]*Amazing grace, how sweet the sound/);
  for (const key of ['lean-on-me', 'chariots', 'blowin-in-the-wind']) assert.doesNotMatch(await page(key), /Show the words/);
});
