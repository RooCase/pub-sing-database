// "Same song?": the order, 10 at a time, and answers that come back as JSON for the page's script.
import { addLine } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import app from '../src/index.js';

async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  let night = 0;
  const sing = (song, times) => { for (let i = 0; i < times; i++) { night++; raw.exec(`INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (${night}, 'A sing', '${new Date(Date.UTC(2020, 0, night)).toISOString().slice(0, 10)}', 't${night}', 3, 'published')`); addLine(raw, night, 0, 'Ann Hill', song); } };
  // The best match is rare. Two well-used pairs differ in how often they come up.
  sing('Zebra Dunnigan', 2); sing('Zebra Dunnigans', 1); sing('Whitby Fisherman', 4); sing('Whitby Fishermen', 1); sing('Archimedes', 7); sing('Archimedess', 2);
  for (const w of ['Aardvark', 'Badger', 'Caribou', 'Dolphin', 'Elephant', 'Flamingo', 'Giraffe', 'Hedgehog', 'Kangaroo']) { sing(`${w} Wandering`, 1); sing(`${w} Wanderingg`, 1); } raw.close();
  const H = 'https://x.test', db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' };
  const cookie = (await app.request(`${H}/login`, { method: 'POST', headers: { origin: H }, body: new URLSearchParams(await archivist(db)) }, env)).headers.get('set-cookie').split(';')[0];
  const get = async (p) => (await app.request(H + p, { headers: { cookie } }, env)).text(), post = (p, body, json = true, as = cookie) => app.request(H + p, { method: 'POST', headers: { cookie: as, origin: H, ...(json ? { accept: 'application/json' } : {}) }, body: new URLSearchParams(body) }, env);
  return { db, get, post };
}
const ids = (t) => [...t.matchAll(/data-pair="([^"]+)"/g)].map((m) => m[1]);

test('pairs sung 5 times or more come first, most used first, 10 to a page', async () => {
  const { get, post } = await setup(), one = await get('/herd/tidy'), first = ids(one);
  assert.equal(first.length, 10); assert.deepEqual(first.slice(0, 2), ['archimedes|archimedess', 'whitby-fisherman|whitby-fishermen']); assert.match(one, /class="pair-count">12 pairs</); assert.match(one, /id="more-pairs" href="\/herd\/tidy\?kind=song&amp;page=2#same" >Show 10 more|id="more-pairs" href="\/herd\/tidy\?kind=song&page=2#same" >Show 10 more/);
  const two = await get('/herd/tidy?page=2'); assert.equal(ids(two).length, 2); assert.equal(new Set([...first, ...ids(two)]).size, 12); assert.match(two, /id="more-pairs"[^>]* hidden>/); assert.equal(ids(await get('/herd/tidy?page=99')).length, 10);
  const next = await (await post('/herd/tidy/pairs', [['kind', 'song'], ['more', '1'], ...first.map((x) => ['have', x])])).json(); assert.deepEqual(ids(next.cards), ids(two)); assert.equal(next.left, 0); assert.deepEqual(next.open.sort(), [...first].sort());
});
test('answers come back as JSON, and the page hears which cards are settled', async () => {
  const { db, get, post } = await setup(), pair = { kind: 'song', a: 'Archimedes', b: 'Archimedess', from: 'list' }, first = ids(await get('/herd/tidy'));
  assert.deepEqual(await (await post('/herd/match', { ...pair, keep: 'fix', to: ' ' })).json(), { ok: false, stays: false, undo: false, message: 'Fill in both names.' });
  const wrote = await (await post('/herd/match', { ...pair, what: 'writers', wa: 'Nat Cole', wasa: '' })).json(); assert.ok(wrote.ok && wrote.stays);
  const kept = await (await post('/herd/match', { ...pair, keep: 'a' })).json(); assert.ok(kept.ok && kept.undo && !kept.stays); assert.equal(kept.message, 'Changed 2 rows.'); assert.equal((await db.prepare("SELECT count(*) n FROM sung WHERE song = 'Archimedes'").first()).n, 9);
  const now = await (await post('/herd/tidy/pairs', [['kind', 'song'], ...first.map((x) => ['have', x])])).json(); assert.ok(!now.open.includes(first[0])); assert.equal(now.open.length, 9); assert.equal(now.total, 11); assert.equal(now.cards.includes('data-pair'), false); assert.match(now.sections.recent, /id="recent".*Archimedess is now <a href="\/songs\/archimedes">/s);
  // Answering it again changes nothing. Without the script it's still a redirect.
  assert.equal((await (await post('/herd/match', { ...pair, keep: 'a' })).json()).ok, false); assert.equal((await post('/herd/match', { ...pair, a: 'Whitby Fisherman', b: 'Whitby Fishermen', what: 'different' }, false)).status, 303);
  const out = await post('/herd/match', { ...pair, keep: 'a' }, true, ''); assert.match(out.headers.get('location') ?? '', /login/);
});
