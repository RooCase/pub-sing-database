import { addLine } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import { fits, isShort } from '../src/guess.js';
import { identify, leave, takeBack, unclear } from '../src/who.js';
import { missingNights, readList } from '../src/submissions.js';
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
const dates = Array.from({ length: 12 }, (_, i) => `2022-${String(i + 1).padStart(2, '0')}-15`);
const JOHNS = [...dates.map((d) => [d, [['John Wick', 'Rolling Home'], ['John Wendell', 'King of the Road'], ['Ann Smith', `Song ${d}`], ...Array.from({ length: 80 }, (_, i) => ['Ann Smith', `Filler ${d} ${i}`])]]), ['2022-07-20', [['John W', 'Rolling Home'], ['John and Ann Smith', 'King of the Road'], ['Storm', 'Husky']]]];

test('short names, and who they could be', () => {
  assert.ok(isShort('John') && isShort('John W') && isShort('John W.')); assert.ok(!isShort('John Wick') && !isShort('Everyone') && !isShort('Unknown'));
  assert.equal(fits('John W', 'John Wick'), 1); assert.equal(fits('John W', 'John Heller'), 0); assert.ok(fits('Steve', 'Steven J Levitt') > 0); assert.equal(fits('Ann', 'Anna Pfell'), 0);
});
test('the song someone always sings decides between two Johns, and says why', async () => {
  const { db } = setup(JOHNS), list = await unclear(db), w = list.find((x) => x.short === 'John W'), j = list.find((x) => x.short === 'John');
  assert.equal(w.offers[0].name, 'John Wick'); assert.equal(w.level, 'very'); assert.match(w.why[0], /John Wick has sung “Rolling Home” 12 times on other nights\. John Wendell never has\./);
  assert.equal(j.offers[0].name, 'John Wendell'); assert.equal(list.find((x) => x.short === 'Storm').level, 'none');
});
test('an answer changes one night, keeps duets, and can be undone', async () => {
  const { db, singers } = setup(JOHNS);
  assert.equal(await identify(db, 13, 'John', 'John Wendell'), 1); assert.deepEqual(await singers(13), ['John W', 'John Wendell and Ann Smith', 'Storm']); assert.equal((await singers(1))[1], 'John Wendell');
  assert.ok(!(await unclear(db)).some((x) => x.short === 'John')); await takeBack(db, 1); assert.deepEqual(await singers(13), ['John W', 'John and Ann Smith', 'Storm']);
  await leave(db, null, 'Storm'); assert.ok(!(await unclear(db)).some((x) => x.short === 'Storm'));
});
test('someone also listed by full name is never a sure thing', async () => {
  const { db } = setup([...JOHNS.slice(0, 12), ['2022-07-20', [['John', 'Rolling Home'], ['John Wick', 'Another']]]]), x = (await unclear(db))[0];
  assert.notEqual(x.level, 'very'); assert.match(x.why.join(' '), /also on this list by full name/);
});
test('the page needs a songherder, and applies ticked guesses', async () => {
  const { get, post, signIn, singers } = setup(JOHNS); assert.equal((await get('/herd/who')).status, 303); assert.equal((await post('/herd/who', { u: '13|John W', name: 'John Wick' })).status, 303); assert.equal((await singers(13))[0], 'John W');
  await signIn(); assert.match((await get('/herd/who')).text, /John W is John Wick/); assert.match((await post('/herd/who', { u: '13|John W', name: 'John Wick' })).to, /done=1/);
  assert.equal((await singers(13))[0], 'John Wick'); assert.match((await get('/herd/history')).text, /Said “John W” is John Wick/); assert.match((await get('/setlists/merlins/2022-07-20')).text, /2 singers are listed by first name/);
});

test('checked rows are confirmed together, each with its own answer', async () => {
  const { get, post, signIn, singers, db } = setup([...JOHNS.slice(0, 12), ['2022-07-20', [['John', 'A New One'], ['Ann', 'Another New One'], ['Storm', 'Third'], ['Jo', 'Fourth']]]]), calls = (u, more = {}) => post('/herd/who', [['calls', '1'], ...u.map((x) => ['u', x]), ...Object.entries(more)]);
  await calls(['0|13|John'], { as0: 'is John Wick' }); assert.equal((await singers(13))[0], 'John');
  await signIn(); const page = (await get('/herd/who')).text; assert.match(page, /Confirm checked/); assert.match(page, /value="\d+\|13\|John"/); assert.doesNotMatch(page, /id="c0"[^>]* checked/);
  assert.match((await calls([], { as0: 'is John Wick' })).to, /done=none/); assert.equal((await singers(13))[0], 'John');
  const r = await calls(['0|13|John', '1|13|Ann', '2|13|Storm', '3|13|Jo'], { as0: 'is John Wendell', as1: 'other', other1: 'ann smith', as2: 'leave', as3: 'other', other3: '', as4: 'is John Wick' });
  assert.match(r.to, /done=2-1-1/); assert.deepEqual(await singers(13), ['John Wendell', 'Ann Smith', 'Storm', 'Jo']); assert.match((await get('/herd/who?done=2-1-1')).text, /Changed 2 lines\. Left 1 name as it is\. One was skipped/);
  assert.equal((await db.prepare('SELECT count(*) n FROM who_answers').first()).n, 3); await takeBack(db, 1); assert.equal((await singers(13))[0], 'John');
});

