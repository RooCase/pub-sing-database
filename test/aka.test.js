// Other names for songs, used on a setlist or not.
import { addLine } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import app from '../src/index.js';
import { addName, openNames, rare } from '../src/aka.js';
import { leadWith, mainKey } from '../src/links.js';
import { openDatabase } from '../src/sqlite-d1.js';
import { addLine as storeLine } from '../src/store.js';
import { songKey } from '../src/text.js';
import { archivist } from './as-archivist.js';

const H = 'https://x.test', W = 'Round Goes the Wheel of Fortune';
async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published')");
  [['Rolling Home', 'John Tams'], ['Old Paint', ''], ['The Fox', '']].forEach(([s, c], i) => addLine(raw, 1, i, 'Ann Smith', s, c)); raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' };
  let cookie = ''; const go = (p, body) => app.request(H + p, { method: body ? 'POST' : 'GET', body: body && new URLSearchParams(body), headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1' } }, env);
  const x = { db, go, text: async (p) => (await (await go(p)).text()).replace(/\s+/g, ' '), to: async (p, b) => (await go(p, b)).headers.get('location'), out: () => { cookie = ''; } };
  cookie = (await go('/login', await archivist(db))).headers.get('set-cookie').split(';')[0]; return x;
}
test('a name nobody has typed leads to the song, in search, by address and in the editor', async () => {
  const x = await setup(); assert.match(await x.text('/songs/rolling-home'), /Another name people might look for/);
  assert.equal(await x.to('/herd/aka', { from: 'page', song: 'Rolling Home', name: W }), '/songs/rolling-home?done=name-added'); assert.match(await x.text('/songs/rolling-home?done=name-added'), /role="status">Added\./);
  const data = JSON.parse((await x.text('/herd/new?sing=merlins')).match(/id="data">(.*?)<\/script>/)[1]); assert.deepEqual(data.songs.find((s) => s.song === W), { song: W, credit: 'John Tams' });
  x.out(); const page = await x.text('/songs/rolling-home'); assert.match(page, new RegExp(`Also known as “${W}”`)); assert.doesNotMatch(page, /Also sung as|Another name people/);
  assert.equal(await x.to(`/songs/${songKey(W)}`), '/songs/rolling-home'); const found = await x.text('/songs?q=wheel%20of%20fortune'); assert.match(found, new RegExp(`Rolling Home</a><span>Also known as “${W}”`)); assert.match(found, /Sung once/); assert.doesNotMatch(found, /Old Paint/);
  assert.doesNotMatch(await x.text('/songs?q=rolling'), /Also known as/);
});
test('names already in use are turned away, and any can be removed or made the lead', async () => {
  const x = await setup(), { db } = x; assert.equal(await addName(db, 'Rolling Home', W), 'added'); assert.equal(await addName(db, 'Rolling Home', W), 'already'); assert.equal(await addName(db, 'Rolling Home', 'rolling home'), 'already');
  assert.equal(await addName(db, 'Old Paint', W), 'taken'); assert.equal(await addName(db, 'Old Paint', 'Fox'), 'taken'); assert.equal(await addName(db, 'Nope', 'X'), 'missing'); assert.equal(await addName(db, 'Old Paint', '  '), 'missing'); assert.equal(await leadWith(db, 'Old Paint', W), false);
  await x.go('/herd/links/lead', { key: songKey(W), title: W }); assert.match(await x.text(`/songs/${songKey(W)}`), new RegExp(`<h1>${W}</h1>.*Also sung as “Rolling Home”`)); assert.equal(await mainKey(db, 'rolling-home'), songKey(W));
  await addName(db, W, 'Mad Moll'); assert.match(await x.text('/herd/aka'), /Names added \(1\)/); await x.go('/herd/aka', { remove: 'mad-moll' }); assert.equal(await mainKey(db, 'mad-moll'), 'mad-moll');
  // A name on a setlist isn't one of these, so it can't be removed here.
  await x.go('/herd/aka', { remove: 'rolling-home' }); assert.equal(await mainKey(db, 'rolling-home'), songKey(W));
});
const often = (db, song, n) => db.tx((q) => { for (let i = 0; i < n; i++) storeLine(q, 1, 10 + i, { singer: 'Ann Smith', song }); });
test('suggested names wait until they are checked', async () => {
  const x = await setup(), { db } = x; for (const s of ['The Fox', 'Old Paint', 'Rolling Home']) often(db, s, 6); for (const [s, n] of [['The Fox', 'Fox Went Out'], ['Old Paint', 'Ride Around Little Dogies'], ['Rolling Home', 'Old Paint'], ['Gone', 'Nothing']]) await db.prepare("INSERT INTO name_ideas (song, name, why) VALUES (?, ?, 'First line.')").bind(s, n).run();
  const page = await x.text('/herd/aka'); assert.match(page, /To check \(2\)/); assert.match(page, /“Fox Went Out”.{0,80}For <a href="\/songs\/fox">The Fox/); x.db && assert.doesNotMatch(await x.text('/songs/fox'), /Also known as/);
  assert.equal(await x.to('/herd/aka', { what: 'yes' }), '/herd/aka?done=none'); assert.equal(await x.to('/herd/aka', { what: 'yes', s: '1' }), '/herd/aka?done=added1'); assert.equal(await x.to('/herd/aka', { what: 'no', s: '2' }), '/herd/aka?done=hid1');
  assert.match(await x.text('/songs/fox'), /Also known as “Fox Went Out”/); assert.doesNotMatch(await x.text('/songs/old-paint'), /Also known as/); assert.match(await x.text('/herd/aka'), /None waiting/);
});
test('names for songs that are hardly sung are left out, until they are sung more', async () => {
  const day = '2026-12-26', at = (n, last) => rare({ n, last }, day);
  assert.deepEqual([at(3, '2026-12-01'), at(4, '2026-12-01'), at(5, '2021-12-26'), at(5, '2021-12-25'), at(6, '2012-01-01')], [true, false, false, true, false]);
  const { db, text } = await setup(); await db.prepare("INSERT INTO name_ideas (song, name, why) VALUES ('The Fox', 'Fox Went Out', '')").run(); assert.match(await text('/herd/aka'), /To check \(0\).*Leaves out 1 name for songs sung 3 times or fewer/);
  often(db, 'The Fox', 4); assert.equal((await openNames(db, '2025-01-06')).length, 1); assert.equal((await openNames(db, '2025-01-07')).left, 1);
});
