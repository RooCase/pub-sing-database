// Fills roud_list, and confirms the numbers both lists agree on:
//   node scripts/load-roud.js <wikidata.json> <wikipedia-list.txt> [database] [--confirm] [--hold="key,key"]
// Songs with an answer already are left alone, so it's safe to run again with newer lists.
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import { roudIdeas, setRoud } from '../src/roud.js';

const args = process.argv.slice(2), [data, list, path = 'data/pubsings.db'] = args.filter((a) => !a.startsWith('--')), db = openDatabase(path);
const hold = new Set((args.find((a) => a.startsWith('--hold='))?.slice(7) ?? '').split(',').filter(Boolean)), rows = [];
const add = (title, number, name, source) => { const key = songKey(title); if (key) rows.push([key, Number(number), name.slice(0, 160), source]); };
for (const x of JSON.parse(readFileSync(data, 'utf8')).results.bindings) {
  const n = x.r.value.match(/^s:(\d+)$/)?.[1], label = x.l?.value; if (!n || !label) continue;
  for (const t of [label, ...(x.alts?.value ?? '').split('|')]) add(t, n, label, 'd');
}
// The first hundred are a numbered list. The rest say their number.
let count = 0;
for (const line of readFileSync(list, 'utf8').split('\n')) {
  const l = line.replace(/<ref[^>]*\/>|<ref[\s\S]*?(<\/ref>|$)/g, ''), said = l.match(/^\*\s*(\d+)\.\s*(.*)$/), counted = /^#[^#:*]/.test(l);
  if (!said && !counted) continue;
  const n = said ? said[1] : ++count, text = (said ? said[2] : l.slice(1)).split(/:\s*recorded|recorded by|\(see al/)[0].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '');
  const titles = [...text.matchAll(/["“]([^"”]+)["”]/g)].map((m) => m[1]), name = titles.join(', ');
  for (const t of titles) for (const form of new Set([t, t.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim(), t.replace(/[()]/g, '')])) add(form, n, name, 'p');
}
await db.batch([db.prepare('DELETE FROM roud_list'), ...rows.map((r) => db.prepare('INSERT OR IGNORE INTO roud_list (song_key, number, name, source) VALUES (?, ?, ?, ?)').bind(...r))]);
const ideas = await roudIdeas(db), agreed = ideas.filter((s) => s.numbers.filter((x) => x.sources.size > 1).length === 1);
console.log(`${rows.length} titles loaded. ${ideas.length} songs have a suggestion, and both lists agree on ${agreed.length}.`);
if (args.includes('--confirm')) {
  let done = 0;
  for (const s of agreed) if (!hold.has(s.key)) { await setRoud(db, s.key, s.numbers.find((x) => x.sources.size > 1).number); done++; }
  console.log(`Confirmed ${done}. Held back: ${agreed.filter((s) => hold.has(s.key)).map((s) => s.title).join(', ') || 'none'}.`);
}
