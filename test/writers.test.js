import { addLine, choose } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import { singerPath } from '../src/names.js';
import { namesIn, writtenBy } from '../src/writers.js';
import { knownWriters, typedWriters, writerKey, writersIn } from '../src/authors.js';
import { rename, undo } from '../src/tidy.js';
import app from '../src/index.js';

const H = 'https://x.test', SECRET = 'secret-secret-secret';
async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published'), (2, 'B', '2021-01-04', 'b', 1, 'draft')");
  [[1, 'Pat Rivers', 'Moon Song', ''], [1, 'Ann Smith', 'Moon Song', 'Pat Rivers'], [1, 'Ann Smith', 'Moon Song', 'Pat'], [1, 'Lee Stone', 'Old One', 'trad'], [1, 'Ann Smith', 'Old One', 'Lee Stone'], [1, 'Ann Smith', 'Old One', 'trad'],
    [1, 'Ann Smith', 'Other', 'words: O. Hill; tune: Pat Riverson'], [2, 'Dee Draft', 'Mine', 'Dee Draft'], [1, 'Lee Stone', 'Duet', "Pat Rivers/O'Neil & <b>Ann Smith</b>"]].forEach(([l, who, s, c], i) => addLine(raw, l, i, who, s, c));
  const slug = raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug; raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'p', SESSION_SECRET: SECRET };
  const text = async (p) => (await (await app.request(H + p, {}, env)).text()).replace(/\s+/g, ' ');
  let cookie = '';
  const post = async (p, body) => app.request(H + p, { method: 'POST', headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1' }, body: new URLSearchParams(body) }, env);
  const signIn = async () => { cookie = (await post('/login', await archivist(db))).headers.get('set-cookie').split(';')[0]; };
  return { post, signIn, db, text, night: `/setlists/${slug}/2020-01-06`, page: (n, t) => singerPath(n, t, SECRET), run: (s) => db.prepare(s).run() };
}
const links = (html) => [...html.matchAll(/<span class="credit">(.*?)<\/span>/g)].map((m) => m[1]);

test('credits link to writers who sing here, keeping their text', async () => {
  const { text, night, page } = await setup(), pat = `<a href="${await page('Pat Rivers', 'Pat Rivers')}">`, c = links(await text(night));
  assert.equal(c[0], `${pat}Pat Rivers</a>`); assert.equal(c[1], `${pat}Pat</a>`); assert.equal(c[2], 'trad'); assert.equal(c[5], 'words: <a href="/writers/o-hill">O. Hill</a>; tune: <a href="/writers/pat-riverson">Pat Riverson</a>');
  assert.match(c[6], /^<a [^>]+>Pat Rivers<\/a>\/O&#39;Neil &amp; &lt;b&gt;<a [^>]+>Ann Smith<\/a>&lt;\/b&gt;$/);
  assert.ok((await text('/songs/moon-song')).includes(`<p class="when">${pat}Pat Rivers</a></p>`)); assert.match(await text('/songs'), />Pat R/);
});
test('a singer page lists songs mostly credited to them', async () => {
  const { db, text, page } = await setup(), pat = await text(await page('Pat Rivers', 'Pat Rivers'));
  assert.match(pat, /Writing credits.*Moon Song<\/a> <span>sung 3 times/); 
  assert.deepEqual(await writtenBy(db, 'Lee Stone', new Map()), []); assert.deepEqual(await writtenBy(db, 'Dee Draft', new Map()), []);
});
test('a singer who chose a shorter name, or none, is never linked by full name', async () => {
  for (const choice of ['initial', 'first', 'hidden']) {
    const { text, night, page, db } = await setup(); choose(db, 'Pat Rivers', choice);
    assert.equal(links(await text(night))[0], 'Pat Rivers'); assert.doesNotMatch(await text(await page('Pat Rivers', 'Pat Rivers')), /Writing credits/); assert.doesNotMatch(await text('/writers?all=1'), /Pat Rivers</); assert.match(await text('/writers/pat-rivers'), /404|not found/i);
  }
});
test('credits can be marked as someone else', async () => {
  const { text, night, run } = await setup(); await run("UPDATE people SET other_writer = 1 WHERE key = 'pat rivers'"); assert.equal(links(await text(night))[0], '<a href="/writers/pat-rivers">Pat Rivers</a>');
});
test('names match whole words, and curly apostrophes', () => {
  const book = new Map([["o'brien", ["Bruce O'Brien"]], ['cole', ['Nat Cole']]]);
  assert.deepEqual(namesIn('Bruce O’Brien, arr. Nat Cole', book).map((x) => x.name), ["Bruce O'Brien", 'Nat Cole']); assert.deepEqual(namesIn('Donat Cole; Nat Coles', book), []);
});

test('writers are read out of the ways credits get typed', async () => {
  const { db } = await setup(), known = await knownWriters(db), read = (c, titles) => writersIn(c, known, new Set(titles)).map((x) => x.name);
  for (const [credit, names] of [['words: Rudyard Kipling; music: Peter Bellamy', ['Rudyard Kipling', 'Peter Bellamy']], ['Kipling/Bellamy', ['Rudyard Kipling', 'Peter Bellamy']], ['Pete St. John', ['Pete St. John']], ['Bill Sataines', ['Bill Staines']], ['Flanders & Swann', ['Flanders and Swann']], ['Lennon/McCartney', ['John Lennon', 'Paul McCartney']],
    ['The Longest Johns: David Robinson, Andrew Yates', ['The Longest Johns', 'Dave Robinson', 'Andy Yates']], ['trad., with new verses by Steven J Levitt', ['Steven J Levitt']], ['Johnny Cash/Roy Cash, Jr.', ['Johnny Cash', 'Roy Cash']], ['trad', []], ['?', []], ['American Civil War, soldiers’ parody', []], ['World War One soldiers\' song', []], ['Father Kelly’s, Jump at the Sun', []]]) assert.deepEqual(read(credit), names, credit);
  assert.deepEqual(read('Barbara Allen', ['barbara-allen']), []); assert.equal(writerKey('Séan McCann'), writerKey('Sean McCann')); assert.deepEqual(typedWriters('Cyril Tawney, chumbawamba and Kipling', known), ['Cyril Tawney', 'Chumbawamba', 'Rudyard Kipling']);
});
test('a writer page lists their songs, and songherders can add, correct and remove', async () => {
  const { text, post, signIn, db } = await setup(); assert.match(await text('/writers?all=1'), /href="\/writers\/o-hill">O\. Hill/); assert.doesNotMatch(await text('/writers'), /O\. Hill/); assert.match(await text('/writers?q=hill'), /O\. Hill/);
  const hill = await text('/writers/o-hill'); assert.match(hill, /1 song sung here.*Other<\/a>/); assert.doesNotMatch(hill, /Songherder tools/); assert.match(await text('/writers/nobody'), /404|not found/i);
  await post('/herd/writers/song', { song: 'Old One', writers: 'O. Hill' }); assert.doesNotMatch(await text('/writers/o-hill'), /Old One/);
  await signIn(); assert.match((await post('/herd/writers/song', { song: 'Nope Nope', writers: 'O. Hill', from: 'writer' })).headers.get('location'), /done=unknown/);
  await post('/herd/writers/song', { song: 'Old One', writers: 'O. Hill', from: 'writer' }); assert.match(await text('/writers/o-hill'), /2 songs sung here/); assert.match(await text('/songs/old-one'), /Written by <a href="\/writers\/o-hill">O\. Hill/);
  // It follows the song through a rename, and back.
  await rename(db, 'song', 'Old One', 'Older One'); assert.match(await text('/songs/older-one'), /Written by/); await undo(db, 1); assert.match(await text('/songs/old-one'), /Written by/); assert.equal((await db.prepare("SELECT count(*) n FROM songs WHERE address = 'older-one'").first()).n, 0);
  await post('/herd/writers/name', { name: 'O. Hill', to: 'Olive Hill' }); assert.match(await text('/writers/olive-hill'), /2 songs sung here/); await post('/herd/writers/name', { name: 'Olive Hill', to: 'O. Hill' }); assert.match(await text('/writers/o-hill'), /2 songs sung here/);
  await post('/herd/writers/song', { song: 'Old One', writers: '' }); assert.doesNotMatch(await text('/songs/old-one'), /Written by/); await post('/herd/writers/name', { name: 'O. Hill', what: 'not' }); assert.doesNotMatch(await text('/writers?all=1'), /O\. Hill/);
});
