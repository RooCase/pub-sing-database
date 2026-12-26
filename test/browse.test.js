import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, browseUrl, isPlain, readChoices, sinceDate, usualTitles } from '../src/browse.js';
import { songsPage, singersPage } from '../src/views.js';

const rows = [['A', 2, '2026-01-01'], ['B', 9, '2019-01-01'], ['C', 9, '2026-05-01'], ['D', 1, '2012-01-01']].map(([song, times, last]) => ({ song, song_key: song.toLowerCase(), credit: '', times, last }));
const order = (sort, min = 1) => arrange([...rows], { sort, min }).map((r) => r.song).join('');

test('sorts, breaks ties by name, and drops songs sung too few times', () => {
  assert.equal(order('title'), 'ABCD'); assert.equal(order('most'), 'BCAD');
  assert.equal(order('recent'), 'CABD'); assert.equal(order('oldest'), 'DBAC'); assert.equal(order('most', 3), 'BC');
});
test('odd addresses fall back to the ordinary list', () => {
  const o = readChoices('songs', { sort: 'x', min: '4', years: '99', words: 'yes' });
  assert.deepEqual(o, { q: '', sort: 'title', min: 1, years: '', words: false, roud: false }); assert.ok(isPlain('songs', o));
  assert.equal(readChoices('singers', { sort: 'oldest', words: '1' }).sort, 'name'); assert.equal(readChoices('singers', { words: '1' }).words, false);
});
test('addresses hold only the choices made', () => {
  assert.equal(browseUrl('songs', readChoices('songs', {})), '/songs');
  assert.equal(browseUrl('songs', readChoices('songs', { q: 'a&b', sort: 'most', min: '5', years: '3', words: '1' }), { page: 2 }), '/songs?q=a%26b&sort=most&min=5&years=3&words=1&page=2');
  assert.equal(sinceDate('3', '2026-12-24'), '2023-12-24'); assert.equal(sinceDate('', '2026-12-24'), '');
});
test('pages say what was counted and keep the choices in their links', async () => {
  const o = readChoices('songs', { sort: 'most', min: '2', years: '1' }), page = String(await songsPage(rows.slice(0, 2), o, { total: 150, page: 1, pages: 2 }));
  assert.match(page, /Sung 2 times in the past year, last on/); assert.match(page, /sort=most&(amp;)?min=2&(amp;)?years=1&(amp;)?page=2">Next/); assert.match(page, /Clear all/);
  const people = String(await singersPage([{ text: 'Ann S.', href: '/singers/ann-s-1', times: 3, last: '2026-01-05' }], [], readChoices('singers', { sort: 'recent' })));
  assert.match(people, /3 songs, last on Monday, January 5, 2026/); assert.doesNotMatch(people, /Has words/);
});
test('songs go by their most common spelling, newest first on a tie', () => {
  const t = usualTitles([['a', 'sailors prayer', "Sailor's Prayer"], ['a', "Sailor's Prayer", "Sailor's Prayer"], ['b', 'New', 'New'], ['b', 'Old', 'New']].map(([song_key, song, lead]) => ({ song_key, song, lead })));
  assert.equal(t.get('a'), "Sailor's Prayer"); assert.equal(t.get('b'), 'New');
});
