import test from 'node:test';
import assert from 'node:assert/strict';
import { findBreaks, isBreak, markBreaks } from '../src/breaks.js';
import { isAftersing, looksLikeTitle, parseSetlist } from '../public/setlist-text.js';
import { facebookText, rssFeed } from '../src/text.js';

const rows = [['Nat Cole', 'Malpas Wassail'], ['Roo Cole', 'John Ball'], ['Doug McNabb', 'Chariots'], ['Nat Cole', 'The King']].map(([singer, song]) => ({ singer, song, credit: '' }));
test('knows a break when it sees one', () => {
  for (const l of ['BREAK', '- break -', '[break]', '11.    Intermission', 'Second half:', 'Break at the half', 'BREAK BREAK BREAK']) assert.ok(isBreak(l), l);
  for (const l of ['Break of Day - Nat', 'First half:', 'The Second Half of the Night - Ann']) assert.ok(!isBreak(l), l);
});
test('marks the song after the break, past a heading', () => {
  const text = 'What was sung:\nMalpas Wassail - Nat Cole\nJon Ball - Roo\nBREAK\nSecond half:\nChariots - Doug\nThe King - Nat Cole';
  assert.deepEqual(findBreaks(rows, text), { at: [2], after: [], lost: 0 });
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
test('the aftersing is marked, with or without singers, and prose is left out', async () => {
  for (const l of ['AFTERSING', 'after sing .....', 'After sing songs:', 'after-sing', 'Post sings if I was able to catch them:']) assert.ok(isAftersing(l), l);
  for (const l of ['Dawn - After Hours', 'And the aftersing included several favorites.', 'After the Sing Was Over - Nat', 'After Singing All Day']) assert.ok(!isAftersing(l), l);
  assert.ok(!looksLikeTitle('That’s it for this week. See you next Monday!')); assert.ok(looksLikeTitle('Goodbye my Rosie ?'));
  const list = parseSetlist('Nat – A Song\nBREAK\nDoug – B Song\nAFTERSING\nThe Leaving of Liverpool (trad.)\nRoo – C Song\nThanks everyone for coming!');
  assert.deepEqual(list.rows.map((r) => [r.singer, r.song, r.after_break ?? 0]), [['Nat', 'A Song', 0], ['Doug', 'B Song', 1], ['', 'The Leaving of Liverpool', 2], ['Roo', 'C Song', 0]]); assert.equal(list.unread.length, 1);
  assert.match(facebookText({ intro: '', rows: list.rows }), /AFTERSING\n\nThe Leaving of Liverpool/);
  const { readPost } = await import('../src/import.js'), post = readPost('Who sang tonight:\nNat Cole – Malpas Wassail (trad.)\nRoo Cole – John Ball (Sydney Carter)\nBREAK\nDoug McNabb – Chariots (trad.)\nAnn Lee – The King (trad.)\nAFTERSING\nSouth Australia (trad.)\nNorthwest Passage (Stan Rogers)\nThat’s it for this week. See you next Monday!'), read = markBreaks(post.build(post.looksSwapped), 'Nat Cole – Malpas Wassail\nRoo Cole – John Ball\nBREAK\nDoug McNabb – Chariots\nAnn Lee – The King\nAFTERSING\nSouth Australia');
  assert.deepEqual(read.map((r) => [r.song, r.after_break]), [['Malpas Wassail', 0], ['John Ball', 0], ['Chariots', 1], ['The King', 0], ['South Australia', 2], ['Northwest Passage', 0]]); assert.deepEqual(post.alone, []);
});
