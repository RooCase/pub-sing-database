import { rename } from '../src/tidy.js';
import { addLine } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import { songBook, why } from '../src/match.js';
import { undo } from '../src/tidy.js';
import app from '../src/index.js';

const H = 'https://x.test';
function setup(lists) {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const list = raw.prepare("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (?, 'A sing', ?, ?, 3, 'published')");
  lists.forEach(([date, rows], i) => { list.run(i + 1, date, `t${i}`); rows.forEach(([who, song], k) => addLine(raw, i + 1, k, who, song)); });
  raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' };
  let cookie = '';
  const get = async (p) => { const r = await app.request(H + p, { headers: { cookie } }, env); return { status: r.status, to: r.headers.get('location'), text: (await r.text()).replace(/\s+/g, ' ') }; };
  const post = async (p, body, ip = '1.1.1.1') => { const r = await app.request(H + p, { method: 'POST', headers: { cookie, origin: H, 'cf-connecting-ip': ip }, body: new URLSearchParams(body) }, env); return { status: r.status, to: r.headers.get('location'), set: r.headers.get('set-cookie'), text: (await r.text()).replace(/\s+/g, ' ') }; };
  return { db, get, post, signIn: async () => { cookie = (await post('/login', await archivist(db))).set.split(';')[0]; }, singers: async (id) => (await db.prepare('SELECT singer FROM sung WHERE setlist_id = ? ORDER BY position').bind(id).all()).results.map((r) => r.singer) };
}
const row = (setlist_id, singer, song, credit = '') => ({ setlist_id, singer, song, song_key: songKey(song), credit });
const FILLER = Array.from({ length: 300 }, (_, i) => row(100 + i, 'Zed Zee', `Filler${i} Number${i}`));
const NIGHTS = [['2022-01-15', [['Nat Cole', 'Archimedes'], ['John Wick', 'Old Paint'], ['Ann Smith', 'Larimer Street']]], ['2022-02-15', [['Nat Cole', 'Archimede'], ['John Wick', 'Goodbye Old Paint'], ['Nat', 'Archimedes'], ['Ann Smyth', 'Windmills']]]];
const credited = async (x) => { await x.db.prepare("UPDATE performances SET credit = 'Nat Cole' WHERE title_id IN (SELECT id FROM titles WHERE key IN ('archimedes', 'archimede'))").run(); await x.db.prepare('UPDATE setlists SET version = version + 1').run(); return x; };

