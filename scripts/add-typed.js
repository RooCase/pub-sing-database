// Adds lists typed up from screenshots as private drafts. Usage: node scripts/add-typed.js <database> <file in data/typed>
// A list starts "== sing date posted date", then optional "intro:" and "note:" lines, the post as written after "-- post",
// and after "-- rows" one song a line as singer|song|credit|comment, with --- for the break. Nights already on the site are left alone.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/sqlite-d1.js';
import { addLine } from '../src/store.js';
import { readPost, fingerprint } from '../src/import.js';

const [, , file, source] = process.argv;
const lists = [];
for (const chunk of readFileSync(source, 'utf8').split(/^== /m).slice(1)) {
  const [top, post, rows] = chunk.split(/^-- (?:post|rows)\n/m), head = top.match(/^(\S+) (\d{4}-\d\d-\d\d) posted (\d{4}-\d\d-\d\d)\n/);
  if (!head || !rows) throw new Error(`Can't read the list that starts: ${chunk.slice(0, 60)}`);
  const line = (name) => top.match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1] ?? '';
  const l = { sing: head[1], date: head[2], posted: head[3], intro: line('intro').replaceAll('\\n', '\n'), note: line('note'), from: Number(line('from')) || null, post: post.trim(), rows: rows.trim().split('\n') };
  const read = readPost(l.post, new Set())?.build(false) ?? l.rows.map((r) => ({ singer: r.split('|')[0], song: r.split('|')[1] ?? '' }));
  l.print = `${await fingerprint(read)}-${l.date}`;
  lists.push(l);
}
// Everything goes in together, or nothing does.
openDatabase(file).tx((q) => {
  for (const l of lists) {
    const sing = q.get('SELECT * FROM sings WHERE slug = ?', l.sing);
    if (!sing) throw new Error(`No sing called ${l.sing}`);
    if (q.get('SELECT 1 FROM setlists WHERE sing_id = ? AND date = ?', sing.id, l.date)) { console.log(`${l.date} ${l.sing}: already on the site, left alone`); continue; }
    const { id } = q.get(`INSERT INTO setlists (sing_id, date, title, intro, status, save_token, published_at) VALUES (?, ?, ?, ?, 'draft', ?, ?) RETURNING id`, sing.id, l.date, `${sing.name} at ${sing.venue}`, l.intro, randomUUID(), `${l.posted}T12:00:00.000Z`);
    let position = 0, after = 0;
    for (const line of l.rows) {
      if (line === '---') { after = 1; continue; }
      const [singer, song, credit = '', comment = '', extra] = line.split('|');
      if (!singer || !song || extra !== undefined) throw new Error(`${l.date}: can't read "${line}"`);
      addLine(q, id, position++, { singer, song, credit, comment, after_break: after });
      after = 0;
    }
    // "from: 370" uses a post that's already waiting on the Drafts page.
    if (l.from) { if (!q.run('UPDATE import_posts SET setlist_id = ?, note = ? WHERE id = ? AND setlist_id IS NULL', id, l.note, l.from).changes) throw new Error(`Post ${l.from} isn't waiting any more`); }
    else q.run('INSERT INTO import_posts (fingerprint, posted, text, setlist_id, note) VALUES (?, ?, ?, ?, ?)', l.print, l.posted, l.post, id, l.note);
    console.log(`${l.date} ${l.sing}: draft ${id}, ${position} songs`);
  }
});
