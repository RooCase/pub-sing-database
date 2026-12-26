import test from 'node:test';
import assert from 'node:assert/strict';
import { lookups } from '../src/text.js';

const title = (song) => { const [[, a], [, b]] = lookups(song); const t = new URL(a).searchParams.get('song'); assert.equal(new URL(b).searchParams.get('query'), t); return t; };
test('titles are cleaned up for other sites', () => {
  assert.equal(title('Barrett’s Privateers'), "Barrett's Privateers");
  assert.equal(title('Rolling Home (Round Goes the Wheel of Fortune)'), 'Rolling Home');
  assert.equal(title('Star Carol/Twas On A Night Like This'), 'Star Carol');
  assert.equal(title('“Bold Riley”'), 'Bold Riley');
  assert.equal(title('(Going Back to) Weldon'), 'Weldon');
  assert.equal(title('R&B & Rum? #1'), 'R&B & Rum? #1');
});
test('songs without words link to places that may have them', async () => {
  const { findWords } = await import('../src/text.js'), q = (t, w) => findWords(t, w).map(([, u]) => new URL(u).searchParams.get('q'));
  assert.deepEqual(q("Sailor's Prayer (Tom Lewis)", 'Tom Lewis'), ["Sailor's Prayer Tom Lewis", '"Sailor\'s Prayer" Tom Lewis lyrics']); assert.deepEqual(q('Row On', 'trad.'), ['Row On', '"Row On" lyrics']); assert.deepEqual(q('Rosebud in June'), ['Rosebud in June', '"Rosebud in June" lyrics']); assert.equal(q('Old Fid', 'words: Bill Lowndes; tune: trad.')[0], 'Old Fid Bill Lowndes');
});