test('titles match on wording and singers, and say why', async () => {
  const book = await songBook([...FILLER, row(1, 'John Wick', 'Old Paint'), row(2, 'John Wick', 'Goodbye, Old Paint'), row(3, 'Ann Smith', 'Larimer Street'), row(4, 'Ann Smith', 'Rolling Home to Ireland')]);
  const [m] = book.matches('old-paint'); assert.equal(m.b.title, 'Goodbye, Old Paint'); assert.match(why(m).join(' '), /longer version.*John Wick has sung both: “Old Paint” once, and “Goodbye, Old Paint” once/);
  assert.deepEqual(book.matches('larimer-street'), []);
});
test('two songs on one night count against a match, and short words are not typos', async () => {
  const apart = await songBook([...FILLER, row(1, 'A Bee', 'Old Paint'), row(2, 'A Bee', 'Goodbye Old Paint')]), same = await songBook([...FILLER, row(1, 'A Bee', 'Old Paint'), row(1, 'A Bee', 'Goodbye Old Paint')]);
  assert.ok(apart.matches('old-paint', 0)[0].chance > same.matches('old-paint', 0)[0].chance); assert.match(why(same.matches('old-paint', 0)[0]).join(' '), /same night/);
  assert.deepEqual((await songBook([...FILLER, row(1, 'A Bee', 'Polly'), row(2, 'C Dee', 'Holly')])).matches('polly'), []);
});
test('only songherders see possible matches', async () => {
  const { get, signIn } = setup(NIGHTS); assert.doesNotMatch((await get('/songs/archimedes')).text, /Possible matches/);
  await signIn(); const page = (await get('/songs/archimedes')).text; assert.match(page, /Possible matches/); assert.match(page, /Archimede<\/a>/);
  assert.match((await get('/herd/tidy')).text, /Archimede/); assert.equal((await get('/songs/larimer-street')).text.includes('Possible matches'), false);
});
test('a match can be merged from the song page, or marked as different for good', async () => {
  const { db, get, post, signIn } = setup(NIGHTS), pair = { kind: 'song', a: 'Archimedes', b: 'Archimede', from: 'page' };
  assert.equal((await post('/herd/match', { ...pair, keep: 'a' })).status, 303); assert.equal((await db.prepare("SELECT count(*) n FROM sung WHERE song = 'Archimede'").first()).n, 1);
  await signIn(); await post('/herd/match', { kind: 'song', a: 'Old Paint', b: 'Goodbye Old Paint', what: 'different', from: 'page' }); assert.doesNotMatch((await get('/songs/old-paint')).text, /Possible matches/);
  assert.match((await post('/herd/match', { ...pair, keep: 'b' })).to, /\/songs\/archimede#matches/); assert.equal((await db.prepare("SELECT count(*) n FROM sung WHERE song = 'Archimede'").first()).n, 3);
  assert.equal((await get('/songs/archimede')).status, 200); assert.match((await get('/herd/history')).text, /Changed the song “Archimedes” to “Archimede”/);
});
test('a match can become one song with two names, or related songs', async () => {
  const a = setup(NIGHTS); await a.signIn(); assert.equal((await a.post('/herd/match', { kind: 'song', a: 'Old Paint', b: 'Goodbye Old Paint', what: 'names', from: 'page' })).status, 303);
  assert.equal((await a.db.prepare("SELECT count(*) n FROM titles t JOIN songs s ON s.id = t.song_id WHERE t.key <> s.address").first()).n, 1); assert.equal((await a.db.prepare("SELECT count(*) n FROM sung WHERE song = 'Goodbye Old Paint'").first()).n, 1);
  const b = setup(NIGHTS); await b.signIn(); await b.post('/herd/match', { kind: 'song', a: 'Old Paint', b: 'Goodbye Old Paint', what: 'related', from: 'page' });
  assert.equal((await b.db.prepare('SELECT count(*) n FROM song_family_members').first()).n, 2); assert.doesNotMatch((await b.get('/songs/old-paint')).text, /Possible matches/);
});
test('a singer page shows names like it and nights that may be theirs, to songherders only', async () => {
  const { get, signIn } = setup(NIGHTS), url = async (name) => (await get('/singers')).text.match(new RegExp(`href="(/singers/[^"]+)"[^>]*>${name}`))[1], ann = await url('Ann S'), nat = await url('Nat C');
  assert.doesNotMatch((await get(ann)).text, /Possible matches/); await signIn();
  assert.match((await get(ann)).text, /Possible matches.*(Ann Smyth|Ann Smith).*Different people/); assert.match((await get(nat)).text, /Listed as “Nat”.*On 1 night/); assert.match((await get('/herd/who?full=Nat+Cole')).text, /may be Nat Cole/);
});
test('words need a local writer and their OK, and can be taken down', async () => {
  const x = await credited(setup(NIGHTS)), { get, post, signIn, db } = x, f = { words: 'Line one\n<b>two</b>', about: 'By Nat', ok: '1' };
  assert.equal((await get('/herd/words/archimedes')).status, 303); await post('/herd/words/archimedes', f); assert.equal((await db.prepare('SELECT count(*) n FROM song_words').first()).n, 0);
  await signIn(); assert.match((await get('/songs/archimedes')).text, /Add the words/); assert.doesNotMatch((await get('/songs/old-paint')).text, /Add the words/);
  assert.equal((await post('/herd/words/old-paint', f)).status, 400); assert.equal((await post('/herd/words/archimedes', { ...f, ok: '' })).status, 400); assert.equal((await db.prepare('SELECT count(*) n FROM song_words').first()).n, 0);
  assert.equal((await post('/herd/words/archimedes', f)).status, 303); const page = (await get('/songs/archimedes')).text; assert.match(page, /Line one &lt;b&gt;two/); assert.match(page, /Edit the words/);
  await post('/herd/words/archimedes', { what: 'remove' }); assert.doesNotMatch((await get('/songs/archimedes')).text, /Line one/);
});
test('words follow a merge, and undoing it puts them back', async () => {
  const { get, post, signIn, db } = await credited(setup(NIGHTS)); await signIn(); await post('/herd/words/archimede', { words: 'Eureka', about: '', ok: '1' });
  await post('/herd/match', { kind: 'song', a: 'Archimedes', b: 'Archimede', keep: 'a', from: 'page' }); assert.match((await get('/songs/archimedes')).text, /Eureka/);
  await undo(db, 1); assert.doesNotMatch((await get('/songs/archimedes')).text, /Eureka/); assert.match((await get('/songs/archimede')).text, /Eureka/);
});
test('drafts are in one place, and publishing leads back there', async () => {
  const { db, get, post, signIn } = setup(NIGHTS); await db.prepare("UPDATE setlists SET status = 'draft'").run(); await db.prepare("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (9, 'Empty', '2022-03-15', 'x9', 3, 'draft')").run();
  await db.prepare("INSERT INTO import_posts (fingerprint, text) VALUES ('f', 'What was sung' || char(10) || 'Ann Smith - Windmills' || char(10) || 'Nat Cole - Archimedes' || char(10) || 'John Wick - Old Paint')").run();
  assert.equal((await get('/herd/drafts')).status, 303); assert.equal((await post('/herd/drafts', { id: 1 })).status, 303); assert.equal((await db.prepare("SELECT count(*) n FROM setlists WHERE status = 'draft'").first()).n, 3);
  await signIn(); const page = (await get('/herd/drafts')).text; assert.match(page, /Drafts \(3\)/); assert.match(page, /Needs a look \(1\)/); assert.match((await get('/setlists')).text, /3 drafts to finish/); assert.doesNotMatch((await get('/herd/import')).text, /Needs a look/);
  const { to } = await post('/herd/publish/1', {}); assert.match(to, /published=1$/); assert.match((await get(to)).text, /That’s published\..*2 drafts left.*href="\/herd\/drafts">Back to drafts/);
  assert.match((await post('/herd/drafts', { id: 9 })).to, /published0/); assert.match((await post('/herd/drafts', { id: 2 })).to, /published1/); assert.equal((await db.prepare("SELECT count(*) n FROM setlists WHERE status = 'draft'").first()).n, 1);
});

test('when neither spelling is right, a corrected one replaces both', async () => {
  const { db, get, post, signIn } = setup([['2022-01-15', [['Jon Smyth', 'Glendy Burk'], ['Ann Smith', 'The Glendy Burke']]], ['2022-02-15', [['John Smyth and Ann Smith', 'The Glendy Burke']]]]), fix = { kind: 'song', a: 'The Glendy Burke', b: 'Glendy Burk', keep: 'fix', to: 'The Glendy Burk', from: 'page' };
  const songs = async () => (await db.prepare('SELECT DISTINCT song FROM sung ORDER BY song').all()).results.map((r) => r.song), singers = async () => (await db.prepare('SELECT DISTINCT singer FROM sung ORDER BY singer').all()).results.map((r) => r.singer);
  await post('/herd/match', fix); assert.equal((await songs()).length, 2); await signIn(); for (const p of ['/herd/tidy', '/songs/glendy-burk']) assert.match((await get(p)).text, /Which title should lead\?.*Something else/s);
  assert.match((await post('/herd/match', { ...fix, to: '  ' })).to, /done=missing/); assert.equal((await songs()).length, 2);
  assert.match((await post('/herd/match', fix)).to, /\/songs\/glendy-burk#matches/); assert.deepEqual(await songs(), ['The Glendy Burk']);
  const who = { kind: 'singer', a: 'John Smyth', b: 'Jon Smyth', keep: 'fix', from: 'list' }; assert.match((await post('/herd/match', { ...who, to: 'John and Jon' })).to, /done=two/);
  assert.match((await post('/herd/match', { ...who, to: 'Jon Smith' })).to, /kind=singer&done=2/); assert.deepEqual(await singers(), ['Ann Smith', 'Jon Smith', 'Jon Smith and Ann Smith']);
  for (const id of [2, 1]) await undo(db, id); assert.deepEqual(await songs(), ['Glendy Burk', 'The Glendy Burke']);
});

test('song matches link both spellings to both sites, and only to songherders', async () => {
  const { get, signIn } = setup([['2022-01-15', [['Ann Smith', 'Glendy Burk'], ['Ann Smith', 'The Glendy Burke']]]]); assert.doesNotMatch((await get('/songs/glendy-burk')).text, /class="look"/); await signIn();
  for (const p of ['/herd/tidy', '/songs/glendy-burk']) { const box = [...(await get(p)).text.matchAll(/<p class="look">.*?<\/p>/g)].map((m) => m[0]).join(''); assert.equal(box.match(/target="_blank" rel="noopener noreferrer"/g).length, 6); assert.match(box, /href="https:\/\/archives\.vwml\.org\/search\/roud"[^>]*>Search Roud/); assert.match(box, /Burke on Mudcat/); assert.match(box, /Burk on Mainly Norfolk/); }
  assert.doesNotMatch((await get('/herd/tidy?kind=singer')).text, /class="look"/);
});

test('words from an old book link to it, and can be taken down though nobody here wrote them', async () => {
  const { get, post, signIn, db } = await credited(setup(NIGHTS)); await db.prepare("INSERT INTO song_words (song_id, words, about, at) SELECT id, 'I ride an old paint', 'From A <Book>. https://www.gutenberg.org/ebooks/1', '' FROM songs WHERE address = 'old-paint'").run();
  const page = (await get('/songs/old-paint')).text; assert.match(page, /I ride an old paint[\s\S]*From A &lt;Book&gt;\. <a href="https:\/\/www\.gutenberg\.org\/ebooks\/1" rel="noopener noreferrer">See the source<\/a>/); assert.doesNotMatch(page, /Remove the words/);
  await signIn(); assert.match((await get('/songs/old-paint')).text, /Remove the words/); assert.match((await get('/herd/words/old-paint')).text, /I ride an old paint[\s\S]*Take the words down/); await post('/herd/words/old-paint', { what: 'remove' }); assert.doesNotMatch((await get('/songs/old-paint')).text, /I ride an old paint/);
});

test('words that are already up can be edited, and built-in ones edited or taken down', async () => {
  const { get, post, signIn, db } = setup(NIGHTS); await rename(db, 'song', 'Old Paint', 'Amazing Grace'); await db.prepare('UPDATE setlists SET version = version + 1').run();
  const url = '/herd/words/amazing-grace', page = async () => (await get('/songs/amazing-grace')).text;
  assert.match(await page(), /how sweet the sound/); assert.doesNotMatch(await page(), /Edit the words|Remove the words/); await post(url, { what: 'remove' }); assert.match(await page(), /how sweet the sound/);
  await signIn(); assert.match(await page(), /Edit the words[\s\S]*Remove the words/); const form = (await get(url)).text; assert.match(form, /<textarea[^>]*>Amazing grace/); assert.doesNotMatch(form, /The writer said/);
  assert.equal((await post(url, { words: ' ', about: '' })).status, 400); assert.equal((await post(url, { words: 'A shorter <i>grace</i>', about: 'Trimmed.' })).status, 303);
  assert.match(await page(), /A shorter &lt;i&gt;grace[\s\S]*Trimmed\./); assert.doesNotMatch(await page(), /how sweet the sound/);
  await post(url, { what: 'remove' }); assert.doesNotMatch(await page(), /Show the words|A shorter|how sweet/); assert.equal((await post(url, { words: 'Back again', about: '' })).status, 400);
});
