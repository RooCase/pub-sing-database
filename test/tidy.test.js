import { addLine, choose } from './lines.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { alike, entries, suggestions, rename, undo, fixer } from '../src/tidy.js';

async function setup(rows, choices = {}) {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id) VALUES (1, 'T', '2026-01-05', 't', 1)");
  rows.forEach(([singer, song], i) => addLine(raw, 1, i, singer, song));
  for (const [n, c] of Object.entries(choices)) choose(raw, n, c);
  raw.close();
  const db = openDatabase(path), q = async (s) => (await db.prepare(s).all()).results;
  return { db, q };
}

test('spots the same song or singer, and not relatives or numbered songs', () => {
  for (const [a, b] of [["Barret's Privateers", "Barrett's Privateers"], ['Good Night, Irene', 'Goodnight Irene'], ['Old Rose & Crown', 'The Old Rose and Crown'], ["Blowin' in the Wind", 'Blowing in the Wind'], ['Confluence (self)', 'Confluence']]) assert.notEqual(alike('song', a, b), null, `${a} = ${b}`);
  for (const [a, b] of [['Sally Brown', 'Shallow Brown'], ['Home on the Range 1', 'Home on the Range 2'], ['Rolling Home', 'Rolling Down to Rio']]) assert.equal(alike('song', a, b), null, `${a} / ${b}`);
  for (const [a, b] of [['Erik O', 'Erik Olstad'], ['Steven Levitt', 'Steven J Levitt'], ['Matt Rynkowicz', 'Matt Rynkowitz'], ['Eric Everett', 'Erik Everett']]) assert.notEqual(alike('singer', a, b), null, `${a} = ${b}`);
  for (const [a, b] of [['Nat Cole', 'Roo Cole'], ['Erik', 'Erik Olstad'], ['Charlotte Montrose', 'Donna Hackett'], ['Anna Pfell', 'Jim Pfell']]) assert.equal(alike('singer', a, b), null, `${a} / ${b}`);
});
test('merges songs, can undo it, and remembers it for imports', async () => {
  const { db, q } = await setup([['Ann', "Barrett's Privateers", 'barretts-privateers'], ['Bo', "Barret's Privateers", 'barrets-privateers'], ['Cy', "Barrett's Privateers", 'barretts-privateers']]);
  const list = await entries(db, 'song');
  assert.deepEqual((await suggestions(db, 'song', list)).map((s) => s.pair.map((p) => p.text)), [["Barrett's Privateers", "Barret's Privateers"]]);
  assert.equal(await rename(db, 'song', "Barret's Privateers", "Barrett's Privateers"), 1);
  assert.deepEqual(await q('SELECT DISTINCT song, song_key FROM sung'), [{ song: "Barrett's Privateers", song_key: 'barretts-privateers' }].map((r) => Object.assign(Object.create(null), r)));
  assert.equal((await q('SELECT version FROM setlists'))[0].version, 2);
  assert.equal((await fixer(db))({ singer: 'Di', song: 'Barrets Privateers', credit: '' }).song, "Barrett's Privateers");
  await undo(db, 1);
  assert.equal((await q("SELECT count(*) n FROM sung WHERE song_key = 'barrets-privateers'"))[0].n, 1);
  assert.equal((await fixer(db))({ singer: 'Di', song: "Barret's Privateers", credit: '' }).song, "Barret's Privateers");
});
test('renames a singer inside groups, and keeps the more private choice', async () => {
  const { db, q } = await setup([['Erik O and Ann Lee', 'One', 'one'], ['Ann Lee, Erik O & Bo', 'Two', 'two'], ['Erik Olstad', 'Three', 'three'], ['Erik Olson', 'Four', 'four']], { 'Erik O': 'hidden', 'Erik Olstad': 'full' });
  assert.equal(await rename(db, 'singer', 'Erik O', 'Erik Olstad'), 2);
  assert.deepEqual((await q('SELECT singer FROM sung ORDER BY id')).map((r) => r.singer), ['Erik Olstad and Ann Lee', 'Ann Lee, Erik Olstad and Bo', 'Erik Olstad', 'Erik Olson']);
  assert.deepEqual((await q('SELECT name, shown choice FROM people WHERE shown IS NOT NULL')).map((r) => [r.name, r.choice]), [['Erik Olstad', 'hidden']]);
  await undo(db, 1);
  assert.deepEqual((await q('SELECT name, shown choice FROM people WHERE shown IS NOT NULL ORDER BY name')).map((r) => [r.name, r.choice]), [['Erik O', 'hidden'], ['Erik Olstad', 'full']]);
  assert.equal((await q('SELECT singer FROM sung ORDER BY id'))[0].singer, 'Erik O and Ann Lee');
});
