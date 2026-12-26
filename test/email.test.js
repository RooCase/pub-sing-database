import { addLine } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { openDatabase } from '../src/sqlite-d1.js';
import app from '../src/index.js';
import { deliverQueue } from '../src/mail.js';
import { budget, forgetUsage } from '../src/mail-budget.js';

const O = 'https://x.test';
const migrations = readdirSync('migrations').sort().map((f) => readFileSync(`migrations/${f}`, 'utf8'));

// Stands in for SMTP2GO. It never notices a repeat, so sending twice shows up as two emails.
async function setup(t, { limit = '100' } = {}) {
  const outbox = [], fake = { respond: null, calls: [], keys: [], month: { cycle_start: '2026-11-10 00:00:00+00:00', cycle_end: '2026-12-10 00:00:00+00:00', cycle_max: 1000 }, morris: 0 };
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw), reply = (code, b) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ request_id: 'x', data: b })); };
    fake.keys.push(req.headers['x-smtp2go-api-key']);
    if (req.url === '/stats/email_cycle') return fake.month ? reply(200, { ...fake.month, cycle_used: fake.morris + outbox.length }) : reply(400, { error_code: 'E_ApiResponseCodes.ENDPOINT_PERMISSION_DENIED', error: 'You do not have permission' });
    const mails = (body.emails ?? [body]).map((m) => ({ to: m.to, from: m.sender, subject: m.subject, html: m.html_body, text: m.text_body, headers: Object.fromEntries(m.custom_headers.map((h) => [h.header, h.value])) }));
    fake.calls.push({ path: req.url, count: mails.length });
    const forced = fake.respond?.(mails);
    if (forced && !forced.afterSending) return forced.data ? reply(200, forced.data) : reply(forced.status, { error_code: `E_ApiResponseCodes.${forced.name}`, error: forced.error ?? '', ...(forced.field && { field_validation_errors: { fieldname: forced.field } }) });
    outbox.push(...mails);
    if (forced) return forced.cut ? req.socket.destroy() : reply(forced.status, { error_code: 'x' });
    reply(200, body.emails ? mails.map((_, k) => ({ email_id: `id${k}` })) : { succeeded: 1, failed: 0, failures: [], email_id: 'id' });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const env = { DB: openDatabase(':memory:'), HERDER_PASSCODE: 'p', SESSION_SECRET: 's', SMTP2GO_API_KEY: 'k', MAIL_SIGNUPS: 'on', MAIL_TODAY: '2026-11-20', MAIL_FROM: 'a@x.test', SMTP2GO_URL: `http://127.0.0.1:${server.address().port}`, MAIL_DAILY_LIMIT: limit };
  const sql = async (q, ...a) => (await env.DB.prepare(q).bind(...a).all()).results;
  for (const m of migrations) for (const s of m.replace(/^--.*$/gm, '').split(/;\s*\n/)) if (s.trim()) await sql(s);
  await sql(`INSERT INTO setlists (id, sing_id, date, title, intro, status, published_at, save_token) VALUES (1, 3, '2026-12-21', 'Carols & <ale>', 'Hello', 'published', '2026-12-22T00:00:00Z', 't')`);
  addLine(env.DB, 1, 0, 'Nat Cole', 'Malpas Wassail');
  let cookie = '', ip = 0;
  // Follows a redirect, because a night's songherder controls are on its own page.
  const get = async (p) => { const r = await app.request(O + p, { headers: { cookie } }, env), to = r.headers.get('location'); return to ? app.request(O + to, { headers: { cookie } }, env) : r; };
  const form = (p, d = {}, h = {}) => app.request(O + p, { method: 'POST', headers: { origin: O, cookie, 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': `10.0.${test.n = (test.n ?? 0) + 1}.${++ip}`, ...h }, body: new URLSearchParams(d).toString() }, env);
  cookie = (await form('/login', { passcode: 'p' })).headers.get('set-cookie').split(';')[0];
  const addPeople = async (n) => { for (let i = 0; i < n; i++) await sql(`INSERT INTO subscribers (email, status, confirm_token, unsubscribe_token, confirm_sent_at) VALUES (?, 'active', ?, ?, '2026')`, `p${i}@x.test`, `c${i}`, `u${i}`); };
  const seen = async () => (await (await get('/herd/preview/1')).text()).match(/name="seen" value="(\w+)"/)?.[1];
  const send = async () => { await form('/herd/email/1', { seen: await seen() }); await settle(); };
  const settle = async () => { for (let i = 0; i < 100; i++) await new Promise((r) => setTimeout(r, 3)); };
  const retry = async () => { forgetUsage(env); await sql(`UPDATE mail_state SET retry_at = ''`); await deliverQueue(env, O); };
  const counts = async () => Object.fromEntries((await sql('SELECT status, count(*) n FROM deliveries GROUP BY status')).map((r) => [r.status, r.n]));
  return { env, sql, get, form, outbox, fake, addPeople, seen, send, retry, counts };
}

test('signup needs a click on a button, then leaving deletes the address', async (t) => {
  const s = await setup(t);
  assert.equal((await s.form('/subscribe', { email: 'Me@x.test' })).status, 200);
  assert.equal(s.outbox.length, 1);
  const link = s.outbox[0].text.match(/https:\/\/x\.test(\/confirm\/\w+)/)[1];
  await s.get(link);
  assert.equal((await s.sql('SELECT status FROM subscribers'))[0].status, 'pending');
  await s.form(link);
  assert.match(await (await s.get(link)).text(), /signed up/);
  await s.form('/subscribe', { email: 'me@X.test' });
  assert.equal(s.outbox.length, 1);
  await s.send();
  const mail = s.outbox[1];
  assert.match(mail.html, /Carols &amp; &lt;ale&gt;/);
  assert.ok(mail.text.includes('Nat Cole') && !mail.html.includes('{{'));
  const out = mail.headers['List-Unsubscribe'].match(/x\.test(\/unsubscribe\/\w+)/)[1];
  await s.get(out);
  assert.equal((await s.sql('SELECT * FROM subscribers')).length, 1);
  assert.equal((await s.form(out, { 'List-Unsubscribe': 'One-Click' }, { origin: 'https://mail.test', cookie: '' })).status, 200);
  assert.equal((await s.sql('SELECT * FROM subscribers')).length, 0);
});
test('signup refuses junk, bots and floods', async (t) => {
  const s = await setup(t);
  for (const email of ['x', 'a@b', 'a@x.test, b@x.test', 'A <a@x.test>', 'a@x.test\nBcc: b@x.test']) assert.equal((await s.form('/subscribe', { email })).status, 400, email);
  await s.form('/subscribe', { email: 'bot@x.test', website: 'y' });
  await s.form('/subscribe', { email: 'a@x.test' }); await s.form('/subscribe', { email: 'a@x.test' });
  assert.equal(s.outbox.length, 1);
  assert.equal((await s.form('/subscribe', { email: 'c@x.test' }, { origin: 'https://evil.test' })).status, 403);
  for (let i = 0; i < 5; i++) await s.form('/subscribe', { email: `f${i}@x.test` }, { 'cf-connecting-ip': '7.7.7.7' });
  assert.equal((await s.form('/subscribe', { email: 'z@x.test' }, { 'cf-connecting-ip': '7.7.7.7' })).status, 429);
});
test('an expired link does nothing', async (t) => {
  const s = await setup(t);
  await s.sql(`INSERT INTO subscribers (email, confirm_token, unsubscribe_token, confirm_sent_at) VALUES ('o@x.test', 'old', 'u', '2026-01-01T00:00:00Z')`);
  await s.form('/confirm/old');
  assert.equal((await s.get('/confirm/old')).status, 404);
  assert.equal((await s.sql('SELECT status FROM subscribers'))[0].status, 'pending');
});
test('sends once each, however often it is pressed', async (t) => {
  const s = await setup(t); await s.addPeople(3);
  const seen = await s.seen();
  await Promise.all([s.form('/herd/email/1', { seen }), s.form('/herd/email/1', { seen })]);
  await s.send(); await s.retry();
  assert.deepEqual(s.outbox.map((m) => m.to[0]).sort(), ['p0@x.test', 'p1@x.test', 'p2@x.test']);
  assert.match(await (await s.get('/herd/preview/1')).text(), /Sent\.<\/strong> Delivered to the mail service for 3 people/);
});
test('will not send a version the herder has not seen', async (t) => {
  const s = await setup(t); await s.addPeople(1);
  const seen = await s.seen();
  await s.sql(`UPDATE setlists SET intro = 'Changed'`);
  assert.match((await s.form('/herd/email/1', { seen })).headers.get('location'), /changed=1/);
  assert.equal(s.outbox.length, 0);
});
test('stops at the daily limit and carries on the next day', async (t) => {
  const s = await setup(t, { limit: '30' }); await s.addPeople(45);
  await s.send();
  assert.equal(s.outbox.length, 20); // 30 less the 10 kept for signups
  await s.retry(); assert.equal(s.outbox.length, 20);
  await s.sql(`UPDATE mail_log SET at = '2026-01-01T00:00:00Z'`); await s.retry();
  await s.sql(`UPDATE mail_log SET at = '2026-01-01T00:00:00Z'`); await s.retry();
  assert.equal(new Set(s.outbox.map((m) => m.to[0])).size, 45);
  assert.equal(s.outbox.length, 45);
});
test('a lost reply is never retried on its own, only when a songherder says so', async (t) => {
  for (const how of [{ status: 500 }, { cut: true }]) {
    const s = await setup(t); await s.addPeople(60);
    s.fake.respond = () => ({ ...how, afterSending: true }); await s.send();
    assert.deepEqual(await s.counts(), { queued: 10, unknown: 50 }); s.fake.respond = null; await s.retry();
    assert.deepEqual(await s.counts(), { sent: 10, unknown: 50 }); assert.equal(s.outbox.length, 60); assert.equal(new Set(s.outbox.map((m) => m.to[0])).size, 60);
    const page = await (await s.get('/herd/preview/1')).text(); assert.match(page, /50 people may not have got it/); assert.match(page, /Send again to 50 people/);
    await s.sql(`UPDATE mail_log SET at = '2026-01-01T00:00:00Z'`); await s.form('/herd/email/1/again'); await new Promise((r) => setTimeout(r, 300)); assert.deepEqual(await s.counts(), { sent: 60 }); assert.equal(s.outbox.length, 110);
  }
});
test('a restart in the middle of sending does not send again', async (t) => {
  const s = await setup(t); await s.addPeople(2); s.fake.respond = () => ({ status: 429, name: 'x' }); await s.send(); assert.deepEqual(await s.counts(), { queued: 2 });
  await s.sql(`UPDATE deliveries SET batched_at = '2026-11-20T00:00:00Z' WHERE id = 1`); s.fake.respond = null; await s.retry(); assert.deepEqual(await s.counts(), { sent: 1, unknown: 1 });
});
test('someone leaving while queued gets nothing', async (t) => {
  const s = await setup(t); await s.addPeople(3); s.fake.respond = () => ({ status: 429, name: 'RATE_LIMIT' }); await s.send(); await s.form('/unsubscribe/u1');
  s.fake.respond = null; await s.retry(); assert.deepEqual(s.outbox.map((m) => m.to[0]), ['p0@x.test', 'p2@x.test']);
});
test('one bad address does not hold up the rest', async (t) => {
  const s = await setup(t); await s.addPeople(4);
  s.fake.respond = (m) => (m.some((x) => x.to[0] === 'p2@x.test') ? { status: 400, name: 'NON_VALIDATING_IN_PAYLOAD', field: 'to' } : null);
  await s.send();
  assert.deepEqual(await s.counts(), { failed: 1, sent: 3 });
});
test('unpublishing holds the queue; a refused key is explained', async (t) => {
  const s = await setup(t); await s.addPeople(2);
  s.fake.respond = () => ({ status: 400, name: 'ENDPOINT_PERMISSION_DENIED', error: 'You do not have permission' });
  await s.send();
  assert.match(await (await s.get('/herd/preview/1')).text(), /refused our key/);
  s.fake.respond = null;
  await s.form('/herd/unpublish/1'); await s.retry(); assert.equal(s.outbox.length, 0);
  await s.form('/herd/publish/1'); await s.retry(); assert.equal(s.outbox.length, 2);
});
test('everything is hidden while email is off', async (t) => {
  const s = await setup(t); await s.addPeople(1); delete s.env.SMTP2GO_API_KEY;
  assert.equal((await s.get('/subscribe')).status, 404);
  assert.equal((await s.form('/subscribe', { email: 'a@x.test' })).status, 404);
  assert.ok(!(await (await s.get('/setlists')).text()).includes('by email'));
  assert.match(await (await s.get('/herd/preview/1')).text(), /isn’t switched on yet/);
  await s.form('/herd/email/1', { seen: 'x' }); await deliverQueue(s.env, O);
  assert.equal(s.fake.calls.length + s.fake.keys.length, 0);
});

test('a test goes to one address only, and the night can still be emailed', async (t) => {
  const s = await setup(t); await s.addPeople(2);
  const r = await s.form('/herd/email/1/test', { to: 'me@x.test' }); assert.match(r.headers.get('location'), /test=sent/); assert.match(await (await s.get(r.headers.get('location'))).text(), /Test sent/);
  assert.deepEqual(s.outbox.map((m) => [m.to, m.subject]), [[['me@x.test'], 'Test: Carols & <ale>']]); assert.match(s.outbox[0].text, /unsubscribe\/test/); assert.doesNotMatch(s.outbox[0].html, /\{\{/); assert.match(await (await s.get('/unsubscribe/test')).text(), /This was a test/);
  assert.equal((await s.sql('SELECT count(*) n FROM mailings'))[0].n, 0); assert.equal((await s.sql('SELECT sum(count) n FROM mail_log'))[0].n, 1);
  assert.match((await s.form('/herd/email/1/test', { to: 'nope' })).headers.get('location'), /test=address/); s.fake.respond = () => ({ status: 403, name: 'x' }); assert.match((await s.form('/herd/email/1/test', { to: 'me@x.test' })).headers.get('location'), /test=refused/); s.fake.respond = null;
  assert.match((await s.form('/herd/email/1/test', { to: 'me@x.test' }, { cookie: '' })).headers.get('location'), /login/); await s.send(); assert.equal(s.outbox.length, 3);
});
test('signups stay closed until opened, while songherders can test', async (t) => {
  const s = await setup(t); delete s.env.MAIL_SIGNUPS;
  assert.equal((await s.get('/subscribe')).status, 404); assert.equal((await s.form('/subscribe', { email: 'me@x.test' })).status, 404); assert.doesNotMatch(await (await s.get('/')).text(), /action="\/subscribe"/);
  assert.match((await s.form('/herd/email/1/test', { to: 'me@x.test' })).headers.get('location'), /test=sent/); assert.equal(s.outbox.length, 1);
});
test('emails carry the reply address, and an email refused in the batch counts as failed', async (t) => {
  const s = await setup(t); await s.addPeople(2); s.env.MAIL_REPLY_TO = 'reply@x.test'; s.fake.respond = (m) => (m.length === 2 ? { data: [{ email_id: 'a' }, { error: 'no' }] } : null); await s.form('/herd/email/1/test', { to: 'me@x.test' });
  assert.equal(s.outbox[0].headers['Reply-To'], 'reply@x.test'); assert.equal(s.outbox[0].from, 'a@x.test'); assert.ok(s.fake.keys.every((k) => k === 'k')); await s.send(); assert.deepEqual(await s.counts(), { failed: 1, sent: 1 });
  s.fake.respond = () => ({ data: { succeeded: 0, failed: 1, failures: ['no'] } }); assert.match((await s.form('/herd/email/1/test', { to: 'me@x.test' })).headers.get('location'), /test=failed/);
});
test('the Morris roster keeps its share of the month', async (t) => {
  const s = await setup(t), room = async (today, month, morris = 0) => { s.env.MAIL_TODAY = today; s.fake.month = month && { cycle_start: `${month[0]} 00:00:00`, cycle_end: `${month[1]} 00:00:00`, cycle_max: month[2] ?? 1000 }; s.fake.morris = morris; forgetUsage(s.env); return budget(s.env, async (env, path) => { const r = await fetch(env.SMTP2GO_URL + path, { method: 'POST', body: '{}' }); return { status: r.status, data: (await r.json()).data }; }); };
  assert.equal((await room('2026-11-20', ['2026-11-10', '2026-12-10'])).lists, 880); // 1,000, less 100 for Morris and 20 for signups
  assert.equal((await room('2026-11-20', ['2026-11-10', '2026-12-10'], 60)).lists, 880); assert.equal((await room('2026-11-20', ['2026-11-10', '2026-12-10'], 300)).lists, 680); // Morris used more than its share
  assert.equal((await room('2026-12-28', ['2026-12-10', '2027-01-09'])).lists, 730); assert.equal((await room('2027-01-12', ['2027-01-10', '2027-02-09'])).lists, 880); // only the month the mailing falls in
  assert.equal((await room('2026-11-20', ['2026-11-10', '2026-12-10', 10000])).lists, 9880); assert.equal((await room('2026-12-24', null)).reserve, 250); assert.equal((await room('2026-11-20', null)).reserve, 100);
  for (const [day, until] of [['2026-12-31', ''], ['2027-01-01', '2027-01-04'], ['2027-01-03', '2027-01-04'], ['2027-01-04', ''], ['2027-04-02', '2027-04-04']]) assert.equal((await room(day, ['2026-12-10', '2027-01-09'])).resumes, until, day);
});
test('a list waits for the Morris mailing, and never starts if it cannot finish this month', async (t) => {
  const s = await setup(t); await s.addPeople(3); s.env.MAIL_TODAY = '2027-01-03'; assert.match(await (await s.get('/herd/preview/1')).text(), /waits until Monday, January 4, 2027/);
  await s.send(); assert.equal(s.outbox.length, 0); assert.match(await (await s.get('/herd/preview/1')).text(), /on hold for the Morris mailing/); assert.equal((await s.form('/subscribe', { email: 'new@x.test' })).status, 200); assert.equal(s.outbox.length, 1);
  s.env.MAIL_TODAY = '2027-01-04'; await s.retry(); assert.deepEqual(await s.counts(), { sent: 3 });
  const f = await setup(t); await f.addPeople(3); const seen = await f.seen(); f.fake.morris = 978; forgetUsage(f.env); assert.match(await (await f.get('/herd/preview/1')).text(), /only 2 emails are left for setlists this month/); await f.form('/herd/email/1', { seen }); assert.equal((await f.sql('SELECT count(*) n FROM mailings'))[0].n, 0); assert.equal(f.outbox.length, 0);
});
test('the contact form writes to everyone on the list, and a reply goes to whoever asked', async (t) => {
  const s = await setup(t), add = (name, email) => s.env.DB.prepare("INSERT INTO contact_people (name, email, added_at) VALUES (?, ?, '')").bind(name, email).run(), ask = (d) => s.form('/contact', { name: 'Ann\r\nBcc: z@x.test', email: 'ann@x.test', message: 'When <do> you sing?', ...d });
  assert.match(await (await s.get('/contact')).text(), /ask in a Facebook group/); assert.doesNotMatch(await (await s.get('/contact')).text(), /action="\/contact"/); await ask(); assert.equal(s.outbox.length, 0);
  await add('Wally', 'wally@x.test'); await add('Roo', 'roo@x.test'); const page = await (await s.get('/contact')).text(); assert.match(page, /action="\/contact"/); assert.doesNotMatch(page, /roo@x\.test/);
  assert.match(await (await ask()).text(), /Thanks for your message/); assert.deepEqual(s.outbox.map((m) => m.to), [['roo@x.test'], ['wally@x.test']]);
  const m = s.outbox[0]; assert.equal(m.headers['Reply-To'], 'ann@x.test'); assert.doesNotMatch(m.subject, /[\r\n]/); assert.match(m.html, /When &lt;do&gt; you sing/); assert.match(m.text, /This went to Roo and Wally\./);
  for (const d of [{ email: 'nope' }, { message: ' ' }, { name: '' }, { email: 'a@x.test\nBcc: b@x.test' }]) assert.equal((await ask(d)).status, 400); await ask({ website: 'bot' }); assert.equal(s.outbox.length, 2);
  s.fake.respond = () => ({ status: 403, name: 'x' }); const r = await ask(); assert.equal(r.status, 503); assert.match(await r.text(), /When &lt;do&gt; you sing/);
});
test('the front page has the pub sing details, and old addresses still work', async (t) => {
  const s = await setup(t), home = await (await s.get('/')).text(); for (const x of [/7:00 pm to 9:00 pm/, /1607 Park Pl/, /Frequently asked questions/, /action="\/subscribe"/, /href="\/setlists\/merlins[^"]*\/2026-12-21"/]) assert.match(home, x); assert.match(await (await s.get('/about')).text(), /Eddies on the River/);
  const to = async (p) => { const r = await app.request(O + p, {}, s.env); return [r.status, r.headers.get('location')]; };
  assert.deepEqual(await to('/?sing=merlins&year=2026'), [301, '/setlists?sing=merlins&year=2026']); assert.deepEqual(await to('/home'), [301, '/']); assert.match(await (await s.get('/setlists')).text(), /Every setlist/);
});
