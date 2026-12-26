// Titles sort without "The", "A" or "An".
import test from 'node:test';
import assert from 'node:assert/strict';
import { byTitle, sortName } from '../public/setlist-text.js';
import { bySinger, bySong, byVenue } from '../src/views.js';

test('leading articles and punctuation are skipped, and nothing else is', () => {
  assert.deepEqual(['The Unicorn', 'A Soldier and a Sailor', 'An Old Song', '“The Fox”', "'Twas", '(When We Go) Rolling Home', 'Then and Now', 'Another One', "A'Rovin", 'A', 'The', 'Archimedes'].map(sortName), ['Unicorn', 'Soldier and a Sailor', 'Old Song', 'Fox”', 'Twas', 'When We Go) Rolling Home', 'Then and Now', 'Another One', "A'Rovin", 'A', 'The', 'Archimedes']);
  assert.deepEqual(['The Unicorn', 'Whitby Fisherman', 'The Band', 'A Soldier', 'Tom', 'Archimedes'].sort(byTitle), ['Archimedes', 'The Band', 'A Soldier', 'Tom', 'The Unicorn', 'Whitby Fisherman']);
});
test('ties follow the same rule for songs and venues, but not for people', () => {
  const row = (x) => ({ singer: x, song: x, song_key: x, venue: x }), order = (groups) => groups.map((g) => g.label), names = ['The Zoo', 'Moss', 'The Barn', 'An Tran'].map(row);
  assert.deepEqual(order(bySong(names)), ['The Barn', 'Moss', 'An Tran', 'The Zoo']); assert.deepEqual(order(byVenue(names)), ['The Barn', 'Moss', 'An Tran', 'The Zoo']); assert.deepEqual(order(bySinger(names)), ['An Tran', 'Moss', 'The Barn', 'The Zoo']);
});
