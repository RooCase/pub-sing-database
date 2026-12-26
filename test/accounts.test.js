import { addLine, choose } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { addPerson, setPassword, strength } from '../src/accounts.js';
import { changesBetween } from '../src/audit.js';
import app from '../src/index.js';

const H = 'https://x.test'; strength.logN = 12;
let ip = 0;
function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'Public night', '2026-01-05', 't', 1, 'published'), (2, 'Secret draft', '2026-02-02', 'u', 1, 'draft')");
  addLine(raw, 1, 0, 'Ann Smith', 'Joe Hill'); addLine(raw, 2, 0, 'Ann Smith', 'Hidden Song'); choose(raw, 'Ann Smith', 'initial');
  const slug = raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug; raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' };
  const client = () => {
    const jar = new Map(), addr = `10.9.${++ip}.1`;
    const go = async (path, init = {}) => {
      const res = await app.request(H + path, { ...init, headers: { Origin: H, 'cf-connecting-ip': addr, cookie: [...jar].map(([k, x]) => `${k}=${x}`).join('; '), ...init.headers } }, env);
      for (const x of res.headers.getSetCookie()) { const [pair] = x.split(';'), k = pair.split('=')[0], value = pair.slice(k.length + 1); if (/max-age=0/i.test(x)) jar.delete(k); else jar.set(k, value); }
      return res;
    };
    return { jar, get: (p) => go(p), text: async (p) => (await go(p)).text(), post: (p, body = {}, headers = {}) => go(p, { method: 'POST', body: new URLSearchParams(body), headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers } }),
      save: (body) => go('/herd/save', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) };
  };
  const q = async (s, ...a) => (await db.prepare(s).bind(...a).all()).results;
  const join = async (name, admin) => { const { id } = await addPerson(db, name, admin); await setPassword(db, id, name.toLowerCase(), 'correct horse'); const c = client(); assert.equal((await c.post('/login', { login: name, password: 'correct horse' })).status, 303); return Object.assign(c, { id }); };
  return { db, env, q, client, join, night: `/setlists/${slug}/2026-01-05`, draft: `/setlists/${slug}/2026-02-02` };
}

