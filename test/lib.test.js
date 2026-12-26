import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSetlist, lastNthMonday } from '../public/setlist-text.js';
import { showSingers } from '../src/names.js';
import { songKey, rssFeed, facebookText } from '../src/text.js';
import { LIST } from './example-list.js';

test('reads the whole Merlin’s post', () => {
  const { rows, unread } = parseSetlist(LIST);
  assert.equal(rows.length, 18);
  assert.deepEqual(unread, []);
  assert.deepEqual(rows[4], { singer: 'Tim Denham', song: 'Lord of the Dance', credit: 'Words: Sydney Carter; Music: Joseph Brackett' });
  assert.equal(facebookText({ intro: '', rows }), `Who sang what was as follows:\n\n${LIST}`);
});
test('handles hyphens, numbering, nesting and unreadable lines', () => {
  const { rows, unread } = parseSetlist('1. Mary-Jane Lee - Haul-Away Joe\nBo — Song (Live) (Smith (arr. Jones))\nWhat a night!');
  assert.deepEqual(rows, [{ singer: 'Mary-Jane Lee', song: 'Haul-Away Joe', credit: '' }, { singer: 'Bo', song: 'Song (Live)', credit: 'Smith (arr. Jones)' }]);
  assert.deepEqual(unread, ['What a night!']);
});
test('finds the latest nth Monday', () => {
  assert.equal(lastNthMonday(3, '2026-12-23'), '2026-12-21');
  assert.equal(lastNthMonday(3, '2026-12-21'), '2026-12-21');
  assert.equal(lastNthMonday(4, '2026-12-23'), '2026-11-23');
  assert.equal(lastNthMonday(4, '2027-01-02'), '2026-12-28');
  assert.equal(lastNthMonday(1, '2026-06-30'), '2026-06-01');
});
test('shows names by default and by choice', () => {
  const none = new Map();
  assert.equal(showSingers('Steven J Levitt', none, 'site'), 'Steven J Levitt');
  assert.equal(showSingers('Steven J Levitt', none, 'facebook'), 'Steven J Levitt');
  assert.equal(showSingers('Wyrm', none, 'site'), 'Wyrm');
  assert.equal(showSingers('', none, 'site'), '');
  const c = new Map([['nat cole', 'hidden'], ['roo cole', 'first'], ['sandy anders', 'initial'], ['steven j levitt', 'initial']]);
  assert.equal(showSingers('Nat Cole, Roo Cole, and Sandy Anders', c, 'site'), 'A singer, Roo and Sandy A.');
  assert.equal(showSingers('Nat Cole', c, 'facebook'), 'A singer');
  for (const where of ['site', 'facebook']) assert.equal(showSingers('Steven J Levitt', c, where), 'Steven L.');
});
test('groups song spellings', () => {
  assert.equal(songKey('The Cutty Wren'), songKey('Cutty Wren'));
  assert.equal(songKey('’Twas on a Night'), songKey('Twas on a night'));
  assert.equal(songKey('The'), 'the');
});
test('escapes RSS', () => {
  const x = rssFeed('http://x', [{ slug: 'a', date: '2026-01-01', title: 'A & <B>', name: 'n', intro: '<script>', published_at: '2026-01-02T00:00:00Z', rows: [{ singer: 'S', song: 'Q & A', credit: '' }] }]);
  assert.match(x, /<title>A &amp; &lt;B&gt;<\/title>/);
  assert.match(x, /&lt;p&gt;&amp;lt;script&amp;gt;/);
});
test('blocks repeated wrong passcodes, then lets go', async () => {
  const { addressKey, limiter } = await import('../src/throttle.js');
  const l = limiter({ minutes: 15, perAddress: 10, overall: 12 });
  for (let i = 0; i < 10; i++) l.record('a', 1000);
  assert.equal(l.blocked('a', 2000), true);
  assert.equal(l.blocked('b', 2000), false);
  l.record('c', 1000); l.record('d', 1000);
  assert.equal(l.blocked('b', 2000), true);
  assert.equal(l.blocked('a', 1000 + 15 * 60 * 1000), false);
  assert.equal(addressKey('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2');
});