test('Very likely groups can be confirmed all at once, or one at a time', async () => {
  const lists = [...JOHNS.slice(0, 12), ['2022-07-20', [['John W', 'Rolling Home']]], ['2022-08-20', [['John W', 'Rolling Home'], ['Ann', 'Something']]]], u = [['u', '0|13|John W'], ['u', '1|14|John W'], ['u', '2|14|Ann']], as = [['as0', 'is John Wick'], ['as1', 'is John Wick'], ['as2', 'is Ann Smith']];
  const a = setup(lists); await a.signIn(); assert.match((await a.get('/herd/who')).text, /id="very".*Confirm checked/);
  assert.match((await a.post('/herd/who', [['calls', '1'], ...u, ...as])).to, /done=3-0-0/); assert.deepEqual([await a.singers(13), await a.singers(14)], [['John Wick'], ['John Wick', 'Ann Smith']]);
  const b = setup(lists); await b.signIn(); await b.post('/herd/who', [['calls', '1'], ['only', 'john w|John Wick'], ...u, ...as]); assert.deepEqual([await b.singers(13), await b.singers(14)], [['John Wick'], ['John Wick', 'Ann']]);
});

const LIST = 'John Wick – Rolling Home\nBREAK\nAnn Smith – <b>Bold</b> Song';
test('a list sent in stays private until a songherder uses it', async () => {
  const { db, get, post, signIn } = setup(JOHNS), form = { sing: 'merlins', date: '2025-06-16', text: LIST, who: 'Pat Private', note: 'secret note' };
  assert.match((await get('/submit?sing=merlins&date=2025-06-16')).text, /value="2025-06-16"/);
  assert.match((await post('/submit', form)).text, /Thanks for the setlist/); assert.equal((await get('/setlists/merlins/2025-06-16')).status, 404); assert.doesNotMatch((await get('/submit')).text, /Pat Private|secret note/);
  assert.equal((await get('/herd/submissions')).status, 303); await signIn(); const page = (await get('/herd/submissions')).text; assert.match(page, /We can read 2 songs/); assert.match(page, /&lt;b&gt;Bold/); assert.match(page, /Pat Private/);
  assert.match((await post('/herd/submissions/1', { what: 'draft' })).to, /\/herd\/edit\//);
  const l = await db.prepare("SELECT * FROM setlists WHERE date = '2025-06-16'").first(), rows = (await db.prepare('SELECT * FROM sung WHERE setlist_id = ? ORDER BY position').bind(l.id).all()).results;
  assert.equal(l.status, 'draft'); assert.deepEqual(rows.map((r) => [r.singer, r.after_break]), [['John Wick', 0], ['Ann Smith', 1]]); assert.match((await post('/herd/submissions/1', { what: 'draft' })).to, /done=gone/);
});
test('bad lists are turned away', async () => {
  const { post, get } = setup(JOHNS), form = { sing: 'merlins', date: '2025-06-16', text: LIST };
  for (const [change, says] of [[{ sing: 'nope' }, /Choose which sing/], [{ date: '2999-01-01' }, /in the future/], [{ date: 'x' }, /Choose the date/], [{ text: 'one line' }, /one per line/], [{ text: 'a – b\n'.repeat(5000) }, /too long/], [{ date: '2022-07-15' }, /already on the site/]]) { const r = await post('/submit', { ...form, ...change }, '2.2.2.2'); assert.equal(r.status, 400); assert.match(r.text, says); }
  await post('/submit', { ...form, website: 'spam' }, '4.4.4.4'); 
  for (let i = 0; i < 6; i++) assert.equal((await post('/submit', { ...form, text: `${LIST}\nAnn Smith – ${i}` }, '3.3.3.3')).status, 200);
  assert.equal((await post('/submit', form, '3.3.3.3')).status, 429); assert.equal((await get('/submit')).status, 200);
});
test('missing nights follow the schedule', async () => {
  const { db } = setup([['2025-06-16', [['Ann Smith', 'A']]]]), out = (await missingNights(db, '2025-11-04')).map((n) => `${n.slug} ${n.date}`);
  assert.ok(out.includes('merlins 2025-07-21') && out.includes('dubliner 2025-07-14') && out.includes('west-end 2025-11-03') && !out.includes('west-end 2025-08-04') && out.includes('merlins-special 2025-03-16'));
  for (const no of ['merlins 2025-06-16', 'merlins 2025-03-17', 'west-end 2025-07-07', 'wabun 2024-12-23', 'wabun 2025-05-26']) assert.ok(!out.includes(no), no);
  assert.equal(readList('Rolling Home - John Wick\nLarimer Street - Ann Smith\nThe Fox - John Wick\nMiner\'s Life - Ann Smith', ['John Wick', 'Ann Smith']).rows[0].singer, 'John Wick');
});
test('Your call can show more at once, and remembers how many', async () => {
  const nights = Array.from({ length: 60 }, (_, i) => [`20${String(10 + Math.floor(i / 12))}-${String(1 + (i % 12)).padStart(2, '0')}-05`, [['John', `Song ${i}`], ['John Wick', `Tune ${i}`], ['John Wendell', `Air ${i}`]]]);
  const { get, signIn } = setup(nights); await signIn(); const shown = (t) => (t.match(/data-likely=/g) ?? []).length;
  const first = (await get('/herd/who')).text, total = Number(first.match(/Your call \((\d+)\)/)[1]); assert.ok(total > 50, `only ${total} to call`); assert.equal(shown(first), 50); assert.match(first, /Page 1 of 2/);
  assert.match(first, new RegExp(`show=50#look" aria-current="page">50</a><a href="/herd/who\\?show=all#look" >All ${total}</a></nav>`));
  const all = (await get('/herd/who?show=all')).text; assert.equal(shown(all), total); assert.doesNotMatch(all, /Page 1 of/); assert.equal(shown((await get('/herd/who?show=999')).text), 50);
});
