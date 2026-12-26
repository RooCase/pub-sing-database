// The Clean up page, and what each answer on a pair's card does.
import { addLine, LINES } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { leaveFamily, linked, mainKey } from '../src/links.js';
import app from '../src/index.js';

const H = 'https://x.test', A = 'While Shepherds Watched', B = 'While Shepherds Washed';
async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published'), (2, 'B', '2021-01-04', 'b', 1, 'published')");
  [[1, 0, 'Ann Smith', A], [2, 0, 'Ann Smith', A], [2, 1, 'Ann Smyth', B], [2, 2, 'Bo Lee', 'Lone Song']].forEach((r) => addLine(raw, ...r)); raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'p', SESSION_SECRET: 'secret-secret-secret' }; let cookie = '';
  const go = async (p, body, json) => { const r = await app.request(H + p, { method: body ? 'POST' : 'GET', headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1', ...(json ? { accept: 'application/json' } : {}) }, ...(body && { body: new URLSearchParams(body) }) }, env); return { r, to: r.headers.get('location'), text: (await r.text()).replace(/\s+/g, ' ') }; };
  cookie = (await go('/login', await archivist(db))).r.headers.get('set-cookie').split(';')[0];
  const q = async (s) => (await db.prepare(s).all()).results, say = (more, json) => go('/herd/match', { kind: 'song', a: A, b: B, from: 'list', title: 'a', old: 'keep', first: 'none', wa: '', wasa: '', wb: '', wasb: '', ...more }, json);
  return { db, go, q, say, titles: async () => (await q('SELECT song FROM sung ORDER BY id')).map((r) => r.song) };
}
test('Clean up lists each job with how many are waiting', async () => {
  const { go, db } = await setup(), page = (await go('/herd/clean')).text;
  assert.match(page, /href="\/herd\/tidy">Same song\?<\/a>.*?<span class="left">1 pair</); assert.match(page, /href="\/herd\/tidy\?kind=singer">Same person\?<\/a>.*?<span class="left">1 pair</); assert.match(page, /href="\/herd\/videos">Which song is this video\?<\/a>.*?All done/);
  for (const [, href] of page.match(/<main[\s\S]*<\/main>/)[0].matchAll(/href="(\/herd\/[^"]+)"/g)) { const r = await go(href.replace(/&amp;/g, '&').replace(/#.*/, '')); assert.equal(r.r.status, 200, href); const id = href.split('#')[1]; if (id && !['recent', 'linked'].includes(id)) assert.match(r.text, new RegExp(`id="${id}"`), href); }
  await db.prepare("INSERT INTO link_ideas (a, b) VALUES ('Lone Song', ?)").bind(A).run(); assert.match((await go('/herd/clean')).text, /<span class="left">2 pairs</);
});
test('Same song can leave setlists as written, or correct them, under any title', async () => {
  let x = await setup(); const before = JSON.stringify(await x.q(LINES));
  assert.match((await x.say({ answer: 'same', title: 'b' })).to, /done=linked/); assert.equal(await mainKey(x.db, 'while-shepherds-watched'), 'while-shepherds-washed'); assert.equal(JSON.stringify(await x.q(LINES)), before);
  x = await setup(); await x.say({ answer: 'same', title: '=Shepherds’ Carol' }); assert.equal(await mainKey(x.db, 'while-shepherds-washed'), 'shepherds-carol'); assert.deepEqual(await x.titles(), [A, A, B, 'Lone Song']);
  x = await setup(); await x.say({ answer: 'same', old: 'fix' }); assert.deepEqual(await x.titles(), [A, A, A, 'Lone Song']);
  x = await setup(); await x.say({ answer: 'same', old: 'fix', title: 'other', other: 'The Shepherds' }); assert.deepEqual(await x.titles(), ['The Shepherds', 'The Shepherds', 'The Shepherds', 'Lone Song']);
  x = await setup(); for (const old of ['keep', 'fix']) { const r = JSON.parse((await x.say({ answer: 'same', old, title: 'other', other: ' ' }, true)).text); assert.equal(r.ok, false); } assert.deepEqual(await x.titles(), [A, A, B, 'Lone Song']);
});
test('nothing is changed until there is an answer', async () => {
  const x = await setup(), none = JSON.parse((await x.say({}, true)).text); assert.deepEqual([none.ok, none.message], [false, 'Nothing to save yet. Choose an answer first.']);
  const how = JSON.parse((await x.say({ answer: 'related', wa: 'Pat Hill' }, true)).text); assert.deepEqual([how.ok, how.message], [false, 'Choose how they’re related.']); assert.equal((await x.q("SELECT count(*) n FROM songs WHERE writers <> ''"))[0].n, 0); assert.equal((await linked(x.db)).families.length, 0);
  const wrote = JSON.parse((await x.say({ wa: 'Nahum Tate' }, true)).text); assert.ok(wrote.ok && wrote.stays); assert.match((await x.go('/herd/tidy')).text, /Written by Nahum Tate/);
});
test('a parody links to what it is a parody of, and unlinking forgets it', async () => {
  const x = await setup(); assert.match((await x.say({ answer: 'related', how: 'parody', first: 'a' })).to, /done=linked/); const page = (k) => x.go(`/songs/${k}`).then((r) => r.text);
  assert.match(await page('while-shepherds-watched'), /Washed<\/a> <span>A parody of this song, sung 1 time/); assert.match(await page('while-shepherds-washed'), /Watched<\/a> <span>This song is a parody of it, sung 2 times/);
  // Said again, it's corrected rather than doubled. Without knowing which came first, neither is called the original.
  await x.go('/herd/links', { a: B, b: A, kind: 'related', lead: 'none', how: 'tune' }); assert.equal((await x.q('SELECT count(*) n FROM song_relations'))[0].n, 1); assert.match(await page('while-shepherds-washed'), /Same tune, different words, sung/);
  await x.say({ answer: 'related', how: 'answer' }); assert.match(await page('while-shepherds-washed'), /One follows on from the other/);
  const [f] = (await linked(x.db)).families; await leaveFamily(x.db, f.id, 'while-shepherds-washed'); assert.equal((await x.q('SELECT count(*) n FROM song_relations'))[0].n, 0);
});
test('Same person corrects the name, and Different people keeps both', async () => {
  let x = await setup(); const who = async () => (await x.q('SELECT DISTINCT singer FROM sung ORDER BY 1')).map((r) => r.singer), say = (more) => x.go('/herd/match', { kind: 'singer', a: 'Ann Smith', b: 'Ann Smyth', from: 'list', title: 'a', ...more });
  const page = (await x.go('/herd/tidy?kind=singer')).text; assert.match(page, /<h1>Same person\?<\/h1>.*Are these the same person\?/); assert.doesNotMatch(page, /Related songs/);
  await say({ answer: 'same', title: 'b' }); assert.deepEqual(await who(), ['Ann Smyth', 'Bo Lee']);
  x = await setup(); await say({ answer: 'same', title: 'other', other: 'Anne Smith' }); assert.deepEqual(await who(), ['Anne Smith', 'Bo Lee']);
  x = await setup(); await say({ what: 'different' }); assert.deepEqual(await who(), ['Ann Smith', 'Ann Smyth', 'Bo Lee']); assert.match((await x.go('/herd/tidy?kind=singer')).text, /None waiting/);
});
