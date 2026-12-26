// Fills roud_names from the same two lists as load-roud.js, and suggests names for songs that already have a number.
//   node scripts/load-roud-names.js data/roud/wikidata.json data/roud/wikipedia-list.txt <db> --save
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import { titleCase } from '../src/titles.js';
import { knownTitle } from '../src/links.js';
import { otherListed, roudNumbers } from '../src/roud.js';
const [data, list, path, save] = process.argv.slice(2); if (save !== '--save') { console.log('Usage: node scripts/load-roud-names.js <wikidata.json> <wikipedia-list.txt> <db> --save'); process.exit(1); }
const db = openDatabase(path), rows = new Map();
// Leaves out scraps, titles with choices inside them, and names nobody should be offered.
const fit = (t) => t.length > 2 && t.length <= 80 && /\p{L}{2}/u.test(t) && !/[/_=<>{}|\[\]]|ſ|\betc\b|unknown|no record|untitled/i.test(t) && (t.match(/\(/g) ?? []).length === (t.match(/\)/g) ?? []).length && !/nigg|dark(y|ie)|\bcoons?\b|sambo|squaw|\bjews?\b|pickaninn/i.test(t);
const add = (n, text) => { const name = titleCase(text.replace(/\s+/g, ' ').replace(/^[\s,.;:]+|[\s,;:.]+$/g, '').replaceAll('’', "'")), key = songKey(name); if (key && fit(name) && !/^\(|\)$/.test(name) && !rows.has(`${n}|${name.toLowerCase()}`)) rows.set(`${n}|${name.toLowerCase()}`, [Number(n), key, name]); };
for (const x of JSON.parse(readFileSync(data, 'utf8')).results.bindings) {
  const n = x.r.value.match(/^s:(\d+)$/)?.[1]; if (n && x.l?.value) for (const t of [x.l.value, ...(x.alts?.value ?? '').split('|')]) add(n, t);
}
let count = 0;
for (const line of readFileSync(list, 'utf8').split('\n')) {
  const l = line.replace(/<ref[^>]*\/>|<ref[\s\S]*?(<\/ref>|$)/g, ''), said = l.match(/^\*\s*(\d+)\.\s*(.*)$/), counted = /^#[^#:*]/.test(l); if (!said && !counted) continue;
  const n = said ? said[1] : ++count, text = (said ? said[2] : l.slice(1)).split(/:\s*recorded|recorded by|\(see al/)[0].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '');
  for (const m of text.matchAll(/["“]([^"”]+)["”]/g)) add(n, m[1]);
}
await db.batch([db.prepare('DELETE FROM roud_names'), ...[...rows.values()].map((r) => db.prepare('INSERT OR IGNORE INTO roud_names (number, song_key, name) VALUES (?, ?, ?)').bind(...r))]);
let n = 0, songs = 0;
for (const [key, number] of await roudNumbers(db)) {
  const title = await knownTitle(db, key), { names } = title ? await otherListed(db, key, number) : { names: [] }; if (names.length) songs++;
  for (const x of names) { await db.prepare('INSERT OR IGNORE INTO name_ideas (song, name, why) VALUES (?, ?, ?)').bind(title, x.name, `Listed under Roud ${number}.${x.shared ? ' Another song we sing is listed with this name too.' : ''}`).run(); n++; }
}
console.log(`${rows.size} names loaded. ${n} suggested for ${songs} songs that have a number.`);
