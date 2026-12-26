import test from 'node:test';
import assert from 'node:assert/strict';
import { findBreaks, isBreak, markBreaks } from '../src/breaks.js';
import { parseSetlist } from '../public/setlist-text.js';
import { facebookText, rssFeed } from '../src/text.js';

const rows = [['Nat Cole', 'Malpas Wassail'], ['Roo Cole', 'John Ball'], ['Doug McNabb', 'Chariots'], ['Nat Cole', 'The King']].map(([singer, song]) => ({ singer, song, credit: '' }));
test('knows a break when it sees one', () => {
  for (const l of ['BREAK', '- break -', '[break]', '11.    Intermission', 'Second half:', 'Break at the half', 'BREAK BREAK BREAK']) assert.ok(isBreak(l), l);
  for (const l of ['Break of Day - Nat', 'First half:', 'The Second Half of the Night - Ann']) assert.ok(!isBreak(l), l);
});
test('marks the song after the break, past a heading', () => {
  const text = 'What was sung:\nMalpas Wassail - Nat Cole\nJon Ball - Roo\nBREAK\nSecond half:\nChariots - Doug\nThe King - Nat Cole';
  assert.deepEqual(findBreaks(rows, text), { at: [2], lost: 0 });
  assert.deepEqual(markBreaks(rows, text).map((r) => r.after_break), [0, 0, 1, 0]);
});
test('a break with nothing after it is left off', () => {
  assert.deepEqual(findBreaks(rows.slice(0, 2), 'Malpas Wassail - Nat Cole\nJohn Ball - Roo\nBREAK').at, []);
});
test('a pasted list keeps its break, and it shows where the list is shared', () => {
  const { rows: read, unread } = parseSetlist('Nat – A Song\nBREAK\nDoug – B Song\nRoo – C Song');
  assert.deepEqual(unread, []); assert.deepEqual(read.map((r) => r.after_break ?? 0), [0, 1, 0]);
  const text = facebookText({ intro: '', rows: read });
  assert.match(text, /A Song\n\nBREAK\n\nDoug – B Song/); assert.deepEqual(parseSetlist(text).rows.map((r) => r.after_break ?? 0), [0, 1, 0]);
  const feed = rssFeed('https://x', [{ slug: 'a', date: '2026-01-01', title: 'T', name: 'N', intro: '', published_at: '2026-01-01T00:00:00Z', rows: read }]);
  assert.ok(feed.includes('&lt;p&gt;Break&lt;/p&gt;&lt;ol start=&quot;2&quot;&gt;'));
});