test('an invite works once, and the password then signs in', async () => {
  const { db, client, q } = setup(), { token } = await addPerson(db, 'Di', false), c = client();
  assert.match(await c.text(`/invite/${token}`), /Welcome, Di/); assert.equal((await q('SELECT password FROM herders'))[0].password, '');
  assert.equal((await c.post(`/invite/${token}`, { login: 'di', password: 'short' })).status, 400);
  assert.equal((await c.post(`/invite/${token}`, { login: 'di', password: 'long enough now' })).status, 303); assert.match(await c.text('/setlists'), /Start a setlist/);
  assert.equal((await client().get(`/invite/${token}`)).status, 404);
  const [h] = await q('SELECT * FROM herders'); assert.doesNotMatch(h.password, /long enough now/); assert.equal(h.invite_hash, null);
  assert.equal((await client().post('/login', { login: 'DI', password: 'long enough now' })).status, 303); assert.equal((await client().post('/login', { login: 'di', password: 'wrong' })).status, 401);
  const late = await addPerson(db, 'Late', false); await q("UPDATE herders SET invite_until = '2020-01-01' WHERE name = 'Late'"); assert.equal((await client().get(`/invite/${late.token}`)).status, 404);
});
test('signed out and "view as everyone else" both hide drafts, names and controls', async () => {
  const { client, join, night, draft } = setup(), out = client(), roo = await join('Roo', true);
  const hidden = async (c) => {
    assert.equal((await c.get(draft)).status, 404); assert.doesNotMatch(await c.text(night), /Ann Smith|Unpublish|herd\/edit/);
    assert.doesNotMatch(await c.text('/setlists'), /Secret draft|Start a setlist/); assert.equal((await c.get('/songs/hidden-song')).status, 404);
  };
  await hidden(out); assert.match(await roo.text(night), /Unpublish/); assert.match(await roo.text(draft), /Only songherders can see this/); assert.match(await roo.text('/setlists'), /Secret draft/);
  assert.equal((await roo.post('/view', { as: 'public', back: night })).headers.get('location'), night);
  await hidden(roo); assert.match(await roo.text(night), /You’re seeing what everyone else sees/);
  await roo.post('/view', { as: 'herder', back: '/' }); assert.match(await roo.text(night), /Unpublish/);
  for (const bad of ['//evil.test', 'https://evil.test', '/\\evil.test', '/\t/evil.test']) assert.equal((await roo.post('/view', { as: 'public', back: bad })).headers.get('location'), '/', bad);
});
test('every songherder address needs a sign-in, and people pages need an admin', async () => {
  const { client, join } = setup(), out = client(), shared = client(), herder = await join('Bo', false), admin = await join('Roo', true);
  await shared.post('/login', { password: 'pass' });
  for (const p of ['/herd', '/herd/new?sing=merlins', '/herd/edit/1', '/herd/preview/1', '/herd/import', '/herd/names', '/herd/tidy', '/herd/suggestions', '/herd/history', '/herd/download', '/herd/people', '/herd/account', '/herd/singers/Ann%20Smith']) assert.equal((await out.get(p)).headers.get('location'), '/login', p);
  for (const p of ['/herd/publish/2', '/herd/unpublish/1', '/herd/delete/2', '/herd/names', '/herd/tidy', '/herd/people', '/herd/people/shared', '/herd/suggestions/1']) assert.equal((await out.post(p)).headers.get('location'), '/login', p);
  assert.equal((await out.save({ id: 1 })).status, 401);
  for (const c of [shared, herder]) { assert.equal((await c.get('/herd/people')).status, 403); assert.equal((await c.post('/herd/people', { name: 'Eve', admin: '1' })).status, 403); assert.equal((await c.post(`/herd/people/${herder.id}`, { what: 'admin' })).status, 403); assert.equal((await c.post('/herd/people/shared', { on: '0' })).status, 403); }
  assert.equal((await admin.get('/herd/people')).status, 200); assert.equal((await admin.post('/herd/people', { name: 'Eve' }, { Origin: 'https://evil.test' })).status, 403);
  const forged = client(); forged.jar.set('herder', `person:${admin.id}:2`); assert.equal((await forged.get('/herd/people')).headers.get('location'), '/login');
});
test('turning someone off, a new password, or ending the shared passcode signs them out', async () => {
  const { client, join, q } = setup(), bo = await join('Bo', false), roo = await join('Roo', true), shared = client();
  const isIn = async (c) => /Sign out/.test(await c.text('/setlists'));
  await shared.post('/login', { password: 'pass' }); assert.ok(await isIn(shared)); await roo.post('/herd/people/shared', { on: '0' }); assert.ok(!(await isIn(shared)));
  assert.equal((await client().post('/login', { password: 'pass' })).status, 401); assert.ok(await isIn(roo));
  assert.ok(await isIn(bo)); await roo.post(`/herd/people/${bo.id}`, { what: 'off' }); assert.ok(!(await isIn(bo))); assert.equal((await client().post('/login', { login: 'bo', password: 'correct horse' })).status, 401);
  assert.equal((await roo.post(`/herd/people/${roo.id}`, { what: 'herder' })).status, 400); assert.equal((await q('SELECT admin FROM herders WHERE id = ?', roo.id))[0].admin, 1);
  const other = client(); await other.post('/login', { login: 'roo', password: 'correct horse' });
  assert.equal((await roo.post('/herd/account', { current: 'nope', login: 'roo', password: 'another good one' })).status, 401);
  assert.equal((await roo.post('/herd/account', { current: 'correct horse', login: 'roo', password: 'another good one' })).status, 200); assert.ok(await isIn(roo)); assert.ok(!(await isIn(other)));
});
test('guessing passwords gets blocked, even all at once', async () => {
  const { client, join } = setup(); await join('Roo', true); const c = client();
  const got = await Promise.all(Array.from({ length: 14 }, () => c.post('/login', { login: 'roo', password: 'guess' }).then((r) => r.status)));
  assert.equal(got.filter((s) => s === 401).length, 10); assert.equal(got.filter((s) => s === 429).length, 4); assert.equal((await c.post('/login', { login: 'roo', password: 'correct horse' })).status, 429);
});
test('the history says who changed what', async () => {
  const { join, q, night } = setup(), roo = await join('Roo', true), sing = (await q('SELECT sing_id, version FROM setlists WHERE id = 1'))[0];
  const body = (rows, version) => ({ id: 1, version, singId: sing.sing_id, title: 'Public night', date: '2026-01-05', intro: '', rows });
  assert.equal((await roo.save(body([{ singer: 'Ann Smith', song: 'Joe Hill', credit: 'Hayes' }, { singer: 'Bo Jones', song: 'New One' }], 1))).status, 200);
  await roo.save(body([{ singer: 'Ann Smith', song: 'Joe Hill', credit: 'Hayes' }, { singer: 'Bo Jones', song: 'New One' }], 2));
  await roo.post('/herd/tidy', { kind: 'song', what: 'rename', from: 'New One', to: 'Newer One' }); await roo.post('/herd/names', { name: 'Ann Smith', choice: 'full', from: 'singer' }); await roo.post('/herd/delete/2');
  const page = await roo.text('/herd/history');
  for (const t of [/Edited/, /2 changes/, /Joe Hill, Ann Smith \(Hayes\)/, /Changed the song “New One” to “Newer One” everywhere \(1 line\)/, /Ann Smith: full name/, /Deleted the draft “Secret draft”/, /Hidden Song/]) assert.match(page, t);
  assert.equal((page.match(/<strong>Edited<\/strong>/g) ?? []).length, 1); assert.match(await roo.text(night), /Last changed by Roo/);
});
test('compares two versions line by line', () => {
  const r = (song, singer = 'A', x = {}) => ({ song, singer, credit: '', comment: '', after_break: 0, ...x }), v = (...rows) => ({ title: 'T', date: 'd', sing: 's', intro: '', rows });
  assert.deepEqual(changesBetween(v(r('1'), r('2'), r('3')), v(r('1'), r('3'))), [{ what: 'Removed', was: '2, A' }]);
  assert.deepEqual(changesBetween(v(r('1'), r('2')), v(r('1'), r('2', 'B'))), [{ what: 'Changed', was: '2, A', now: '2, B' }]);
  assert.deepEqual(changesBetween(v(r('1'), r('2'), r('3')), v(r('3'), r('1'), r('2'))), [{ what: 'Moved', now: '3, A' }]);
  assert.deepEqual(changesBetween(v(r('1')), { ...v(r('1'), r('2')), title: 'U' }), [{ what: 'Title', was: 'T', now: 'U' }, { what: 'Added', now: '2, A' }]);
});
test('saving a list gives new titles the site’s capitals, and a known title its usual form', async () => {
  const x = setup(), c = await x.join('Pat', false), save = async (rows, version) => { const r = await (await c.save({ id: 2, version, title: 'Secret draft', date: '2026-02-02', intro: '', singId: 1, rows })).json(); return [r.version, (await x.q('SELECT song FROM sung WHERE setlist_id = 2 ORDER BY position')).map((p) => p.song)]; };
  const [{ version }] = await x.q('SELECT version FROM setlists WHERE id = 2');
  const [v, songs] = await save([{ singer: 'Ann', song: 'roll the old chariot along' }, { singer: 'Bo', song: 'joe hill' }, { singer: 'Cy', song: 'HMCS Sackville' }], version); assert.deepEqual(songs, ['Roll the Old Chariot Along', 'Joe Hill', 'HMCS Sackville']);
  // A one-off title can be recapitalized by hand, but not one other nights use.
  assert.deepEqual((await save([{ singer: 'Ann', song: 'Roll The Old Chariot Along' }, { singer: 'Bo', song: 'JOE Hill' }], v))[1], ['Roll The Old Chariot Along', 'Joe Hill']);
});
