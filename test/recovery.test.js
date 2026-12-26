import { addLine } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { checkPassword, hashPassword, signIn } from '../src/accounts.js';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { addPerson, setPassword, strength } from '../src/accounts.js';
import app from '../src/index.js';

const H = 'https://x.test'; strength.logN = 12;
let ip = 0;
function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'Public night', '2026-01-05', 't', 1, 'published'), (2, 'Secret draft', '2026-02-02', 'u', 1, 'draft')");
  addLine(raw, 1, 0, 'Ann Smith', 'Joe Hill'); addLine(raw, 2, 0, 'Ann Smith', 'Hidden Song');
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


// A stand-in for SMTP2GO that keeps what it's sent.
async function withMail(x) {
  const sent = [], server = createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => { res.setHeader('Content-Type', 'application/json'); if (req.url.endsWith('/email/send')) { sent.push(JSON.parse(body)); res.end(JSON.stringify({ data: { succeeded: 1, failed: 0 } })); } else res.end(JSON.stringify({ data: {} })); }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); server.unref();
  Object.assign(x.env, { SMTP2GO_API_KEY: 'k', MAIL_FROM: 'setlists@x.test', SMTP2GO_URL: `http://127.0.0.1:${server.address().port}`, MAIL_TODAY: '2026-02-10' });
  const until = async (n) => { for (let i = 0; i < 100 && sent.length < n; i++) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => setTimeout(r, 40)); return sent.length; };
  const link = (kind) => sent.findLast((m) => m.text_body.includes(`/${kind}/`)).text_body.match(new RegExp(`/${kind}/[\\w-]+`))[0];
  return Object.assign(x, { sent, until, link, close: () => server.close() });
}
const withEmail = async (x, name, admin, email) => { const c = await x.join(name, admin); await x.q('UPDATE herders SET email = ? WHERE id = ?', email, c.id); return c; };

