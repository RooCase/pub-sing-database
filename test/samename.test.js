import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import app from '../src/index.js';
import { addPerson, setPassword, setPerson } from '../src/accounts.js';
import { openDatabase } from '../src/sqlite-d1.js';
import { addLine, choose } from './lines.js';

const H = 'https://x.test';
test('two people with one name can be told apart, privately if they asked for that, and put back', async () => {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8')); raw.close(); const db = openDatabase(path);
  const env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' }, all = async (s) => (await db.prepare(s).all()).results, sing = (await all('SELECT id, slug FROM sings LIMIT 1'))[0];
  const night = async (date, ...lines) => { const { id } = await db.prepare("INSERT INTO setlists (title, date, intro, save_token, sing_id, status) VALUES ('A sing', ?, '', ?, ?, 'published') RETURNING id").bind(date, date, sing.id).first(); lines.forEach(([who, song], i) => addLine(db, id, i, who, song)); return id; };
  const one = await night('2026-01-05', ['Dan Baker', 'The Fox'], ['Ann Lee and Dan Baker', 'Old Paint']); await night('2026-02-02', ['Dan Baker', 'Rolling Home']); await choose(db, 'Dan Baker', 'initial');
  const { id } = await addPerson(db, 'arch', false); await setPassword(db, id, 'arch', 'long enough pass'); await setPerson(db, id, { archivist: 1 });
  const cookie = (await app.request(`${H}/login`, { method: 'POST', headers: { origin: H }, body: new URLSearchParams({ login: 'arch', password: 'long enough pass' }) }, env)).headers.get('set-cookie').split(';')[0];
  const get = async (p, c = cookie) => (await (await app.request(H + p, { headers: c ? { cookie: c } : {} }, env)).text()).replace(/\s+/g, ' ');
  const move = (from, to, ...nights) => app.request(`${H}/herd/namesakes`, { method: 'POST', headers: { cookie, origin: H }, body: new URLSearchParams([['from', from], ['to', to], ...nights.map((n) => ['night', n])]) }, env);
  const singers = async () => (await all('SELECT singer FROM sung ORDER BY setlist_id, position')).map((r) => r.singer);

  assert.match(await get('/herd/namesakes?name=Dan%20Baker'), /Is Dan Baker two people\?/);
  for (const [to, why] of [['dan baker', 'name'], ['Dan and Bob', 'name'], ['Everyone', 'name'], ['', 'name']]) assert.match((await move('Dan Baker', to, one)).headers.get('location'), new RegExp(`done=${why}`));
  assert.match((await move('Dan Baker', 'Dan Baker (Duluth)')).headers.get('location'), /done=none/);
  const before = await all('SELECT id FROM performances ORDER BY id');
  assert.match((await move('Dan Baker', 'Dan Baker (Duluth)', one, 999)).headers.get('location'), /done=moved1/);
  assert.deepEqual(await singers(), ['Dan Baker (Duluth)', 'Ann Lee and Dan Baker (Duluth)', 'Dan Baker']); assert.deepEqual(await all('SELECT id FROM performances ORDER BY id'), before);
  // The new name keeps the choice the old one had, and the public never sees more than it did.
  for (const p of [`/setlists/${sing.slug}/2026-01-05`, '/singers', '/songs/fox', '/feed.xml']) { const page = await get(p, ''); assert.doesNotMatch(page, /Baker|Duluth|Dan \(/i, p); assert.match(page, /Dan B\./, p); }
  const links = [...new Set((await get('/singers', '')).match(/\/singers\/dan-b-[0-9a-f]+/g))]; assert.equal(links.length, 2);
  assert.deepEqual((await Promise.all(links.map(async (l) => (await get(l, '')).match(/(\d) songs?, /)[1]))).sort(), ['1', '2']);
  // They're never offered as one person, the page shows both, and the change is in the history.
  assert.equal((await all('SELECT * FROM people_apart')).length, 1); assert.match(await get('/herd/namesakes?name=Dan%20Baker%20(Duluth)'), /People called Dan Baker<\/h1>/); assert.match(await get('/herd/history'), /Said “Dan Baker” was “Dan Baker \(Duluth\)”/);
  assert.match((await move('Dan Baker (Duluth)', 'Dan Baker', one)).headers.get('location'), /done=moved1/);
  assert.deepEqual(await singers(), ['Dan Baker', 'Ann Lee and Dan Baker', 'Dan Baker']);
  // Open editors are told about the night that changed, and only that one.
  const versions = (await all('SELECT version FROM setlists ORDER BY id')).map((r) => r.version); assert.equal(versions[0], versions[1] + 2);
});
