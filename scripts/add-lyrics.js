// Adds words from a folder of text files: node scripts/add-lyrics.js <folder> [database] [--save] [--skip="Title,Title"]
// Each file has the title, the words, a line with only a dash, then "Source:", a web address and maybe "Note:".
// Without --save it only says what it would do. A song that already has words is left alone.
import { readdirSync, readFileSync } from 'node:fs';
import { openDatabase } from '../src/sqlite-d1.js';
import { songKey } from '../src/text.js';
import { songsWithWords } from '../src/lyrics.js';
import { record } from '../src/audit.js';

const args = process.argv.slice(2), save = args.includes('--save'), skip = new Set((args.find((a) => a.startsWith('--skip='))?.slice(7) ?? '').split(',').filter(Boolean));
const [folder, path = 'data/pubsings.db'] = args.filter((a) => !a.startsWith('--')), db = openDatabase(path), builtIn = new Set(songsWithWords());
const first = (sql, ...a) => db.prepare(sql).bind(...a).first();
let added = 0;
for (const file of readdirSync(folder).filter((f) => f.endsWith('.txt')).sort()) {
  const [top, tail = ''] = readFileSync(`${folder}/${file}`, 'utf8').replace(/\r/g, '').split(/^\u2014$/m), [title, ...rest] = top.trim().split('\n');
  const words = rest.join('\n').replace(/[ \t]+$/gm, '').trim(), source = tail.match(/^Source: (.+)$/m)?.[1], url = tail.match(/^https:\/\/\S+$/m)?.[0], note = tail.match(/^Note: (.+)$/m)?.[1];
  const key = songKey(title), song = await first('SELECT s.id, s.address FROM titles t JOIN songs s ON s.id = t.song_id WHERE t.key = ? LIMIT 1', key), main = song?.address ?? key;
  const sung = (await first("SELECT count(*) n FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND p.song_key = ?", main)).n;
  const why = skip.has(title) ? 'held back' : !words || !source || !url ? 'no words or no source' : !sung ? 'no page for this song' : builtIn.has(main) || await first("SELECT 1 FROM song_words WHERE song_id = ? AND words <> ''", song.id) ? 'already has words' : '';
  if (why) { console.log(`Skipped ${title}: ${why}`); continue; }
  const about = `From ${source}.${note ? ` ${note[0].toUpperCase()}${note.slice(1).replace(/\.?$/, '.')}` : ''} ${url}`;
  if (save) { await db.prepare('INSERT INTO song_words (song_id, words, about, who, at) VALUES (?, ?, ?, ?, ?)').bind(song.id, words, about, 'Claude, for Roo', new Date().toISOString()).run(); await record(db, { id: null, name: 'Claude, for Roo' }, `Added the words to “${title}”`); }
  added++; if (!save) console.log(`${title} (${words.split('\n').length} lines): ${about}`);
}
console.log(`${save ? 'Added' : 'Would add'} words to ${added} songs.`);
