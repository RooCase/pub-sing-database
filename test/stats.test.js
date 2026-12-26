import test from 'node:test';
import assert from 'node:assert/strict';
import { songStats, singerStats } from '../src/stats.js';
import { songPage } from '../src/views.js';

const ann = { text: 'Ann S.', href: '/singers/ann-1' }, ann2 = { text: 'Ann S.', href: '/singers/ann-2' }, bo = { text: 'Bo', href: '/singers/bo-3' }, hidden = { text: 'A singer', href: '' };
const row = (date, who, venue = 'Pub') => ({ date, who, venue, slug: 'merlins', song: 'Song', song_key: 'song', credit: '', comment: '', singer: who.map((w) => w.text).join(' and ') });
const rows = [row('2026-02-01', [ann, bo]), row('2026-01-01', [ann]), row('2025-03-01', [ann2], 'Park'), row('2025-02-01', [hidden]), row('2024-01-01', [hidden, bo]), row('2023-01-01', [hidden])];

test('counts singers, ties, years and places, and never the unnamed', () => {
  const s = songStats(rows);
  assert.equal(s.singers, 3); assert.deepEqual(s.by, { items: [ann, bo], times: 2 });
  assert.deepEqual(s.year, { items: ['2026', '2025'], times: 2 }); assert.deepEqual(s.venue, { items: ['Pub'], times: 5 });
  assert.equal(s.first.date, '2023-01-01'); assert.equal(s.last.date, '2026-02-01');
  assert.equal(songStats(rows.slice(0, 4)), null);
});
test('the page shows them, and leaves out what never repeats', async () => {
  const page = String(await songPage(rows, false)).replace(/\s+/g, ' ');
  assert.match(page, /Sung most by<\/dt><dd><a href="\/singers\/ann-1">Ann S\.<\/a> and <a href="\/singers\/bo-3">Bo<\/a>, 2 times each/);
  assert.doesNotMatch(String(await songPage(rows.slice(0, 4), false)), /class="stats"/);
  assert.doesNotMatch(String(await songPage([1, 2, 3, 4, 5].map((n) => row(`202${n}-01-01`, [{ text: `S${n}`, href: `/singers/${n}` }])), false)), /Sung most by|Busiest year/);
});
test('a singer’s stats count songs and who they sang with', async () => {
  const mine = rows.map((r, i) => ({ ...r, song: i < 4 ? 'Hit' : 'Other', song_key: i < 4 ? 'hit' : 'other', who: i < 2 ? [bo] : [] })), s = singerStats(mine);
  assert.deepEqual([s.song.items[0].text, s.song.times, s.partner.items[0].text, s.partner.times, s.titles], ['Hit', 4, 'Bo', 2, 2]);
  assert.equal(singerStats(mine.slice(0, 4)), null);
});
