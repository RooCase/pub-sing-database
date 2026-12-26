import test from 'node:test';
import assert from 'node:assert/strict';
import { byYear, bySinger, bySong, byMonth, byVenue, homePage, songPage } from '../src/views.js';

const row = (date, who, song = 'Song') => ({ date, song, song_key: song.toLowerCase(), credit: '', comment: '', slug: 'merlins', venue: 'Zoom', singer: who.map((w) => w.text).join(' and '), who });
const ann = { text: 'Ann S.', href: '/singers/ann-s-1' }, ann2 = { text: 'Ann S.', href: '/singers/ann-s-2' }, bo = { text: 'Bo', href: '/singers/bo-3' }, hidden = { text: 'A singer', href: '' };
const rows = [row('2026-08-03', [ann, bo]), row('2026-01-05', [ann2]), row('2023-04-10', [bo], 'Other'), row('2021-04-10', [hidden, hidden])];
const shape = (groups) => groups.map((g) => [g.label, g.rows.length]);

test('groups by year, singer and song', () => {
  assert.deepEqual(shape(byYear(rows)), [['2026', 2], ['2023', 1], ['2021', 1]]);
  assert.deepEqual(shape(bySinger(rows)), [['Bo', 2], ['A singer', 1], ['Ann S.', 1], ['Ann S.', 1]]);
  assert.deepEqual(shape(bySong(rows)), [['Song', 3], ['Other', 1]]);
});
test('short lists have no dropdown, longer ones do', async () => {
  assert.doesNotMatch(String(await songPage(rows.slice(0, 3), false)), /Group by/);
  assert.match(String(await songPage(rows, false, 'singer')), /value="singer" selected[^]*Bo <span>2 times/);
});
test('setlists group by month or venue, and links keep the choice', async () => {
  assert.deepEqual(shape(byMonth(rows)), [['August', 1], ['January', 1], ['April', 1], ['April', 1]]);
  assert.deepEqual(shape(byVenue(rows)), [['Zoom', 4]]);
  const page = String(await homePage(rows.map((r) => ({ ...r, title: 'Sing', songs: 2 })), [], 'merlins', false, ['2026', '2025'], '2026', 'venue'));
  assert.match(page, /href="\/setlists\?sing=merlins&(amp;)?by=venue&(amp;)?year=2025"/);
  assert.match(page, /type="hidden" name="year" value="2026"/);
});
test('setlist groups start closed, unless there is only one', async () => {
  const lists = rows.map((r) => ({ ...r, title: 'Sing', songs: 2 })), page = async (by) => String(await homePage(lists, [], '', false, ['2026'], '2026', by));
  assert.doesNotMatch(await page('month'), /<details class="group" open/);
  assert.match(await page('venue'), /<details class="group" open/);
  assert.match(String(await songPage(rows, false)), /<details class="group" open/);
});
