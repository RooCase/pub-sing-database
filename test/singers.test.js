import { addLine, choose } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitSingers, joinSingers, readSingers, parseSetlist } from '../public/setlist-text.js';
import { isPerson, showSingers } from '../src/names.js';
import { facebookText, rssFeed } from '../src/text.js';

const groups = new Map([['auld paint', ['Nat Cole', 'Doug McNabb', 'Keith Alan Wilson']]]);
const known = new Map(['Tim Denham', 'Lynn Denham', 'Jess Wendell', 'John Wendell'].map((n) => [n.toLowerCase(), n]));
const read = (t) => joinSingers(readSingers(t, groups, known));

test('a shared surname reaches each singer who really has it', () => {
  assert.equal(read('Tim & Lynn Denham'), 'Tim Denham and Lynn Denham');
  assert.equal(read('Jess, Robin, John Wendell'), 'Jess Wendell, Robin and John Wendell');
  assert.equal(read('Tim and Everyone'), 'Tim and Everyone');
});
test('a group credits its members once each', () => {
  assert.equal(read('auld paint'), 'Nat Cole, Doug McNabb and Keith Alan Wilson');
  assert.equal(read('Doug McNabb and Auld Paint'), 'Doug McNabb, Nat Cole and Keith Alan Wilson');
});
test('joined names read back the same', () => {
  for (const names of [['A B'], ['A B', 'C D'], ['A B', 'C D', 'E F']]) assert.deepEqual(splitSingers(joinSingers(names)), names);
});
test('crowds are not people', () => {
  assert.deepEqual(['Everyone', 'all', 'Unknown', 'friends', 'Allan Smith', 'Co Lee'].map(isPerson), [false, false, false, false, true, true]);
});
test('each singer keeps their own privacy choice in a shared song', () => {
  assert.equal(showSingers('Tim Denham and Lynn Denham', new Map([['tim denham', 'initial']]), 'site'), 'Tim D. and Lynn Denham');
});
test('comments reach Facebook and RSS, escaped', () => {
  const rows = [{ singer: 'Ann', song: 'X', credit: 'trad', comment: 'Closer <b>' }];
  assert.match(facebookText({ intro: '', rows }), /Ann – X \(trad\)\nCloser <b>/);
  const feed = rssFeed('https://x', [{ slug: 'a', date: '2026-01-01', title: 'T', name: 'N', intro: '', published_at: '2026-01-01T00:00:00Z', rows }]);
  assert.ok(feed.includes('Closer &amp;lt;b') && !feed.includes('Closer <b'));
  assert.equal(parseSetlist('Ann – X (trad)').rows.length, 1);
});
test('an address never carries more than a singer chose, and hidden singers get none', async () => {
  const { singerParts, singerPath } = await import('../src/names.js');
  const parts = singerParts('Steven J Levitt, Ann Smith and Everyone', new Map([['ann smith', 'hidden'], ['steven j levitt', 'initial']]), 'site');
  assert.deepEqual(parts.map((p) => [p.text, p.page]), [['Steven L.', true], ['A singer', false], ['Everyone', false]]);
  const path = await singerPath('Steven J Levitt', 'Steven L.', 'secret');
  assert.match(path, /^\/singers\/steven-l-[0-9a-f]{10}$/); assert.equal(path, await singerPath('steven j levitt', 'Steven L.', 'secret'));
});
test('songherders see full names on screen, but no address, email or feed carries one a singer shortened', async () => {
  const { readdirSync, readFileSync, mkdtempSync } = await import('node:fs'), { DatabaseSync } = await import('node:sqlite'), { tmpdir } = await import('node:os');
  const { openDatabase } = await import('../src/sqlite-d1.js'), { default: app } = await import('../src/index.js');
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path), H = 'https://x.test', year = '2020';
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status, published_at) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published', '2020-01-07T00:00:00Z');");
  for (const [n, how] of [['Hal Hidden', 'hidden'], ['Fay First', 'first'], ['Ann Smith', 'initial']]) choose(raw, n, how);
  ['Ann Smith', 'Hal Hidden', 'Fay First and Ann Smith', 'Everyone', 'Ann Smith'].forEach((n, i) => addLine(raw, 1, i, n, 'Moon Song'));
  const night = `/setlists/${raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug}/2020-01-06`; raw.close();
  const env = { DB: openDatabase(path), HERDER_PASSCODE: 'p', SESSION_SECRET: 'secret-secret-secret' }, full = /Ann Smith|Hal Hidden|Fay First/;
  const post = (p, body, cookie = '') => app.request(H + p, { method: 'POST', headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1' }, body: new URLSearchParams(body) }, env);
  const get = async (p, cookie = '') => { const r = await app.request(H + p, { headers: { cookie } }, env); return { status: r.status, text: await r.text() }; };
  const me = (await post('/login', { password: 'p' })).headers.get('set-cookie').split(';')[0], both = `${me}; view=public`;
  const views = [night, '/songs/moon-song', '/songs/moon-song?by=singer', '/singers', '/singers?q=smith', `/years/${year}`];
  for (const p of views) {
    const herder = (await get(p, me)).text; assert.match(herder, /Ann Smith/, p);
    for (const href of herder.matchAll(/href="(\/singers\/[^"?]+)"/g)) assert.doesNotMatch(href[1], /smith|hidden|first/i, p);
    for (const cookie of ['', both]) assert.doesNotMatch((await get(p, cookie)).text.replace(/value="smith"/, ''), full, `${p} ${cookie}`);
  }
  assert.match((await get(night, me)).text, /except for singers who chose a shorter one/); assert.match((await get('/singers', me)).text, /Hal Hidden/); assert.doesNotMatch((await get('/singers')).text, /A singer/);
  // A hidden singer's page opens for songherders only.
  const hal = (await get('/singers', me)).text.match(/href="(\/singers\/[^"]+)">Hal Hidden/)[1], page = await get(hal, me);
  assert.equal(page.status, 200); assert.match(page.text, /<h1>Hal Hidden<\/h1>[\s\S]*Everyone else sees this singer as <strong>A singer</); assert.equal((await get(hal)).status, 404); assert.equal((await get(hal, both)).status, 404);
  assert.doesNotMatch((await get('/feed.xml', me)).text, full);
});
