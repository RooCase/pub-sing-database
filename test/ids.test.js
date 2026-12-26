import { addLine, choose, LINES } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { bringBack } from '../src/addresses.js';
import app from '../src/index.js';
import { joinNames, mainKey, splitName } from '../src/links.js';
import { singerPath } from '../src/names.js';
import { openDatabase } from '../src/sqlite-d1.js';
import { saveLines } from '../src/store.js';
import { changesMade, rename, undo } from '../src/tidy.js';

const H = 'https://x.test', SECRET = 'secret-secret-secret', OLD = readdirSync('migrations').sort(), sql = (raw, files) => { for (const f of files) raw.exec(readFileSync(`migrations/${f}`, 'utf8')); };
const NIGHT = [['Ann Smith', 'Red Fox', 'Pat Hill'], ['Bo Jones and Ann Smith', 'Blue Moon', ''], ['Cy Hill', 'Reds Fox', ''], ['Ann Smyth', 'Green Man', 'Ann Smyth']];
function setup(fill) {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); sql(raw, OLD);
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published'), (2, 'B', '2020-02-03', 'b', 1, 'published')");
  NIGHT.forEach(([who, song, credit], i) => addLine(raw, 1, i, who, song, credit)); fill?.(raw); raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: SECRET }; let cookie = '';
  const go = async (p, body) => { const json = typeof body === 'string', r = await app.request(H + p, { method: body ? 'POST' : 'GET', body: body && (json ? body : new URLSearchParams(body)), headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1', ...(json ? { 'content-type': 'application/json' } : {}) } }, env); return { status: r.status, to: r.headers.get('location'), set: r.headers.get('set-cookie'), text: (await r.text()).replace(/\s+/g, ' ') }; };
  return { db, go, q: async (s) => (await db.prepare(s).all()).results, signIn: async () => { cookie = (await go('/login', await archivist(db))).set.split(';')[0]; }, signOut: () => { cookie = ''; }, page: (name, text = name) => singerPath(name, text, SECRET) };
}
// Everything that's kept about songs and people, for checking that Undo puts all of it back.
const KEPT = { songs: 'id', titles: 'id', people: 'id', person_names: 'key', song_words: 'id', videos: 'id', song_families: 'id', song_family_members: 'family_id, song_id', songs_apart: 'a, b', song_relations: 'a, b', people_apart: 'a, b', group_members: 'group_id, position', old_addresses: 'kind, address' };
const everything = async (x) => { const out = { lines: await x.q(LINES) }; for (const [t, k] of Object.entries(KEPT)) out[t] = await x.q(`SELECT * FROM ${t} ORDER BY ${k}`); return JSON.parse(JSON.stringify(out)); };
const details = (raw) => raw.exec(`INSERT INTO song_words (song_id, words, about, who, at) SELECT id, 'Words of ' || address, '', '', '2020' FROM songs WHERE address IN ('red-fox', 'reds-fox');
  UPDATE songs SET writers = 'Jo Reed', writers_who = 'x', writers_at = '2020' WHERE address = 'reds-fox'; UPDATE songs SET roud = 700 WHERE address = 'reds-fox'; UPDATE songs SET roud = 131 WHERE address = 'red-fox';
  INSERT INTO videos (id, title, channel, song_id, sure, answer) SELECT 'aaaaaaaaaa1', 'V', 'c', id, 1, 'yes' FROM songs WHERE address = 'reds-fox';
  INSERT INTO song_families (id, name) VALUES (1, 'Foxes'); INSERT INTO song_family_members SELECT 1, id FROM songs WHERE address IN ('reds-fox', 'green-man');
  INSERT INTO songs_apart SELECT min(a.id, b.id), max(a.id, b.id) FROM songs a, songs b WHERE a.address = 'reds-fox' AND b.address = 'blue-moon'; INSERT INTO song_relations SELECT min(a.id, b.id), max(a.id, b.id), 'parody', a.id FROM songs a, songs b WHERE a.address = 'reds-fox' AND b.address = 'green-man'`);

test('a line keeps its ID when a setlist is saved, whatever moved', async () => {
  const x = setup(), rows = await x.q('SELECT * FROM sung ORDER BY position'), ids = new Map(rows.map((r) => [r.song, r.id])), now = async () => (await x.q('SELECT id, song, singer, position FROM sung WHERE setlist_id = 1 ORDER BY position')).map((r) => [r.song, r.id, r.singer]);
  x.db.tx((q) => saveLines(q, 1, [rows[3], { ...rows[0], song: 'Brand New', singer: 'New Person' }, rows[1], { ...rows[2], credit: 'trad.' }, rows[0]]));
  const after = await now(); assert.deepEqual(after.map((r) => r[0]), ['Green Man', 'Brand New', 'Blue Moon', 'Reds Fox', 'Red Fox']); for (const [song, id] of after) if (song !== 'Brand New') assert.equal(id, ids.get(song)); assert.equal(new Set(after.map((r) => r[1])).size, 5);
  // A new singer or title on the same line is still that line.
  x.db.tx((q) => saveLines(q, 1, [{ ...rows[3], singer: 'Somebody Else' }, { ...rows[1], song: 'Bluer Moon' }])); const two = await now(); assert.deepEqual(two[0], ['Green Man', ids.get('Green Man'), 'Somebody Else']); assert.equal(two[1][1], ids.get('Blue Moon'));
  // Songs and people nobody uses any more are cleared away.
  assert.deepEqual((await x.q('SELECT address FROM songs ORDER BY 1')).map((r) => r.address), ['bluer-moon', 'green-man']); assert.deepEqual((await x.q('SELECT name FROM people WHERE id IN (SELECT person_id FROM line_singers) ORDER BY 1')).map((r) => r.name), ['Bo Jones and Ann Smith'.split(' and ')[1], 'Bo Jones', 'Somebody Else']);
});
test('a renamed song keeps its old address, and undo gives it back', async () => {
  const x = setup(), before = await everything(x); assert.equal(await rename(x.db, 'song', 'Red Fox', 'The Ruddy Fox'), 1);
  assert.equal((await x.go('/songs/red-fox')).to, '/songs/ruddy-fox'); assert.equal((await x.go('/songs/ruddy-fox')).status, 200); assert.equal((await x.go('/songs/no-such-song')).status, 404);
  await rename(x.db, 'song', 'The Ruddy Fox', 'Scarlet Fox'); for (const k of ['red-fox', 'ruddy-fox']) assert.equal((await x.go(`/songs/${k}`)).to, '/songs/scarlet-fox');
  await undo(x.db, 2); await undo(x.db, 1); assert.deepEqual(await everything(x), before); assert.equal((await x.go('/songs/red-fox')).status, 200);
  // An address goes to whichever song has it now.
  await rename(x.db, 'song', 'Red Fox', 'Scarlet Fox'); await rename(x.db, 'song', 'Blue Moon', 'Red Fox'); assert.match((await x.go('/songs/red-fox')).text, /<h1>Red Fox/);
});
test('merging songs keeps what the other one lacked, and undo puts all of it back', async () => {
  const x = setup(details), before = await everything(x); assert.equal(await rename(x.db, 'song', 'Reds Fox', 'Red Fox'), 1);
  const [s] = await x.q("SELECT * FROM songs WHERE address = 'red-fox'"); assert.deepEqual([s.writers, s.roud], ['Jo Reed', 131]); assert.deepEqual((await x.q('SELECT words FROM song_words')).map((r) => r.words), ['Words of red-fox']);
  assert.equal((await x.q('SELECT song_id FROM videos'))[0].song_id, s.id); assert.equal((await x.q(`SELECT count(*) n FROM song_family_members WHERE song_id = ${s.id}`))[0].n, 1); assert.equal((await x.q(`SELECT count(*) n FROM songs_apart WHERE ${s.id} IN (a, b)`))[0].n, 1); assert.deepEqual((await x.q(`SELECT kind, first FROM song_relations WHERE ${s.id} IN (a, b)`)).map((r) => [r.kind, r.first]), [['parody', s.id]]); assert.equal((await x.go('/songs/reds-fox')).to, '/songs/red-fox');
  assert.equal(await undo(x.db, 1), 1); assert.deepEqual(await everything(x), before);
});
test('undo leaves alone what was changed again since', async () => {
  const x = setup(details); await rename(x.db, 'song', 'Reds Fox', 'Red Fox'); await x.db.prepare("UPDATE songs SET roud = 999 WHERE address = 'red-fox'").run(); await undo(x.db, 1);
  assert.deepEqual((await x.q("SELECT address, roud FROM songs WHERE roud IS NOT NULL ORDER BY 1")).map((r) => `${r.address} ${r.roud}`), ['red-fox 999', 'reds-fox 700']);
  // Once every line has been changed again, there's nothing to undo and no button that says there is.
  await rename(x.db, 'song', 'Green Man', 'Jack in the Green'); const [{ id }] = await x.q('SELECT max(id) id FROM renames'); await x.db.tx((q) => saveLines(q, 1, [])); assert.equal(await undo(x.db, id), 0);
  assert.equal((await changesMade(x.db, 'song'))[0].stuck, true); await x.signIn(); const page = (await x.go('/herd/tidy')).text; assert.match(page, /Green Man is now/); assert.doesNotMatch(page, new RegExp(`tidy/undo/${id}"`)); assert.match((await x.go(`/herd/tidy/undo/${id}`, { kind: 'song' })).to, /done=stuck/);
});
test('linked names share what was known, and unlinking gives each song its own back', async () => {
  for (const [lead, out] of [['', 'reds-fox'], ['Reds Fox', 'red-fox']]) {
    const x = setup(details), before = await everything(x); assert.ok(await joinNames(x.db, 'Red Fox', 'Reds Fox', lead)); assert.equal((await x.q("SELECT count(*) n FROM songs WHERE address IN ('red-fox', 'reds-fox')"))[0].n, 1);
    assert.equal(await mainKey(x.db, out), out === 'red-fox' ? 'reds-fox' : 'red-fox'); assert.deepEqual((await everything(x)).lines, before.lines); await splitName(x.db, out); const after = await everything(x); for (const k of Object.keys(before)) assert.deepEqual(after[k], before[k], k);
  }
});
test('a renamed singer keeps the same page, and a merged one leads to the person they became', async () => {
  const x = setup(), was = await x.page('Ann Smith'), typo = await x.page('Ann Smyth'), before = await everything(x); assert.equal((await x.go(was)).status, 200);
  await rename(x.db, 'singer', 'Ann Smith', 'Annie Smith'); const page = await x.go(was); assert.equal(page.status, 200); assert.match(page.text, /<h1>Annie Smith/); assert.match((await x.go('/singers')).text, new RegExp(`href="/singers/annie-smith-${was.split('-').at(-1)}">Annie Smith`)); await undo(x.db, 1); assert.deepEqual(await everything(x), before);
  await rename(x.db, 'singer', 'Ann Smyth', 'Ann Smith'); assert.equal((await x.go(typo)).to, was); assert.match((await x.go(was)).text, /Green Man/);
  // Credits that still use the old name lead to them too.
  assert.match((await x.go('/songs/green-man')).text, new RegExp(`<a href="${was}">Ann Smyth</a>`)); await undo(x.db, 2); assert.deepEqual(await everything(x), before);
});
test('privacy holds through merges, splits, undo and old links', async () => {
  const x = setup((raw) => { choose(raw, 'Ann Smyth', 'hidden'); choose(raw, 'Cy Hill', 'first'); }), old = await x.page('Ann Smyth'), shown = async () => Object.fromEntries((await x.q('SELECT name, shown FROM people WHERE shown IS NOT NULL')).map((p) => [p.name, p.shown]));
  assert.equal((await x.go(old)).status, 404); await rename(x.db, 'singer', 'Ann Smyth', 'Ann Smith'); assert.deepEqual(await shown(), { 'Ann Smith': 'hidden', 'Cy Hill': 'first' });
  for (const p of [old, await x.page('Ann Smith')]) assert.equal((await x.go(p)).status, 404); for (const p of ['/singers', '/songs/red-fox', '/songs/blue-moon']) assert.doesNotMatch((await x.go(p)).text, /Smith|Smyth/, p); assert.doesNotMatch((await x.go('/songs/green-man')).text, /href="\/singers\/[^"]*">Ann|Ann Smith/);
  // Someone who asks for more privacy after a merge keeps it when the merge is undone.
  await undo(x.db, 1); assert.deepEqual(await shown(), { 'Ann Smyth': 'hidden', 'Cy Hill': 'first' }); await rename(x.db, 'singer', 'Ann Smyth', 'Bo Jones'); await rename(x.db, 'singer', 'Cy Hill', 'Cy Hill and Di Park'); assert.equal((await shown())['Di Park'], 'first'); assert.equal((await shown())['Cy Hill'], 'first');
  await rename(x.db, 'singer', 'Ann Smith', 'Bo Jones'); x.db.tx((q) => q.run("UPDATE people SET shown = 'hidden' WHERE name = 'Bo Jones'")); await undo(x.db, (await x.q('SELECT max(id) id FROM renames'))[0].id); assert.equal((await shown())['Bo Jones'], 'hidden');
});
test('writers join the same list as singers, whoever they turn out to be', async () => {
  const x = setup(); await x.signIn(); const l = (await x.q('SELECT version FROM setlists WHERE id = 2'))[0], save = await x.go('/herd/save', JSON.stringify({ id: 2, version: l.version, title: 'B', date: '2020-02-03', intro: '', singId: 1, rows: [{ singer: 'Ann Smith', song: 'New Song', credit: 'Zoe Writer' }, { singer: 'Bo Jones', song: 'Red Fox', credit: 'Ann Smith' }] })); assert.equal(save.status, 200, save.text);
  assert.equal((await x.q("SELECT count(*) n FROM people WHERE name = 'Zoe Writer'"))[0].n, 1); assert.equal((await x.q("SELECT count(*) n FROM people WHERE name = 'Ann Smith'"))[0].n, 1); assert.doesNotMatch((await x.go('/singers')).text, /Zoe Writer/); assert.match((await x.go('/writers/zoe-writer')).text, /New Song/);
});
test('old links from before addresses were kept lead somewhere again', async () => {
  const x = setup(), now = '2020'; const put = (kind, a, b) => x.db.prepare('INSERT INTO renames (kind, old, new, changes, at) VALUES (?, ?, ?, ?, ?)').bind(kind, a, b, '[]', now).run();
  for (const r of [['song', 'Rad Fox', 'Rud Fox'], ['song', 'Rud Fox', 'Red Fox'], ['song', 'Gone', 'Nowhere'], ['song', 'Loop A', 'Loop B'], ['song', 'Loop B', 'Loop A'], ['singer', 'Annn Smith', 'Ann Smith'], ['singer', 'A', 'Ann Smith'], ['singer', 'The Two', 'Bo Jones and Cy Hill']]) await put(...r);
  const n = await bringBack(x.db); assert.deepEqual([n.songs, n.singers, n.credits, n.writers], [2, 2, 1, 1]); for (const k of ['rad-fox', 'rud-fox']) assert.equal((await x.go(`/songs/${k}`)).to, '/songs/red-fox'); for (const k of ['gone', 'loop-a']) assert.equal((await x.go(`/songs/${k}`)).status, 404);
  assert.equal((await x.go(await x.page('Annn Smith'))).to, await x.page('Ann Smith')); const again = await bringBack(x.db); assert.deepEqual([again.songs, again.singers, again.credits, again.writers], [0, 0, 0, 0]);
});
test('the old tables come across whole', async () => {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path), at = OLD.findIndex((f) => f.startsWith('0028')); sql(raw, OLD.slice(0, at));
  raw.exec(`INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published'), (2, 'B', '2021-01-04', 'b', 1, 'draft');
    INSERT INTO performances (id, setlist_id, position, singer, song, song_key, credit, comment, after_break) VALUES (3, 1, 0, 'Ann Smith, Bo and Cy Hill', 'The Red Fox', 'red-fox', 'c', 'note', 0), (4, 1, 1, 'ann smith', 'Reds Fox', 'reds-fox', '', '', 1), (7, 1, 2, '', '(?)', '', '', '', 0), (9, 2, 0, 'Антхоны Амеланг', 'Red Fox', 'red-fox', '', '', 0), (11, 2, 1, 'Bo', 'River (Pat)', 'river-pat', '', '', 0), (12, 2, 2, 'Bo', 'River (Jo)', 'river-jo', '', '', 0), (13, 1, 3, 'Ann Smith', 'Lone', 'lone', '', '', 0);
    INSERT INTO song_aliases (song_key, main_key, title) VALUES ('reds-fox', 'red-fox', 'Reds Fox'), ('fox-went-out', 'red-fox', 'Fox Went Out'), ('lone', 'lonely', 'Lone'); INSERT INTO lead_titles VALUES ('lonely', 'Lonely');
    INSERT INTO same_titles (song_key, title, writer, base_key, base) VALUES ('river-pat', 'River (Pat)', 'Pat', 'river', 'River'), ('river-jo', 'River (Jo)', 'Jo', 'river', 'River'); INSERT INTO song_words (song_key, words, about, who, at) VALUES ('reds-fox', 'La', '', '', '2020');
    INSERT INTO song_writers (song_key, writers, who, at) VALUES ('reds-fox', 'Older', '', '2020'), ('red-fox', 'Newer', '', '2021'); INSERT INTO song_roud (song_key, number, who, at) VALUES ('lone', 5, '', '2020'); INSERT INTO name_choices VALUES ('Ann Smith', 'initial'); INSERT INTO credit_strangers (name) VALUES ('Cy Hill');
    INSERT INTO singer_groups (name, members) VALUES ('The Pair', 'Bo and Cy Hill'); INSERT INTO not_same (kind, a, b) VALUES ('song', 'lone', 'reds-fox'), ('singer', 'bo', 'cy hill'); INSERT INTO videos (id, title, channel, song_key, sure) VALUES ('aaaaaaaaaa1', 'V', 'c', 'reds-fox', 1), ('aaaaaaaaaa2', 'W', 'c', '', 0)`);
  sql(raw, OLD.slice(at)); raw.close(); const db = openDatabase(path), q = async (s) => (await db.prepare(s).all()).results.map((r) => Object.values(r).join('|'));
  assert.deepEqual(await q('SELECT id, singer, song, song_key, lead, credit, comment, after_break FROM sung ORDER BY id'), ['3|Ann Smith, Bo and Cy Hill|The Red Fox|red-fox|The Red Fox|c|note|0', '4|Ann Smith|Reds Fox|red-fox|The Red Fox|||1', '7||(?)|||||0', '9|Антхоны Амеланг|Red Fox|red-fox|The Red Fox|||0', '11|Bo|River (Pat)|river-pat|River (Pat)|||0', '12|Bo|River (Jo)|river-jo|River (Jo)|||0', '13|Ann Smith|Lone|lonely|Lonely|||0']);
  assert.deepEqual(await q("SELECT address, writers, roud, twin_writer FROM songs ORDER BY 1"), ['lonely||5|', 'red-fox|Newer||', 'river|||', 'river-jo|||Jo', 'river-pat|||Pat']); assert.deepEqual(await q('SELECT b.address FROM songs s JOIN songs b ON b.id = s.twin_of'), ['river', 'river']); assert.equal(await mainKey(db, 'fox-went-out'), 'red-fox');
  assert.deepEqual(await q('SELECT s.address, w.words FROM song_words w JOIN songs s ON s.id = w.song_id'), ['red-fox|La']); assert.deepEqual(await q("SELECT name, shown, other_writer FROM people WHERE shown IS NOT NULL OR other_writer = 1 ORDER BY 1"), ['Ann Smith|initial|0', 'Cy Hill||1']); assert.deepEqual(await q('SELECT key FROM people WHERE key <> lower(name)'), ['антхоны амеланг']);
  assert.deepEqual(await q("SELECT g.name || '|' || p.name x FROM groups g JOIN group_members m ON m.group_id = g.id JOIN people p ON p.id = m.person_id WHERE g.name = 'The Pair' ORDER BY m.position"), ['The Pair|Bo', 'The Pair|Cy Hill']); assert.deepEqual(await q("SELECT x.address || '|' || y.address z FROM songs_apart n JOIN songs x ON x.id = n.a JOIN songs y ON y.id = n.b"), ['red-fox|lonely']); assert.deepEqual(await q('SELECT count(*) FROM people_apart'), ['1']);
  assert.deepEqual(await q("SELECT v.id, coalesce(s.address, '') FROM videos v LEFT JOIN songs s ON s.id = v.song_id ORDER BY 1"), ['aaaaaaaaaa1|red-fox', 'aaaaaaaaaa2|']); assert.deepEqual(await q('PRAGMA foreign_key_check'), []);
});
