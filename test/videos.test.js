// Recordings: matching video titles to songs, and keeping them private until they're turned on.
import { addLine } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { addVideos, couldBe, readTitle, tidyTitle } from '../src/videos.js';
import { songKey } from '../src/text.js';
import app from '../src/index.js';

test('video titles give a song and its singers', () => {
  const read = (t) => { const r = readTitle(t); return `${r.songs.at(-1)} | ${r.singers.join(', ')}`; };
  assert.equal(read('Whitby Fisherman, by Bill Sables, sung by Nat'), 'Whitby Fisherman | Nat'); assert.equal(read('Old Molasses Rum sung by Benj K'), 'Old Molasses Rum | Benj K'); assert.equal(read('Eat Berthas Mussels -sung by Jeff S. Song by John Roberts'), 'Eat Berthas Mussels | Jeff S');
  assert.equal(read('Three Score and Ten, sung by Carol and Karen, words by William Delf'), 'Three Score and Ten | Carol, Karen'); assert.equal(read('The Dreadnought (Derry Down)- sung by Chuck'), 'The Dreadnought | Chuck'); assert.equal(read('Marching Inland  Denise'), 'Marching Inland Denise | ');
  assert.equal(tidyTitle("I'm a Rowdy Soul- sung by Bob W.MOD"), "I'm a Rowdy Soul, sung by Bob W");
  assert.ok(couldBe('Steven L', 'Steven J Levitt')); assert.ok(couldBe('Nat', 'Nat Cole')); assert.ok(couldBe('Bonnie Jean', 'Bonnie-Jean MacRae')); assert.ok(!couldBe('John C', 'John Wick')); assert.ok(!couldBe('Nate', 'Nat Cole'));
});
test('a recording shows only once it is confirmed and turned on', async () => {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A sing', '2026-11-02', 't', 3, 'published')"); [['Nat Cole', 'Rolling Home'], ['Ann Hill', 'Dreadnaught']].forEach(([a, b], i) => addLine(raw, 1, i, a, b)); raw.close();
  const H = 'https://x.test', db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' }; let cookie = '';
  const go = async (p, body, as = cookie) => { const r = await app.request(H + p, body ? { method: 'POST', headers: { cookie: as, origin: H }, body: new URLSearchParams(body) } : { headers: { cookie: as } }, env); return { status: r.status, to: r.headers.get('location'), set: r.headers.get('set-cookie'), text: await r.text() }; };
  const list = [['aaaaaaaaaa1', 'Rolling Home- sung by Nat'], ['aaaaaaaaaa2', 'The Dreadnought - sung by Chuck'], ['aaaaaaaaaa3', 'Fife and Drum parade'], ['bad id', 'Nope']].map(([id, title]) => ({ id, title }));
  assert.equal(await addVideos(db, list, 'c'), 3); assert.equal(await addVideos(db, list, 'c'), 0);
  assert.deepEqual((await db.prepare("SELECT coalesce((SELECT address FROM songs WHERE id = song_id), '') k, sure s FROM videos ORDER BY id").all()).results.map((r) => `${r.k} ${r.s}`), ['rolling-home 1', 'dreadnaught 0', ' 0']);
  assert.equal((await go('/herd/videos')).status, 303); cookie = (await go('/login', await archivist(db))).set.split(';')[0]; const page = (await go('/herd/videos')).text; assert.match(page, /value="aaaaaaaaaa1" id="v-aaaaaaaaaa1" checked/); assert.match(page, /value="aaaaaaaaaa2" id="v-aaaaaaaaaa2"  ?autocomplete/);
  assert.doesNotMatch((await go('/songs/rolling-home')).text, /Recordings<\/h2>/);
  assert.match((await go('/herd/videos', [['what', 'yes'], ['s', 'aaaaaaaaaa1'], ['t-aaaaaaaaaa1', 'Rolling Home'], ['s', 'aaaaaaaaaa3'], ['t-aaaaaaaaaa3', 'No Such Song']])).to, /done=yes-1-1$/);
  assert.match((await go('/songs/rolling-home')).text, /Only archivists see these for now.*watch\?v=aaaaaaaaaa1/s); assert.doesNotMatch((await go('/songs/rolling-home', null, '')).text, /aaaaaaaaaa1/);
  // Only an admin can turn them on.
  assert.match((await go('/herd/videos', { show: 'on' })).to, /done=admin/); await db.prepare('UPDATE herders SET admin = 1').run(); assert.match((await go('/herd/videos', { show: 'on' })).to, /done=on/); assert.match((await go('/songs/rolling-home', null, '')).text, /Rolling Home, sung by Nat/);
  await go('/herd/videos', { undo: 'aaaaaaaaaa1' }); assert.doesNotMatch((await go('/songs/rolling-home', null, '')).text, /aaaaaaaaaa1/);
});
