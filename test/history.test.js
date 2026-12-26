import test from 'node:test';
import assert from 'node:assert/strict';
import { countsFirsts, historyCsv, isMonthDay, markFirsts, rested, sameWeek, weekFrom, yearReview } from '../src/history.js';
import { yearPage } from '../src/views.js';

const p = (name) => ({ key: name.toLowerCase(), name, text: name });
const row = (setlist_id, date, song, who, venue = 'Pub') => ({ setlist_id, date, song, song_key: song.toLowerCase(), lead: song, venue, who: who.map(p) });
const rows = [row(1, '2012-05-07', 'Old', ['Ann']), row(2, '2013-01-07', 'Old', ['Ann']), row(2, '2013-01-07', 'New', ['Bo', 'Ann']), row(3, '2013-02-04', 'New', ['Bo'], 'Park'), row(3, '2013-02-04', 'Once', [], 'Park'), row(4, '2014-02-04', 'Later', ['Cy'])];

test('a year counts its own nights, and new means on no earlier list', () => {
  const r = yearReview(rows, '2013');
  assert.deepEqual([r.nights, r.songs, r.titles, r.singers], [2, 4, 3, 2]);
  assert.deepEqual(r.topSongs.map((s) => [s.text, s.times]), [['New', 2]]); assert.deepEqual(r.topSingers.map((s) => s.text), ['Ann', 'Bo']);
  assert.deepEqual(r.newSongs.map((s) => s.text), ['New', 'Once']); assert.deepEqual(r.newSingers.map((s) => s.text), ['Bo']);
  assert.equal(yearReview(rows, '2012').newSongs, null); assert.equal(countsFirsts('2012', '2012'), false);
});
test('the first year leaves out what was new', async () => {
  assert.doesNotMatch(String(await yearPage('2012', ['2012'], yearReview(rows, '2012'), false)), /New songs|First on record/);
  assert.match(String(await yearPage('2013', ['2013'], yearReview(rows, '2013'), true)), /2 nights on this site so far[^]*2 songs and 1 singer/);
});
test('only the first time is marked, even twice in one night', () => {
  assert.deepEqual(markFirsts([{ song_key: 'a' }, { song_key: 'b' }, { song_key: 'b' }, { song_key: '' }], ['a']).map((r) => r.first), [false, true, false, false]);
});
test('the download survives commas, quotes and formulas', () => {
  const base = { id: 1, date: '2026-01-05', name: '1st Monday', venue: 'Pub', title: 'T', status: 'published', intro: 'Hi\nall', singer: 'Ann, Bo', credit: '', comment: '=1+1' };
  const csv = historyCsv([{ ...base, position: 0, song: 'Say "Hi"', break_done: 0 }, { ...base, position: 1, song: 'Two', break_done: 1 }, { ...base, id: 2, position: null, song: null, singer: null, comment: null, break_done: null, status: 'draft' }]);
  assert.ok(csv.startsWith('\ufeffDate,')); assert.ok(csv.includes(`Published,1,,"Say ""Hi""","Ann, Bo",,'=1+1,"Hi\nall"\r\n`)); assert.ok(csv.includes(`2,Yes,Two,"Ann, Bo",,'=1+1,\r\n`)); assert.ok(csv.includes('Draft,,,,,,,"Hi\nall"'));
});
test('the same week is found in other years, across New Year and leap days', () => {
  const lists = ['2026-12-24', '2025-12-29', '2024-01-01', '2023-12-25', '2022-12-24', '2020-02-29', '2019-07-01'].map((date) => ({ date })), on = (day) => sameWeek(lists, day, '2026-12-24').map((l) => l.date);
  assert.deepEqual(on('12-30'), ['2025-12-29', '2024-01-01']); assert.deepEqual(on('12-24'), ['2023-12-25', '2022-12-24']); assert.deepEqual(on('02-28'), ['2020-02-29']);
  assert.deepEqual([isMonthDay('02-29'), isMonthDay('02-30'), isMonthDay('13-01'), isMonthDay(undefined)], [true, false, false, false]); assert.equal(weekFrom('12-28', 1), '01-04');
});
test('rested songs were common once and not sung since', () => {
  const songs = [['a', 9, '2020-01-01'], ['b', 4, '2020-01-01'], ['c', 9, '2026-01-01'], ['d', 5, '2021-01-01']].map(([song_key, times, last]) => ({ song_key, times, last }));
  const r = rested(songs, '2024-12-24', 1, () => 0); assert.equal(r.total, 2); assert.equal(r.picks.length, 1); assert.ok(['a', 'd'].includes(r.picks[0].song_key));
});
