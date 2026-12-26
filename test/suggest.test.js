import { setSingers } from '../src/store.js';
import { addLine, choose, LINES } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { MAX_OPEN, approve, dismiss, listSuggestions, openCount, reopen, scopes, suggest } from '../src/suggest.js';
import app from '../src/index.js';

const H = 'https://x.test';
function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'T', '2026-01-05', 't', 1, 'published'), (2, 'D', '2026-02-02', 'u', 1, 'draft'), (3, 'U', '2026-03-02', 'w', 1, 'published')");
  [[1, 0, 'Ann Smith', 'Sailors prayer'], [1, 1, 'Bo Jones and Cy Hill', 'Joe Hil', 'Hayes'], [2, 0, 'Ann Smith', 'Secret Draft'], [3, 0, 'Ann Smith', "Sailor's Prayer"]].forEach((r) => addLine(raw, ...r));
  for (const n of ['Ann Smith', 'Bo Jones']) choose(raw, n, 'initial');
  const slug = raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug; raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'p', SESSION_SECRET: 'secret-secret-secret' };
  const q = async (s) => (await db.prepare(s).all()).results;
  const post = (body, ip = '1.1.1.1', headers = {}) => app.request(`${H}/suggest`, { method: 'POST', headers: { Origin: H, 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': ip, ...headers }, body: new URLSearchParams(body) }, env);
  return { db, env, q, slug, post };
}
const line = async (q, set, pos) => (await q(`SELECT * FROM sung WHERE setlist_id = ${set} AND position = ${pos}`))[0];

test('a visitor can suggest, and nothing changes until it is approved', async () => {
  const { db, q, slug, post } = setup(), before = JSON.stringify(await q(LINES));
  assert.equal((await post({ sing: slug, date: '2026-01-05', line: '1', field: 'song', wanted: ' Joe  Hill ', who: 'Di' })).status, 200);
  await post({ sing: slug, date: '2026-01-05', line: '1', field: 'song', wanted: 'Joe Hill' });
  assert.equal(await openCount(db), 1); assert.equal(JSON.stringify(await q(LINES)), before);
  assert.equal(await approve(db, 1, 'Joe Hill', 'here'), 1);
  assert.deepEqual([(await line(q, 1, 1)).song, (await line(q, 1, 1)).song_key], ['Joe Hill', 'joe-hill']);
  assert.equal((await q('SELECT version FROM setlists WHERE id = 1'))[0].version, 2);
  assert.equal(await approve(db, 1, 'Again', 'here'), 'gone');
  await reopen(db, 1); assert.equal(JSON.stringify(await q(LINES)), before); assert.equal(await openCount(db), 1);
});
test('one title can be fixed everywhere and undone', async () => {
  const { db, q, post } = setup();
  assert.equal((await post({ song: 'sailors-prayer', field: 'song', wanted: "The Sailor's Prayer" })).status, 200);
  const [g] = await listSuggestions(db, "g.status = 'open'"); assert.deepEqual(scopes(g), ['everywhere']);
  assert.equal(await approve(db, g.id, g.wanted, 'here'), 2); assert.equal((await line(q, 3, 0)).song, "The Sailor's Prayer");
  await reopen(db, g.id); assert.equal((await line(q, 1, 0)).song, 'Sailors prayer');
});
test('a shared credit only changes on its own night, and a moved or edited line is left alone', async () => {
  const { db, q } = setup(), row = await line(q, 1, 1);
  await suggest(db, { setlistId: 1, position: 1, field: 'singer', row, wanted: 'Bo Jones' });
  const [g] = await listSuggestions(db, "g.status = 'open'"); assert.deepEqual(scopes(g), ['here']);
  await q("UPDATE performances SET position = 5 WHERE setlist_id = 1 AND position = 1"); assert.equal(await approve(db, g.id, 'Bo Jones', 'everywhere'), 1);
  await suggest(db, { setlistId: 1, position: 0, field: 'credit', row: await line(q, 1, 0), wanted: 'Tom Lewis' });
  { const { id } = await line(q, 1, 0); db.tx((t) => setSingers(t, id, 'Someone Else')); }
  assert.equal(await approve(db, 2, 'Tom Lewis', 'here'), 'changed'); assert.equal((await line(q, 1, 0)).credit, '');
  await dismiss(db, 2); assert.equal(await openCount(db), 0);
});
test('drafts, bad choices, other sites, bots and floods are turned away', async () => {
  const { db, env, slug, post } = setup(), ok = { sing: slug, date: '2026-01-05', line: '1', field: 'song', wanted: 'X' };
  assert.equal((await post({ ...ok, date: '2026-02-02' }, '2.2.2.2')).status, 404); assert.equal((await post({ song: 'secret-draft', field: 'song', wanted: 'X' }, '2.2.2.2')).status, 404);
  assert.equal((await app.request(`${H}/suggest?song=secret-draft`, {}, env)).status, 404);
  for (const bad of [{ field: 'status' }, { field: '__proto__' }, { line: '99' }, { line: '' }, { wanted: '  ' }, { wanted: 'Joe Hil' }]) assert.equal((await post({ ...ok, ...bad }, '2.2.2.2')).status, 400, JSON.stringify(bad));
  assert.equal((await post(ok, '2.2.2.2', { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await post({ ...ok, website: 'spam' }, '3.3.3.3')).status, 200); assert.equal(await openCount(db), 0);
  for (const path of ['/herd/suggestions', '/herd/suggestions/1']) assert.notEqual((await app.request(H + path, { method: path.endsWith('1') ? 'POST' : 'GET', headers: { Origin: H } }, env)).status, 200);
  const got = []; for (let i = 0; i < 11; i++) got.push((await post({ ...ok, wanted: `Title ${i}` }, '4.4.4.4')).status);
  assert.deepEqual([got.slice(0, 10).every((s) => s === 200), got[10]], [true, 429]);
  for (let i = await openCount(db); i < MAX_OPEN; i++) await db.prepare("INSERT INTO suggestions (field, wanted, at) VALUES ('other', 'x', '2026-01-01')").run();
  assert.equal(await suggest(db, { field: 'other', wanted: 'one more' }), 'full');
});
test('the public form shows chosen names only, and typed text stays plain text', async () => {
  const { env, slug, post } = setup(), page = await (await app.request(`${H}/suggest?sing=${slug}&date=2026-01-05`, {}, env)).text();
  assert.match(page, /1\. Sailors prayer, Ann S\./); assert.doesNotMatch(page, /Ann Smith|Bo Jones/);
  const back = await (await post({ sing: slug, date: '2026-01-05', line: '', field: 'song', wanted: '"><script>alert(1)</script>' }, '5.5.5.5')).text();
  assert.doesNotMatch(back, /<script>alert/);
});
