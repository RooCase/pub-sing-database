// Shared by the browser editor and the server.

// Titles sort without opening punctuation or a leading "The", "A" or "An". Not for people: An is also a first name.
export const sortName = (title) => title.replace(/^[^\p{L}\p{N}]+/u, '').replace(/^(the|a|an)\s+(?=\S)/i, '').replace(/^[^\p{L}\p{N}]+/u, '');
export const byTitle = (a, b) => sortName(a).localeCompare(sortName(b)) || a.localeCompare(b);

// Groups spellings of one song: "The Cutty Wren" and "Cutty Wren", "’Twas" and "Twas".
export function songKey(title) {
  if (/^(song not noted|\?+)$/i.test(title.trim())) return '';
  const plain = title.normalize('NFKD').replace(/[\u0300-\u036f'’‘]/g, '').toLowerCase();
  const key = plain.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return key.replace(/^(the|a|an)-(?=.)/, '');
}

// One song can have several singers. They're kept as "A, B and C" and always read back through splitSingers.
export const splitSingers = (s) =>
  s.split(/\s*[,&+/]\s*(?:and\s+)?|\s+and\s+/i).map((x) => x.trim()).filter(Boolean);
export function joinSingers(names) {
  const once = names.filter((n, i) => names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i);
  return once.length < 3 ? once.join(' and ') : `${once.slice(0, -1).join(', ')} and ${once.at(-1)}`;
}

// Swaps a group for its members, and finishes a shared surname: "Tim and Lynn Dennis" is Tim Dennis and
// Lynn Dennis, if there is a Tim Dennis. `groups` maps lowercase names to members, `known` to full names.
export function readSingers(text, groups, known) {
  const names = splitSingers(text).flatMap((n) => groups.get(n.toLowerCase()) ?? [n]);
  return names.map((n, i) => {
    if (/\s/.test(n)) return n;
    const next = names.slice(i + 1).find((m) => /\s/.test(m));
    return (next && known.get(`${n} ${next.split(/\s+/).at(-1)}`.toLowerCase())) || n;
  });
}

// Turns "Singer – Song (credit)" lines into rows. Lines it can't read are returned, not dropped.
export function parseSetlist(text) {
  const rows = [], unread = [];
  let pause = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ').trim();
    if (!line) continue;
    if (/^[\W_]*(break|intermission|second half)[\W_]*$/i.test(line)) { pause = rows.length > 0; continue; }
    const clean = line.replace(/^(?:\d+[.)]|[•*·])\s*/, '');
    const m = clean.match(/^(.+?)(?:\s*[–—]\s*|\s+-{1,2}\s+)(.+)$/);
    if (!m || m[1].length > 80) { unread.push(line); continue; }
    const [song, credit] = splitCredit(m[2].trim());
    rows.push({ singer: m[1].trim(), song, credit, ...(pause && { after_break: 1 }) });
    pause = false;
  }
  return { rows, unread };
}

// Takes the last balanced (...) off the end, so nested brackets stay whole.
export function splitCredit(text) {
  const s = text.replace(/\)\.$/, ')');
  if (!s.endsWith(')')) return [s, ''];
  let depth = 0;
  for (let i = s.length - 1; i > 0; i--) {
    if (s[i] === ')') depth++;
    else if (s[i] === '(' && --depth === 0) {
      const inside = s.slice(i + 1, -1).trim();
      // "(1907)" and "(are past and gone)" belong to the title. Credits start with a capital or a word like "trad".
      if (/^\d{4}$/.test(inside) || (/^\p{Ll}/u.test(inside) && !/^(trad|words|music|lyrics|tune|text|arr|attrib|adapt|by|from|after|unknown|anon|collected|parody|recorded)/.test(inside))) return [s, ''];
      return [s.slice(0, i).trim(), inside];
    }
  }
  return [s, ''];
}

// Most recent nth Monday on or before `today` (YYYY-MM-DD).
export function lastNthMonday(nth, today) {
  let [y, m] = today.split('-').map(Number);
  for (;;) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const day = 1 + ((8 - first) % 7) + (nth - 1) * 7;
    const date = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (date <= today) return date;
    if (--m === 0) { m = 12; y--; }
  }
}
