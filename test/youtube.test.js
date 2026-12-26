import { ensureTitle } from '../src/store.js';
// Reading a channel's whole video list, against a stand-in for YouTube.
import { addLine } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { addVideos } from '../src/videos.js';
import { readChannel } from '../src/youtube.js';

const GOOD = `AIza${'x'.repeat(35)}`, id = (n) => `v${String(n).padStart(10, '0')}`, seen = [];
const server = createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), g = (k) => u.searchParams.get(k), send = (s, d) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(d)); }; seen.push(q.url);
  if (q.headers['x-goog-api-key'] !== GOOD) return send(400, { error: { message: 'API key not valid.' } });
  if (u.pathname === '/channels') return send(200, { items: [{ id: 'C', contentDetails: { relatedPlaylists: { uploads: 'UP' } }, statistics: { videoCount: '121' } }] });
  if (u.pathname === '/playlists') return send(200, { items: [{ id: 'PL', snippet: { title: 'Dubliner' } }] });
  if (g('playlistId') === 'PL') return send(200, { items: [{ contentDetails: { videoId: id(3) } }, { contentDetails: { videoId: 'someoneelse' } }] });
  const from = Number(g('pageToken') ?? 0), items = []; for (let i = from; i < Math.min(from + 50, 120); i++) items.push({ snippet: { title: `Song ${i}- sung by Nat`, description: '' }, contentDetails: { videoId: id(i), videoPublishedAt: '2025-11-13T02:00:00Z' } });
  if (from === 100) items.push({ snippet: { title: 'Private video' }, contentDetails: { videoId: 'privatevid1' } });
  send(200, { items, ...(from + 50 < 120 ? { nextPageToken: String(from + 50) } : {}) });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}`; test.after(() => server.close());

test('every page is read, private videos are skipped, and the key stays out of addresses', async () => {
  const { count, videos } = await readChannel('@Saltydogshanty', GOOD, base); assert.equal(count, 121); assert.equal(videos.length, 120); assert.deepEqual(videos[3].lists, ['Dubliner']); assert.equal(videos[3].posted, '2025-11-12');
  assert.ok(seen.every((u) => !u.includes('AIza'))); await assert.rejects(readChannel('@x', 'bad', base), /API key not valid/);
});
test('the key is saved only when YouTube accepts it, in a private file', async () => {
  const file = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/yt`, run = (key) => new Promise((ok) => { const p = execFile('bash', ['scripts/save-youtube-key.sh'], { env: { ...process.env, YOUTUBE_ENV: file, YOUTUBE_URL: base } }, (e, out) => ok(out)); p.stdin.end(`${key}\n`); });
  assert.match(await run(`AIza${'y'.repeat(35)}`), /API key not valid.*Nothing was saved/s); assert.ok(!existsSync(file)); assert.match(await run('nope'), /doesn’t look like/);
  const out = await run(GOOD); assert.match(out, /The key works.*121 videos.*Saved/s); assert.ok(!out.includes(GOOD)); assert.equal(readFileSync(file, 'utf8'), `YOUTUBE_API_KEY=${GOOD}\n`); assert.equal(statSync(file).mode & 0o777, 0o600);
});
test('loading again adds dates without touching answers', async () => {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8')); raw.close();
  const db = openDatabase(path); db.tx((q) => ensureTitle(q, 'A')); await addVideos(db, [{ id: id(1), title: 'A' }], 'c'); await db.prepare("UPDATE videos SET answer = 'yes', song_id = (SELECT id FROM songs WHERE address = 'a')").run();
  assert.equal(await addVideos(db, [{ id: id(1), title: 'A', posted: '2025-11-13' }, { id: id(2), title: 'B', posted: '2024-01-02' }], 'c'), 1);
  assert.deepEqual((await db.prepare("SELECT id, answer, coalesce((SELECT address FROM songs WHERE id = song_id), '') k, posted FROM videos ORDER BY id").all()).results.map((r) => Object.values(r).join(' ')), [`${id(1)} yes a 2025-11-13`, `${id(2)}   2024-01-02`]);
});
test('a recording follows its song when titles are joined, and goes back on undo', async () => {
  const { rename, undo } = await import('../src/tidy.js'), path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A sing', '2026-11-02', 't', 3, 'published');"); addLine(raw, 1, 0, 'A', 'Granite Mill'); addLine(raw, 1, 1, 'B', 'Granite Mills'); raw.close();
  const db = openDatabase(path), keys = async () => (await db.prepare("SELECT coalesce((SELECT address FROM songs WHERE id = song_id), '') song_key FROM videos ORDER BY id").all()).results.map((r) => r.song_key);
  await addVideos(db, [{ id: id(1), title: 'Granite Mill' }, { id: id(2), title: 'Granite Mills' }], 'c'); assert.deepEqual(await keys(), ['granite-mill', 'granite-mills']);
  assert.equal(await rename(db, 'song', 'Granite Mill', 'Granite Mills'), 1); assert.deepEqual(await keys(), ['granite-mills', 'granite-mills']);
  await undo(db, (await db.prepare('SELECT id FROM renames').first()).id); assert.deepEqual(await keys(), ['granite-mill', 'granite-mills']);
});
