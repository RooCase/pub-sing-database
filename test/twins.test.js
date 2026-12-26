// Different songs that share one title.
import { addLine } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import app from '../src/index.js';
import { openDatabase } from '../src/sqlite-d1.js';
import { fixer, rename } from '../src/tidy.js';
import { facebookText, shownCredit, songKey } from '../src/text.js';
import { splitTitle, twinBook, twinNights } from '../src/twins.js';
import { songMatcher } from '../src/match.js';
import { archivist } from './as-archivist.js';

const H = 'https://x.test', ROD = 'sailors-prayer-rod-macdonald', TOM = 'sailors-prayer-tom-lewis';
const LINES = [['Keith Wood', "Sailor's Prayer", 'Rod MacDonald'], ['Keith Wood', 'The Sailors Prayer', 'Rod McDonald'], ['Keith Wood', "Sailor's Prayer", ''], ['Doug Park', "Sailor's Prayer", 'Tom Lewis'], ['Doug Park', 'Sailor’s Prayer', 'Tom Lewis, of course'], ['Doug Park', "Sailor's Prayer", ''], ['Doug Park and Keith Wood', "Sailor's Prayer", ''], ['New Person', "Sailor's Prayer", 'loud'], ['Ann Smith', 'Old Paint', '']];
async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  LINES.forEach(([who, song, credit], i) => {
    raw.prepare("INSERT INTO setlists (id, title, date, save_token, sing_id, status, published_at) VALUES (?, 'A', ?, ?, 1, 'published', '2024-01-01T00:00:00Z')").run(i + 1, `2024-01-${String(i + 10)}`, `t${i}`);
    addLine(raw, i + 1, 0, who, song, credit);
  });
  const slug = raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug; raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' };
  let cookie = ''; const go = (p, init = {}) => app.request(H + p, { ...init, headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1', ...init.headers } }, env);
  const post = (p, b) => go(p, { method: 'POST', body: new URLSearchParams(b) });
  return { db, slug, post, text: async (p) => (await (await go(p)).text()).replace(/\s+/g, ' '), signIn: async (form) => { cookie = (await post('/login', form ?? await archivist(db))).headers.get('set-cookie').split(';')[0]; }, signOut: () => { cookie = ''; },
    save: async (body) => { const r = await go('/herd/save', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { status: r.status, ...await r.json() }; },
    keys: async () => (await db.prepare('SELECT song_key FROM sung ORDER BY id').all()).results.map((r) => r.song_key), line: async (id) => ({ ...await db.prepare('SELECT song, credit FROM sung WHERE id = ?').bind(id).first() }) };
}
const split = async (x) => { await x.signIn(); return x.post('/herd/twins', [['song', "Sailor's Prayer"], ['what', 'split'], ['writer', 'Rod MacDonald'], ['writer', 'Tom Lewis'], ['writer', '']]); };

test('splitting a title sorts the nights whose credit says, and leaves the rest', async () => {
  const x = await setup(); assert.match((await split(x)).headers.get('location'), /done=moved4/);
  assert.deepEqual(await x.keys(), [ROD, ROD, 'sailors-prayer', TOM, TOM, 'sailors-prayer', 'sailors-prayer', 'sailors-prayer', 'old-paint']);
  assert.deepEqual(await x.line(2), { song: "Sailor's Prayer (Rod MacDonald)", credit: 'Rod MacDonald' }); assert.deepEqual(await x.line(5), { song: "Sailor's Prayer (Tom Lewis)", credit: 'Tom Lewis, of course' });
  x.signOut(); const page = await x.text('/songs/sailors-prayer');
  assert.match(page, /Two different songs have this title/); assert.match(page, new RegExp(`href="/songs/${TOM}">Sailor&#39;s Prayer \\(Tom Lewis\\)</a><span>Sung 2 times`)); assert.match(page, /Nights that don’t say which.*New Person/); assert.doesNotMatch(page, /\/herd\//);
  const tom = await x.text(`/songs/${TOM}`); assert.match(tom, /Not to be confused with <a href="\/songs\/sailors-prayer-rod-macdonald">/); assert.match(tom, /2024-01-13/); assert.match(tom, /2024-01-14/); assert.doesNotMatch(tom, /Keith Wood/);
  assert.match(await x.text('/songs'), /By Rod MacDonald or Tom Lewis\. These nights don’t say which/); assert.match(await x.text('/writers/tom-lewis'), /Sailor&#39;s Prayer \(Tom Lewis\)/);
  const book = await songMatcher(x.db); for (const k of [ROD, TOM, 'sailors-prayer']) assert.deepEqual(book.matches(k, 0), []);
});
test('guesses come from what a singer always sings, and only saving applies them', async () => {
  const x = await setup(); await split(x); const { rows } = await twinNights(x.db, 'sailors-prayer'), g = new Map(rows.map((r) => [r.id, r]));
  assert.equal(g.get(3).guess, ROD); assert.match(g.get(3).why, /Keith Wood has sung it on 2 other nights, always Rod MacDonald’s/); assert.equal(g.get(6).guess, TOM); assert.equal(g.get(7).guess, undefined); assert.equal(g.get(8).guess, undefined);
  const page = await x.text("/herd/twins?song=Sailor's%20Prayer"); assert.match(page, /don’t say which \(4\)/); assert.match(page, /name="n-3".{0,120}<option value="sailors-prayer-rod-macdonald" selected>/); assert.equal((await x.keys())[2], 'sailors-prayer');
  assert.match((await x.post('/herd/twins', { song: "Sailor's Prayer", what: 'sort', 'n-3': ROD, 'n-6': TOM, 'n-7': '', 'n-9': TOM, 'n-8': 'old-paint' })).headers.get('location'), /done=moved2/);
  assert.deepEqual((await x.keys()).slice(2), [ROD, TOM, TOM, TOM, 'sailors-prayer', 'sailors-prayer', 'old-paint']); assert.deepEqual(await x.line(3), { song: "Sailor's Prayer (Rod MacDonald)", credit: 'Rod MacDonald' });
  // And back again.
  await x.post('/herd/twins', { song: "Sailor's Prayer", what: 'sort', 'n-3': '' }); assert.deepEqual(await x.line(3), { song: "Sailor's Prayer", credit: '' });
  assert.match(await x.text('/herd/history'), /is the one by Tom Lewis/);
});
test('new setlists and imports land on the right song', async () => {
  const x = await setup(); await split(x);
  const rows = [['A', "Sailor's Prayer", 'Rod Macdonald'], ['B', "sailor's prayer (tom lewis)", ''], ['C', "Sailor's Prayer (Tom Lewis)", 'Rod MacDonald'], ['D', "Sailor's Prayer", '']].map(([singer, song, credit]) => ({ singer, song, credit, comment: '' }));
  const { id } = await x.save({ singId: 1, title: 'N', date: '2025-01-06', intro: '', rows });
  assert.deepEqual((await x.db.prepare('SELECT song, credit FROM sung WHERE setlist_id = ? ORDER BY position').bind(id).all()).results.map((r) => [r.song, r.credit]),
    [["Sailor's Prayer (Rod MacDonald)", 'Rod MacDonald'], ["Sailor's Prayer (Tom Lewis)", 'Tom Lewis'], ["Sailor's Prayer (Tom Lewis)", 'Tom Lewis'], ["Sailor's Prayer", '']]);
  assert.equal((await fixer(x.db))({ singer: 'A', song: 'The Sailors Prayer', credit: 'Tom Lewis' }).song, "Sailor's Prayer (Tom Lewis)");
  const edit = await x.text(`/herd/edit/${id}`), data = JSON.parse(edit.match(/id="data">(.*?)<\/script>/)[1]);
  assert.deepEqual(data.twins, [{ key: 'sailors-prayer', title: "Sailor's Prayer", songs: [{ title: "Sailor's Prayer (Rod MacDonald)", writer: 'Rod MacDonald' }, { title: "Sailor's Prayer (Tom Lewis)", writer: 'Tom Lewis' }] }]);
  const offered = data.songs.map((s) => s.song); assert.ok(offered.includes("Sailor's Prayer (Tom Lewis)") && offered.includes("Sailor's Prayer (Rod MacDonald)") && !offered.includes("Sailor's Prayer"));
  assert.match(await x.text(`/setlists/${x.slug}/2025-01-06`), /could be the one by Rod MacDonald or Tom Lewis/);
});
test('the writer shows once, not twice', () => {
  const r = { singer: 'A', song: "Sailor's Prayer (Tom Lewis)", credit: 'Tom Lewis' };
  assert.equal(shownCredit(r), ''); assert.equal(shownCredit({ ...r, credit: 'Tom Lewis, 1980' }), 'Tom Lewis, 1980'); assert.equal(shownCredit({ song: 'X', credit: 'Y' }), 'Y');
  assert.match(facebookText({ intro: '', rows: [r] }), /A – Sailor's Prayer \(Tom Lewis\)$/);
});
test('a split needs two writers, and ends when the songs are joined', async () => {
  const x = await setup(); assert.equal(await splitTitle(x.db, "Sailor's Prayer", ['Tom Lewis', 'tom lewis']), 'unknown'); await x.signIn();
  assert.match((await x.post('/herd/twins', { song: "Sailor's Prayer", what: 'split', writer: 'Tom Lewis' })).headers.get('location'), /done=writers/); assert.equal((await twinBook(x.db)).bases.size, 0);
  await split(x); await rename(x.db, 'song', "Sailor's Prayer (Rod MacDonald)", "Sailor's Prayer (Rod Macdonald, 1978)"); assert.ok((await twinBook(x.db)).songs.has('sailors-prayer-rod-macdonald-1978'));
  await rename(x.db, 'song', "Sailor's Prayer (Rod Macdonald, 1978)", "Sailor's Prayer (Tom Lewis)"); assert.equal((await twinBook(x.db)).bases.size, 0);
  assert.match(await x.text('/songs/sailors-prayer'), /<h1>(The )?Sailor/);
});
