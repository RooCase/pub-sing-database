// The quick form for use during a sing.
import { addLine } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import app from '../src/index.js';

const H = 'https://x.test';
async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const sing = raw.prepare('SELECT * FROM sings WHERE past = 0 LIMIT 1').get();
  raw.prepare("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A sing', '2026-11-02', 't', ?, 'published')").run(sing.id);
  [['Nat Cole', 'Rolling Home'], ['Nat Cole', 'Archimedes'], ['Ann Hill', 'Rolling Home'], ['Unknown', 'John Ball']].forEach(([a, b], i) => addLine(raw, 1, i, a, b, b === 'Archimedes' ? 'Nat Cole' : ''));
  raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' }; let cookie = '';
  const go = async (p, body) => { const r = await app.request(H + p, body ? { method: 'POST', headers: { cookie, origin: H, ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}) }, body: typeof body === 'string' ? body : new URLSearchParams(body) } : { headers: { cookie } }, env); return { status: r.status, to: r.headers.get('location'), set: r.headers.get('set-cookie'), text: await r.text() }; };
  return { db, sing, go, signIn: async () => { cookie = (await go('/login', await archivist(db))).set.split(';')[0]; }, data: (t) => JSON.parse(t.match(/id="data">(.*?)<\/script>/s)[1]) };
}
test('the page needs a songherder, and knows what each singer usually sings', async () => {
  const { go, signIn, sing, data } = await setup(); assert.equal((await go(`/herd/live?sing=${sing.slug}&date=2026-12-07`)).status, 303); await signIn();
  const page = await go(`/herd/live?sing=${sing.slug}&date=2026-12-07`), d = data(page.text); assert.equal(page.status, 200); assert.match(page.text, /Monday, December 7, 2026/);
  assert.deepEqual(d.singers.map((s) => [s[0], s.slice(1).sort().join()]), [['Nat Cole', 'Archimedes,Rolling Home'], ['Ann Hill', 'Rolling Home']]);
  assert.ok(d.songs.some(([t, c, n]) => t === 'Archimedes' && c === 'Nat Cole' && n === 1)); assert.equal(d.setlist.id, undefined);
  assert.equal((await go('/herd/live')).status, 200); assert.equal((await go('/herd/live?sing=nope&date=junk')).status, 200); assert.match((await go('/setlists')).text, /formaction="\/herd\/live"/);
});
test('songs save one at a time into one draft, with one line of history', async () => {
  const { go, signIn, sing, data, db } = await setup(); await signIn(); let saved = {}; const rows = [];
  for (const song of ['Rolling Home', 'Archimedes', 'John Ball']) { rows.push({ singer: 'Nat Cole', song, credit: '', comment: '', after_break: song === 'John Ball' ? 1 : 0 }); const r = await go('/herd/save', JSON.stringify({ ...saved, singId: sing.id, title: 'A sing', date: '2026-12-07', intro: '', live: true, rows })); assert.equal(r.status, 200, r.text); saved = JSON.parse(r.text); }
  assert.deepEqual((await db.prepare('SELECT about FROM history ORDER BY id').all()).results.map((h) => h.about), ['Started a setlist', 'Added songs during the sing']);
  assert.equal(JSON.parse((await db.prepare('SELECT after FROM history ORDER BY id DESC LIMIT 1').first()).after).rows.length, 3); assert.match((await go('/herd/history')).text, /Added songs during the sing/);
  // Coming back opens the same draft, and an ordinary edit is its own line.
  const d = data((await go(`/herd/live?sing=${sing.slug}&date=2026-12-07`)).text); assert.equal(d.setlist.id, saved.id); assert.equal(d.rows.length, 3); assert.equal(d.rows[2].after_break, 1);
  await go('/herd/save', JSON.stringify({ ...saved, singId: sing.id, title: 'A sing', date: '2026-12-07', intro: 'Hi', rows })); assert.equal((await db.prepare('SELECT count(*) n FROM history').first()).n, 3);
  assert.equal((await go('/herd/save', JSON.stringify({ ...saved, singId: sing.id, title: 'A sing', date: '2026-12-07', intro: '', live: true, rows }))).status, 409);
  assert.equal((await db.prepare('SELECT status FROM setlists WHERE id = ?').bind(saved.id).first()).status, 'draft');
  // A night that's already public opens in the full editor instead.
  assert.equal((await go(`/herd/live?sing=${sing.slug}&date=2026-11-02`)).to, '/herd/edit/1');
});
