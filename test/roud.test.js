import { joinNames } from '../src/links.js';
import { addLine } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { askedRoud, readRoud } from '../src/roud.js';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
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
const NIGHTS = [['2022-01-15', [['Nat Cole', 'Archimedes'], ['John Wick', 'Old Paint'], ['Ann Smith', 'Larimer Street']]]];

const LIST = [['archimedes', 700, 'Archimedes, The Bath', 'd'], ['archimedes', 700, 'Archimedes, The Bath', 'p'], ['old-paint', 915, 'Old Paint', 'p'], ['old-paint', 916, 'Paint My Fence', 'p'], ['never-sung', 5, 'Never Sung', 'p']];
const start = async () => { const x = setup(NIGHTS); for (const r of LIST) await x.db.prepare('INSERT INTO roud_list VALUES (?, ?, ?, ?)').bind(...r).run(); return x; };
const count = async (db) => (await db.prepare('SELECT count(*) n FROM songs WHERE roud IS NOT NULL').first()).n;

test('numbers are read however they are typed', () => {
  assert.deepEqual(['490', 'Roud 490', 'roud #490', ' 490 ', '0', 'x', '', '49a', '1234567'].map(readRoud), [490, 490, 490, 490, null, null, null, null, null]);
  assert.equal(askedRoud('Roud 490'), 490); assert.equal(askedRoud('500 Miles'), null); assert.equal(askedRoud('490'), null);
});
test('a suggestion shows only to songherders, and only after confirming to everyone', async () => {
  const { db, get, post, signIn } = await start(); assert.equal((await get('/herd/roud')).status, 303); await post('/herd/roud', { s: 'archimedes', 'n-archimedes': '700', what: 'yes' }); assert.equal(await count(db), 0);
  assert.doesNotMatch((await get('/songs/archimedes')).text, /Roud/); await signIn();
  const page = (await get('/herd/roud')).text; assert.match(page, /To check \(2\)/); assert.match(page, /extended-roudNo_s:700"[^>]*>Roud 700<\/a>, listed as Archimedes, The Bath/); assert.match(page, /type="radio" name="n-old-paint" value="916"/); assert.doesNotMatch(page, /Never Sung/);
  assert.match((await post('/herd/roud', { s: 'archimedes', 'n-archimedes': '700', what: 'yes' })).to, /yes-1/); assert.match((await post('/herd/roud', { s: 'old-paint', 'n-old-paint': '916', what: 'none' })).to, /none-1/); assert.match((await get('/herd/roud')).text, /Nothing left to check/);
  assert.match((await get('/songs/archimedes')).text, /Roud 700<\/a> in the Roud Folk Song Index/); assert.doesNotMatch((await get('/songs/old-paint')).text, /Might be/);
  const songs = async (q) => (await get(`/songs?${q}`)).text; assert.match(await songs(''), /Roud 700/); assert.match(await songs('q=roud+700'), /1 song\b/); assert.match(await songs('roud=1'), /1 song\b/); assert.ok((await songs('sort=roud')).indexOf('/songs/archimedes') < (await songs('sort=roud')).indexOf('/songs/old-paint'));
  await post('/herd/roud', { undo: 'old-paint' }); assert.match((await get('/herd/roud')).text, /To check \(1\)/);
});
test('a song page can set, correct and clear its number, and shows songs that share it', async () => {
  const { db, get, post, signIn } = await start(); await signIn(); assert.match((await get('/songs/old-paint')).text, /Might be .*915.* or .*916/);
  assert.match((await post('/herd/roud', { song: 'old-paint', number: 'nope' })).to, /notroud/); assert.equal(await count(db), 0);
  await post('/herd/roud', { song: 'old-paint', number: 'Roud 700' }); await post('/herd/roud', { song: 'archimedes', number: '700' }); const saved = (await get('/songs/old-paint?done=roud')).text; assert.match(saved, /Roud number saved/); assert.doesNotMatch(saved, /Changed 0/); assert.doesNotMatch((await get('/songs/old-paint?done=notroud')).text, /Changed 0|undo it from/); assert.match((await get('/songs/old-paint')).text, /We’ve also sung <a href="\/songs\/archimedes">/);
  await post('/herd/roud', { song: 'old-paint', number: '' }); assert.doesNotMatch((await get('/songs/old-paint')).text, /in the Roud Folk Song Index/); assert.equal((await post('/herd/roud', { song: 'no-such-song', number: '3' })).status, 404);
});
test('a number follows a merge, a second title, and an undo', async () => {
  const { db, get, post, signIn } = await start(); await signIn(); await post('/herd/roud', { song: 'archimedes', number: '700' });
  const { rename, undo } = await import('../src/tidy.js'); await rename(db, 'song', 'Archimedes', 'Eureka'); assert.match((await get('/songs/eureka')).text, /Roud 700/);
  await undo(db, (await db.prepare('SELECT max(id) id FROM renames').first()).id); assert.match((await get('/songs/archimedes')).text, /Roud 700/); assert.equal((await get('/songs/eureka')).status, 404);
  await joinNames(db, 'Archimedes', 'Old Paint', 'Old Paint'); assert.match((await get('/songs/old-paint')).text, /Roud 700/);
});
test('a listing offers other names and a better lead, added only for the songs confirmed', async () => {
  const x = await start(), { db, get, post, signIn } = x; await signIn();
  for (const [n, name] of [[700, 'Archimedes'], [700, 'The Bath'], [700, 'Eureka'], [700, 'Larimer Street'], [915, 'Old Paint'], [915, 'My Old Paint'], [916, 'Paint My Fence'], [5, 'Eureka'], [5, 'Larimer Street'], [6, 'The Bath'], [6, 'Not Sung Here']]) await db.prepare('INSERT INTO roud_names VALUES (?, ?, ?)').bind(n, songKey(name), name).run();
  const page = (await get('/herd/roud')).text; assert.match(page, /name="a-archimedes-700" value="bath" autocomplete="off" checked>/); assert.match(page, /value="eureka" autocomplete="off" > <span>Eureka \(another song you sing has this name too\)/); assert.doesNotMatch(page, /value="larimer-street"/); assert.match(page, /<option value="Archimedes">Archimedes \(now\)<\/option><option value="The Bath">The Bath</); assert.match(page, /if it’s Roud 916/);
  await post('/herd/roud', [['s', 'archimedes'], ['n-archimedes', '700'], ['a-archimedes-700', 'eureka'], ['a-archimedes-700', 'larimer-street'], ['l-archimedes', 'The Bath'], ['n-old-paint', '915'], ['a-old-paint-915', 'my-old-paint'], ['what', 'yes']]);
  const song = (await get('/songs/bath')).text; assert.match(song, /<h1>The Bath<\/h1>.*Also sung as “Archimedes”.*Also known as “Eureka”/); assert.match(song, /Roud 700/); for (const k of ['archimedes', 'eureka']) assert.equal((await get(`/songs/${k}`)).to, '/songs/bath');
  assert.equal((await get('/songs/larimer-street')).status, 200); assert.equal((await db.prepare("SELECT count(*) n FROM titles t JOIN songs s ON s.id = t.song_id WHERE t.key <> s.address").first()).n, 2);
  // Only the number that was picked counts, and a better spelling changes every list.
  await db.prepare("INSERT INTO roud_names VALUES (916, 'old-paint', 'The Old Paint')").run();
  await post('/herd/roud', [['s', 'old-paint'], ['n-old-paint', '916'], ['a-old-paint-915', 'my-old-paint'], ['a-old-paint-916', 'paint-my-fence'], ['l-old-paint', 'The Old Paint'], ['what', 'yes']]);
  const paint = (await get('/songs/old-paint')).text; assert.match(paint, /<h1>The Old Paint<\/h1>/); assert.match(paint, /Also known as “Paint My Fence”/); assert.equal((await get('/songs/my-old-paint')).status, 404);
  const data = JSON.parse((await get('/herd/new?sing=merlins')).text.match(/id="data">(.*?)<\/script>/)[1]); assert.ok(data.aliases.some((a) => a.key === 'paint-my-fence' && a.lead === 'The Old Paint')); assert.match((await get('/herd/new?sing=merlins')).text, /<option value="Paint My Fence">Another name for The Old Paint<\/option>/);
});
test('a song that has a number offers the rest of its names on its own page', async () => {
  const x = await start(), { db, get, post, signIn } = x; for (const name of ['Archimedes', 'The Bath']) await db.prepare('INSERT INTO roud_names VALUES (700, ?, ?)').bind(songKey(name), name).run(); await db.prepare("UPDATE songs SET roud = 700 WHERE address = 'archimedes'").run();
  assert.doesNotMatch((await get('/songs/archimedes')).text, /The Bath/); await signIn(); assert.match((await get('/songs/archimedes')).text, /Add “The Bath”/); await post('/herd/aka', { from: 'page', song: 'Archimedes', name: 'The Bath' }); const t = (await get('/songs/archimedes')).text; assert.doesNotMatch(t, /Add “The Bath”/); assert.match(t, /Also known as “The Bath”/);
});
test('pairs in Same song? show Roud numbers, and use the listings', async () => {
  const lists = [['2024-01-05', [['Ann Hill', 'Molly Malone'], ['Bo Lee', 'Molly Malone'], ['Cy Day', 'Cockles and Mussels'], ['Di Roe', 'Old Paint'], ['Ed Fox', 'Old Paints']]], ['2024-02-05', [['Ann Hill', 'Molly Malone'], ['Di Roe', 'Old Paint']]]];
  const make = async () => { const x = setup(lists); for (const [n, name] of [[16932, 'Molly Malone'], [16932, 'Cockles and Mussels'], [915, 'My Old Paint'], [915, 'Old Paint!'], [16932, 'Sweet Molly Malone']]) { await x.db.prepare("INSERT INTO roud_names VALUES (?, ?, ?)").bind(n, songKey(name), name).run(); await x.db.prepare("INSERT INTO roud_list VALUES (?, ?, ?, 't')").bind(songKey(name), n, name).run(); } await x.signIn(); return x; };
  const pair = { kind: 'song', a: 'Molly Malone', b: 'Cockles and Mussels', from: 'list' }, numbers = async (x) => (await x.db.prepare('SELECT address k, roud n FROM songs WHERE roud IS NOT NULL ORDER BY 1').all()).results.map((r) => `${r.k} ${r.n}`);
  const x = await make(), page = (await x.get('/herd/tidy')).text, card = page.match(/<li id="p-molly-malone-cockles-and-mussels"[^>]*>.*?<\/form>/)[0];
  assert.match(card, /Both titles are listed under Roud 16932\./); assert.match(card, /Are both of these Roud 16932\?/); assert.match(card, /name="rab" value="16932"/); assert.match(card, /name="rab" value="" checked/); assert.match(card, /name="title" value="=Sweet Molly Malone"/);
  const paint = page.match(/<li id="p-old-paint-old-paints"[^>]*>.*?<\/form>/)[0]; assert.match(paint, /name="title" value="=Old Paint!"/); assert.match(paint, /name="title" value="=My Old Paint"/); assert.match(paint, /Is “Old Paint” Roud 915\?/); assert.doesNotMatch(paint, /name="r(?:b|ab)"/);
  const only = (await x.get('/herd/tidy?show=roud')).text; assert.match(only, /Sharing a Roud number \(1\)/); assert.match(only, /id="p-molly-malone-cockles/); assert.doesNotMatch(only, /id="p-old-paint/); assert.match(only, /name="from" value="roud"/);
  assert.match((await x.post('/herd/match', { ...pair, from: 'roud', what: 'writers', wa: 'Pat Hill', wasa: '' })).to, /^\/herd\/tidy\?kind=song&show=roud&done=writer#p-/);
  // A number is saved by itself, or with any answer.
  assert.match((await x.post('/herd/match', { ...pair, what: 'writers', ra: '16932', rb: '' })).to, /done=details/); assert.deepEqual(await numbers(x), ['molly-malone 16932']); assert.match((await x.get('/herd/tidy')).text, /Both titles are listed under Roud 16932/);
  await x.post('/herd/match', { ...pair, what: 'different', rb: '16932' }); assert.deepEqual(await numbers(x), ['cockles-and-mussels 16932', 'molly-malone 16932']); assert.doesNotMatch((await x.get('/herd/tidy')).text, /id="p-molly-malone-cockles/);
  // Leading with a listed name joins both under it, and the number goes along.
  const y = await make(); await y.post('/herd/match', { ...pair, pick: 'Sweet Molly Malone', rb: '16932' }); const song = (await y.get('/songs/cockles-and-mussels')).to; assert.equal(song, '/songs/sweet-molly-malone'); const t = (await y.get(song)).text; assert.match(t, /<h1>Sweet Molly Malone<\/h1>/); assert.match(t, /Roud 16932/);
  await y.post('/herd/match', { kind: 'song', a: 'Old Paint', b: 'Old Paints', from: 'list', fix: 'Old Paint!', ra: '915' }); assert.equal((await y.db.prepare("SELECT count(*) n FROM sung WHERE song = 'Old Paint!'").first()).n, 3); assert.ok((await numbers(y)).includes('old-paint 915'));
  // Different confirmed numbers are said, and a merge keeps the number of the title that stays.
  const z = await make(); await z.post('/herd/match', { kind: 'song', a: 'Old Paint', b: 'Old Paints', from: 'list', what: 'writers', ra: '915', rb: '916' }); assert.match((await z.get('/herd/tidy')).text, /They have different Roud numbers, 915 and 916\./);
  await z.post('/herd/match', { kind: 'song', a: 'Old Paint', b: 'Old Paints', from: 'list', keep: 'a', rb: '917' }); assert.ok((await numbers(z)).includes('old-paint 915'));
});
