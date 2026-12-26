// What songherders, archivists and admins can each reach.
import { addLine, LINES } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import app from '../src/index.js';
import { openDatabase } from '../src/sqlite-d1.js';
import { addPerson, setPassword, setPerson } from '../src/accounts.js';
import { suggest } from '../src/suggest.js';

const H = 'https://x.test'; let ip = 0;
async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A', '2026-01-05', 't', 1, 'published'), (2, 'B', '2026-02-02', 'u', 1, 'draft'), (3, 'C', '2026-03-02', 'w', 1, 'published')");
  for (const [l, p, who, song] of [[1, 0, 'Ann Smith', 'Joe Hil'], [1, 1, 'Ann', 'Old Paint'], [2, 0, 'Ann Smith', 'Joe Hil'], [3, 0, 'Ann Smith', 'Joe Hil']]) addLine(raw, l, p, who, song);
  raw.exec("INSERT INTO import_posts (fingerprint, text, posted) VALUES ('f', 'Old post', '2020-01-01')");
  const slug = raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug; raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' };
  const client = async (form) => {
    let cookie = ''; const addr = `10.7.${++ip}.1`, go = (p, init = {}) => app.request(H + p, { ...init, headers: { origin: H, cookie, 'cf-connecting-ip': addr } }, env);
    cookie = (await go('/login', { method: 'POST', body: new URLSearchParams(form) })).headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    return { go, text: async (p) => (await (await go(p)).text()).replace(/\s+/g, ' '), post: (p, b = {}) => go(p, { method: 'POST', body: new URLSearchParams(b) }) };
  };
  const person = async (name, change) => { const { id } = await addPerson(db, name, false); await setPassword(db, id, name, 'long enough pass'); if (change) await setPerson(db, id, change); return Object.assign(await client({ login: name, password: 'long enough pass' }), { id }); };
  const q = async (s) => (await db.prepare(s).all()).results;
  return { db, q, slug, client, person, songs: async () => (await q('SELECT song FROM sung ORDER BY setlist_id, position')).map((r) => r.song) };
}

// Every address under /herd has to be on one of these lists, so a new tool can't be left open by accident.
const ARCHIVISTS = ['GET /herd/videos', 'POST /herd/videos', 'GET /herd/import', 'POST /herd/import', 'POST /herd/import/ready', 'POST /herd/drafts', 'GET /herd/import/:id{[0-9]+}', 'POST /herd/import/:id{[0-9]+}/draft', 'POST /herd/import/:id{[0-9]+}/replace', 'POST /herd/import/restore', 'POST /herd/import/:id{[0-9]+}/:what{skip|restore}',
  'GET /herd/clean', 'GET /herd/tidy', 'POST /herd/tidy', 'POST /herd/tidy/undo/:id{[0-9]+}', 'POST /herd/tidy/pairs', 'POST /herd/match', 'GET /herd/who', 'POST /herd/who', 'GET /herd/twins', 'POST /herd/twins', 'GET /herd/namesakes', 'POST /herd/namesakes', 'GET /herd/aka', 'POST /herd/aka', 'GET /herd/links', 'GET /herd/link', 'POST /herd/links', 'POST /herd/links/lead', 'POST /herd/links/undo', 'POST /herd/writers/name', 'GET /herd/roud'];
const HERDERS = ['GET /herd', 'GET /herd/new', 'GET /herd/live', 'GET /herd/edit/:id', 'POST /herd/save', 'GET /herd/preview/:id', 'POST /herd/email/:id', 'POST /herd/email/:id/again', 'POST /herd/email/:id/test', 'POST /herd/publish/:id', 'POST /herd/unpublish/:id', 'POST /herd/delete/:id', 'GET /herd/drafts',
  'GET /herd/words/:key', 'POST /herd/words/:key', 'POST /herd/roud', 'POST /herd/writers/song', 'GET /herd/download', 'GET /herd/submissions', 'POST /herd/submissions/:id{[0-9]+}', 'GET /herd/suggestions', 'POST /herd/suggestions/:id{[0-9]+}', 'GET /herd/names', 'GET /herd/singers/:name', 'POST /herd/groups', 'POST /herd/credits', 'POST /herd/names', 'GET /herd/history',
  'GET /herd/account', 'POST /herd/account', 'POST /herd/account/email'];
