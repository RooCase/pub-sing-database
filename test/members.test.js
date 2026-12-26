// Full names by default, and groups that others join.
import { addLine, choose, makeGroup } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import app from '../src/index.js';
import { openDatabase } from '../src/sqlite-d1.js';
import { singerBook } from '../src/tidy.js';

const H = 'https://x.test';
function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status, published_at) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published', '2020-01-07T00:00:00Z');");
  ['Bo Jones and Cy Hill', 'Di Park, Cy Hill and Bo Jones', 'Bo Jones, Cy Hill and Di Park', 'Cy Hill, Bo Jones and Ed Once', 'Bo Jones', 'Di Park and Cy Hill'].forEach((n, i) => addLine(raw, 1, i, n, `Song ${i}`)); makeGroup(raw, 'The Pair', ['Bo Jones', 'Cy Hill']);
  const slug = raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug; raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'p', SESSION_SECRET: 'secret-secret-secret' };
  return { db, night: `/setlists/${slug}/2020-01-06`, text: async (p) => (await (await app.request(H + p, {}, env)).text()).replace(/\s+/g, ' ') };
}

test('everyone sees full names until a singer picks a shorter one', async () => {
  const { db, night, text } = setup();
  for (const p of [night, '/singers', '/songs/song-4', '/feed.xml']) assert.match(await text(p), /Bo Jones/, p);
  await choose(db, 'Bo Jones', 'initial');
  for (const p of [night, '/singers', '/songs/song-4', '/feed.xml']) { const t = await text(p); assert.match(t, /Bo J\./, p); assert.doesNotMatch(t, /Bo Jones|bo-jones/, p); }
});
test('a group’s page counts songs others joined, and names who joins often', async () => {
  const { db, text } = setup(), list = await text('/singers'), page = await text(list.match(/href="(\/singers\/the-pair-[^"]+)"/)[1]);
  assert.match(page, /<p><a href="[^"]+">Bo Jones<\/a> and <a href="[^"]+">Cy Hill<\/a>\. These are the songs they sang together/);
  assert.match(page, /4 songs/); assert.match(page, /Often joined by <a href="[^"]+">Di Park<\/a> \(2 songs\)\./); assert.doesNotMatch(page, /Song 4|Song 5/);
  assert.match(await text(list.match(/href="(\/singers\/bo-jones-[^"]+)"/)[1]), /Sings with <a href="\/singers\/the-pair-/);
  await choose(db, 'Di Park', 'hidden'); assert.doesNotMatch(await text(list.match(/href="(\/singers\/the-pair-[^"]+)"/)[1]), /Di Park|Often joined/);
});
test('a group can be typed with extra singers', async () => {
  const { db } = setup(), book = await singerBook(db);
  assert.equal(book.read('The Pair and Di Park'), 'Bo Jones, Cy Hill and Di Park'); assert.equal(book.read('Di Park, the pair, Bo Jones'), 'Di Park, Bo Jones and Cy Hill');
});