test('an old password still works, and is made stronger on the way in', async () => {
  const { db, q, join } = setup(), c = await join('Bo', false); strength.logN = 11; const light = (await hashPassword('correct horse')).split(':').slice(1); strength.logN = 12;
  assert.equal(light[0], '11'); await q('UPDATE herders SET password = ? WHERE id = ?', `scrypt:${light.join(':')}`, c.id); assert.equal(await signIn(db, 'bo', 'wrong horse!'), null); assert.match((await q('SELECT password FROM herders'))[0].password, /^scrypt:11:/);
  assert.ok(await signIn(db, 'bo', 'correct horse')); assert.match((await q('SELECT password FROM herders'))[0].password, /^scrypt:12:/); assert.ok(await signIn(db, 'bo', 'correct horse')); assert.match(await c.text('/setlists'), /Sign out/);
  // The unlabeled kind, as stored before.
  const { scryptSync } = await import('node:crypto'), salt = Buffer.alloc(16, 7), old = `${salt.toString('hex')}:${scryptSync('correct horse', salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex')}`;
  assert.ok(await checkPassword('correct horse', old)); assert.ok(!(await checkPassword('other', old)));
});
test('an address counts only after its link is opened, and changing it takes the password', async () => {
  const x = await withMail(setup()), { q, sent, until, link } = x, bo = await x.join('Bo', false), row = async () => (await q('SELECT * FROM herders WHERE id = ?', bo.id))[0];
  assert.equal((await bo.post('/herd/account/email', { email: 'bo@x.test', current: 'nope' })).status, 401); assert.equal((await bo.post('/herd/account/email', { email: 'not one', current: 'correct horse' })).status, 400); assert.equal(sent.length, 0);
  assert.match((await bo.post('/herd/account/email', { email: 'bo@x.test', current: 'correct horse' })).headers.get('location'), /email=sent/); assert.deepEqual(sent[0].to, ['bo@x.test']); assert.equal((await row()).email, '');
  await x.client().post('/forgot', { who: 'bo' }); await until(2); assert.equal(sent.length, 1);
  const url = link('recovery'), anyone = x.client(); assert.match(await anyone.text(url), /bo@x\.test/); assert.equal((await row()).email, ''); assert.equal((await anyone.post(url)).status, 200); assert.equal((await row()).email, 'bo@x.test'); assert.equal((await anyone.get(url)).status, 404); assert.ok(!JSON.stringify(await row()).includes(url.split('/').pop()));
  await bo.post('/herd/account/email', { email: 'new@x.test', current: 'correct horse' }); await anyone.post(link('recovery')); await until(3); assert.deepEqual([sent.at(-1).to[0], sent.at(-1).subject], ['bo@x.test', 'Your Pub Sings recovery address was changed']);
  const di = await x.join('Di', false); await di.post('/herd/account/email', { email: 'NEW@x.test', current: 'correct horse' }); assert.equal((await anyone.post(link('recovery'))).status, 400); assert.equal((await q('SELECT email FROM herders WHERE id = ?', di.id))[0].email, '');
  await bo.post('/herd/account/email', { email: '', current: 'correct horse' }); assert.equal((await row()).email, ''); x.close();
});
test('a reset link works once, for an hour, and signs out everyone else', async () => {
  const x = await withMail(setup()), { q, sent, until, link } = x, bo = await withEmail(x, 'Bo', false, 'bo@x.test'), me = x.client();
  assert.match(await me.text('/login'), /href="\/forgot"/); assert.match(await (await me.post('/forgot', { who: 'BO@X.test' })).text(), /Check your email/); assert.equal(await until(1), 1); assert.deepEqual(sent[0].to, ['bo@x.test']);
  await me.post('/forgot', { who: 'bo' }); await until(2); assert.equal(sent.length, 1, 'no second email right away');
  const url = link('reset'), stored = (await q('SELECT * FROM herders WHERE id = ?', bo.id))[0]; assert.ok(!JSON.stringify(stored).includes(url.split('/').pop())); assert.ok(url.split('/').pop().length >= 43);
  const res = await me.get(url); assert.equal(res.headers.get('cache-control'), 'no-store'); assert.equal(res.headers.get('x-frame-options'), 'DENY'); assert.match(await res.text(), /Choose a new password/); await me.get(url);
  assert.equal((await me.post(url, { password: 'short' })).status, 400); assert.equal((await me.post(url, { password: 'four random words here' }, { Origin: 'https://evil.test' })).status, 403);
  const both = await Promise.all([1, 2].map(() => x.client().post(url, { password: 'four random words here' }))); assert.deepEqual(both.map((r) => r.status).sort(), [303, 404]);
  assert.doesNotMatch(await bo.text('/setlists'), /Sign out/); assert.equal((await x.client().post('/login', { login: 'bo', password: 'correct horse' })).status, 401); assert.equal((await x.client().post('/login', { login: 'bo', password: 'four random words here' })).status, 303);
  await until(2); assert.equal(sent.at(-1).subject, 'Your Pub Sings password was changed'); x.close();
});
test('old links, people who are turned off, and unknown names get nowhere, and all look the same', async () => {
  const x = await withMail(setup()), { q, sent, until, link } = x, bo = await withEmail(x, 'Bo', false, 'bo@x.test'), said = [];
  for (const who of ['bo', 'nobody', 'x@y.test', "' OR 1=1 --"]) said.push(await (await x.client().post('/forgot', { who })).text()); assert.equal(new Set(said).size, 1); await until(2); assert.equal(sent.length, 1);
  await q("UPDATE herders SET reset_at = '2020-01-01' WHERE id = ?", bo.id); assert.equal((await x.client().get(link('reset'))).status, 404); assert.equal((await x.client().post(link('reset'), { password: 'four random words here' })).status, 404);
  await x.client().post('/forgot', { who: 'bo' }); await until(2); assert.equal(sent.length, 2); const roo = await x.join('Roo', true); await roo.post(`/herd/people/${bo.id}`, { what: 'off' }); assert.equal((await x.client().get(link('reset'))).status, 404);
  await x.client().post('/forgot', { who: 'bo' }); await until(3); assert.equal(sent.length, 2); assert.equal((await x.client().get('/reset/')).status, 404); assert.equal((await x.client().get('/reset/null')).status, 404); x.close();
});
test('one person can only be sent so many links a day, whoever asks', async () => {
  const x = await withMail(setup()); for (let i = 0; i < 5; i++) await x.join(`P${i}`, false); const bo = await withEmail(x, 'Bo', false, 'many@x.test');
  for (let i = 0; i < 11; i++) { await x.client().post('/forgot', { who: 'bo' }); await x.until(i + 1 > 8 ? 0 : i + 1); await x.q("UPDATE herders SET reset_at = '2020-01-01' WHERE id = ?", bo.id); }
  assert.equal(x.sent.length, 8); x.close();
});
test('asking over and over gets blocked, and with email off there is no form', async () => {
  const x = await withMail(setup()), c = x.client(), got = []; for (let i = 0; i < 7; i++) got.push((await c.post('/forgot', { who: `n${i}` })).status); assert.deepEqual(got, [200, 200, 200, 200, 200, 429, 429]);
  delete x.env.SMTP2GO_API_KEY; const d = x.client(); assert.equal((await d.get('/forgot')).headers.get('location'), '/login'); assert.match(await d.text('/login'), /Ask an admin/); x.close();
});
test('someone joining can add an address, and admins see who has none', async () => {
  const x = await withMail(setup()), roo = await x.join('Roo', true), { token } = await addPerson(x.db, 'Wally', false), c = x.client(); assert.match(await c.text(`/invite/${token}`), /name="email"/);
  assert.equal((await c.post(`/invite/${token}`, { login: 'wally', password: 'four random words', email: 'bad' })).status, 400); assert.match((await c.post(`/invite/${token}`, { login: 'wally', password: 'four random words', email: 'w@x.test' })).headers.get('location'), /herd\/account\?email=sent/);
  assert.match(await roo.text('/herd/people'), /No recovery email yet/); assert.doesNotMatch(await roo.text('/herd/people'), /w@x\.test/); x.close();
});