const filled = (p) => p.replace(/:what\{.*?\}/, 'skip').replace(/:\w+(\{.*?\})?/g, '1');

test('every archivist tool turns songherders and the shared passcode away, and nothing changes', async () => {
  const x = await setup(), ann = await x.person('ann'), arch = await x.person('arch', { archivist: 1 }), shared = await x.client({ passcode: 'pass', password: 'pass' });
  const routes = [...new Set(app.routes.filter((r) => r.path.startsWith('/herd') && r.method !== 'ALL').map((r) => `${r.method} ${r.path}`))].filter((r) => !/\/herd\/(pages|people|messages)/.test(r));
  assert.deepEqual(routes.filter((r) => !ARCHIVISTS.includes(r) && !HERDERS.includes(r)), []);
  assert.deepEqual([...ARCHIVISTS, ...HERDERS].filter((r) => !routes.includes(r)), []);
  const before = JSON.stringify(await x.q(LINES)), history = (await x.q('SELECT count(*) n FROM history'))[0].n;
  assert.equal((await shared.go('/herd/drafts')).status, 200);
  for (const r of ARCHIVISTS) {
    const [method, path] = r.split(' '), form = { kind: 'song', a: 'Joe Hil', b: 'Old Paint', keep: 'b', from: 'Joe Hil', to: 'Joe Hill', what: 'rename', id: '2', name: 'Ann', u: '1|Ann' };
    for (const who of [ann, shared]) assert.equal((method === 'GET' ? await who.go(filled(path)) : await who.post(filled(path), form)).status, 403, r);
    if (method === 'GET') assert.notEqual((await arch.go(filled(path))).status, 403, r);
  }
  assert.equal((await ann.post('/herd/roud', { s: 'old-paint', 'n-old-paint': '5', what: 'yes' })).status, 403);
  assert.equal(JSON.stringify(await x.q(LINES)), before); assert.equal((await x.q('SELECT count(*) n FROM history'))[0].n, history);
  assert.equal((await x.q("SELECT count(*) n FROM setlists WHERE status = 'draft'"))[0].n, 1);
});
test('songherders aren’t shown links or buttons they can’t use, and archivists are', async () => {
  const x = await setup(), ann = await x.person('ann'), arch = await x.person('arch', { archivist: 1 }), night = `/setlists/${x.slug}/2026-01-05`;
  const closed = /(?:href|action)="\/herd\/(?:import|clean|tidy|twins|namesakes|aka|links?|match|who|writers\/name)|href="\/herd\/roud|action="\/herd\/drafts/;
  const singer = (await ann.text('/singers')).match(/href="(\/singers\/ann-s[^"]*)"/)[1];
  for (const p of ['/', '/setlists', '/songs/joe-hil', '/songs/old-paint', singer, night, `/setlists/${x.slug}/2026-02-02`, '/herd/drafts', '/herd/names', '/herd/singers/Ann%20Smith', '/herd/suggestions', '/herd/edit/1', '/herd/history', '/herd/submissions']) {
    const t = await ann.text(p); assert.match(t, /Names and groups/, p); assert.doesNotMatch(t, closed, p); assert.match(await arch.text(p), closed, p);
  }
  assert.match(await ann.text('/songs/joe-hil'), /Suggest a fix/); assert.match(await ann.text(night), /press Edit and add it/); assert.match(await arch.text(night), /See our best guesses/);
  assert.match(await ann.text('/herd/drafts'), /Open a draft to finish or publish it/); assert.doesNotMatch(await ann.text('/herd/drafts'), /Needs a look/); assert.match(await arch.text('/herd/drafts'), /Needs a look/);
});
test('songherders can still fix one night, one song, and names and groups', async () => {
  const x = await setup(), ann = await x.person('ann');
  assert.equal((await ann.post('/herd/publish/2')).status, 303); assert.equal((await x.q("SELECT count(*) n FROM setlists WHERE status = 'draft'"))[0].n, 0);
  assert.match((await ann.post('/herd/writers/song', { song: 'Old Paint', writers: 'Pat Rivers' })).headers.get('location'), /done=writer/);
  assert.match((await ann.post('/herd/roud', { song: 'old-paint', number: '915' })).headers.get('location'), /done=roud/);
  await ann.post('/herd/names', { name: 'Ann Smith', choice: 'full' }); assert.equal((await x.q('SELECT count(*) n FROM people WHERE shown IS NOT NULL'))[0].n, 1);
  await ann.post('/herd/groups', { name: 'The Pair', members: 'Ann Smith, Bo Jones' }); assert.equal((await x.q("SELECT count(*) n FROM groups WHERE name = 'The Pair'"))[0].n, 1);
});
test('a suggested fix to every night waits for an archivist', async () => {
  const x = await setup(), ann = await x.person('ann'), arch = await x.person('arch', { archivist: 1 }), row = { song: 'Joe Hil', song_key: 'joe-hil', singer: 'Ann Smith' };
  await suggest(x.db, { setlistId: 1, position: 0, field: 'song', row, wanted: 'Joe Hill' });
  // A songherder who asks for every night anyway only changes the one.
  await ann.post('/herd/suggestions/1', { what: 'approve', to: 'Joe Hill', scope: 'everywhere' }); assert.deepEqual(await x.songs(), ['Joe Hill', 'Old Paint', 'Joe Hil', 'Joe Hil']);
  await ann.post('/herd/suggestions/1', { what: 'reopen' }); assert.deepEqual(await x.songs(), ['Joe Hil', 'Old Paint', 'Joe Hil', 'Joe Hil']);
  await suggest(x.db, { field: 'song', row, wanted: 'Joe Hill' });
  assert.match(await ann.text('/herd/suggestions'), /an archivist needs to approve it/); assert.equal((await ann.post('/herd/suggestions/2', { what: 'approve', to: 'Joe Hill' })).status, 403); assert.equal((await x.songs())[0], 'Joe Hil');
  await arch.post('/herd/suggestions/2', { what: 'approve', to: 'Joe Hill', scope: 'everywhere' }); assert.deepEqual(await x.songs(), ['Joe Hill', 'Old Paint', 'Joe Hill', 'Joe Hill']);
  assert.equal((await ann.post('/herd/suggestions/2', { what: 'reopen' })).status, 403); assert.equal((await x.songs())[0], 'Joe Hill');
});
test('admins make and remove archivists, it takes hold at once, and nobody can promote themselves', async () => {
  const x = await setup(), roo = await x.person('roo', { admin: 1 }), ann = await x.person('ann'), arch = await x.person('arch', { archivist: 1 });
  assert.equal((await roo.go('/herd/tidy')).status, 200);
  for (const who of [ann, arch]) assert.equal((await who.post(`/herd/people/${ann.id}`, { what: 'archivist' })).status, 403);
  assert.equal((await ann.go('/herd/tidy')).status, 403);
  await roo.post(`/herd/people/${ann.id}`, { what: 'archivist' }); assert.equal((await ann.go('/herd/tidy')).status, 200); assert.match(await roo.text('/herd/people'), /<strong>ann<\/strong><span>Archivist/);
  await roo.post(`/herd/people/${ann.id}`, { what: 'noarchivist' }); assert.equal((await ann.go('/herd/tidy')).status, 403);
  await roo.post('/herd/people', { name: 'New Person', archivist: '1' }); assert.deepEqual({ ...(await x.q("SELECT admin, archivist FROM herders WHERE name = 'New Person'"))[0] }, { admin: 0, archivist: 1 });
  assert.match(await roo.text('/herd/history'), /Invited New Person as an archivist/);
});
