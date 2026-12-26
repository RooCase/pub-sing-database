import { NOT_WRITERS, SAME } from './author-names.js';
import { memo } from './memo.js';

// Picks the people and bands out of a song credit: "words: Rudyard Kipling; music: Peter Bellamy" is two writers.
const SPLIT = /\s*(?:[\/;,&+()"“”]|:(?=\s)|\s[-–—]\s|\.(?=\s+\p{Lu}\p{Ll}{3,}\s+\p{Lu})(?<!\b\p{Lu}\.)(?<!\b(?:St|Rev|Mr|Mrs|Dr|Jr|Sr)\.)|\b(?:and|with|by|from|arr|arranged|adapted|updated|via|feat|after|version|words|lyrics|lyric|music|tune|poem|melody|chorus|text|parody|new|verses?|last|trad|traditional|prob|erm|of the|of Stillwater)\b\.?:?)\s*/giu;
const NAME = /^(?:(?:\p{Lu}[\p{L}'’]*\.?|\p{Lu}[\p{L}'’]+-\p{Lu}[\p{L}'’]+|\p{Lu}\.\p{Lu}\.?(?:\p{Lu}\.)?)(?:\s+|$)|(?:de|van|von|der|la)\s+){2,5}$/u;
const NOT = /\b(for|my|to|the|goes|goes|war|wars|song|sing|sings|request|round|trades|toast|parody|version|theme|hand|army|navy|century|anonymous|anon|unknown|child|roud|civil|revolutionary|american|english|irish|scottish|french|norwegian|victorian|street|night|time|ballad|hymn|down|way|again|poor|old|big|let|me|you|your|we|i)\b/i;
const BAND = /^the\s+\p{Lu}[\p{L}'’]+(\s+\p{Lu}[\p{L}'’]+){0,3}$/u;
export const tidyName = memo((x) => x.normalize('NFC').replace(/’/g, "'").replace(/\s+/g, ' ').replace(/^(Rev|Sir|Dr|Mr|Mrs)\.?\s+(?=\S+\s+\S)/i, '').replace(/[?!*]+$/, '').trim());
export const writerKey = memo((x) => tidyName(x).normalize('NFKD').replace(/[\u0300-\u036f'.]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''));

// `known` maps a name's key to the name to use, or to '' when it isn't a writer. `titles` is every song title's key.
export function writersIn(credit, known = new Map(), titles = new Set()) {
  const found = [], add = (raw, at) => {
    const lead = raw.match(/^\s*/)[0].length, text = raw.trim().replace(/[?!.,*]+$/, (x) => (/\b\p{Lu}\.$|\b(Jr|Sr)\.$/u.test(raw.trim()) ? x : ''));
    if (!text) return false;
    const key = writerKey(text), name = tidyName(text);
    if (known.has(key)) { for (const n of known.get(key).split('|').filter(Boolean)) found.push({ name: n, at: at + lead, end: at + lead + text.length }); return true; }
    if (!NAME.test(name) && !BAND.test(name)) return false;
    if (NOT.test(name.replace(/^the\s+/i, '')) || titles.has(key)) return false;
    found.push({ name, at: at + lead, end: at + lead + text.length }); return true;
  };
  // Duos and bands with "and" or "the" in them are whole names.
  if (known.has(writerKey(credit))) { add(credit, 0); return found; }
  if (BAND.test(tidyName(credit)) && add(credit, 0)) return found;
  let at = 0;
  for (const m of [...credit.matchAll(SPLIT), { index: credit.length, 0: '' }]) { add(credit.slice(at, m.index), at); at = m.index + m[0].length; }
  return found;
}

const BASE = new Map([...NOT_WRITERS.map((x) => [writerKey(x), '']), ...Object.entries(SAME).flatMap(([name, list]) => list.map((x) => [writerKey(x), name]))]);
export async function knownWriters(db) {
  const known = new Map(BASE);
  for (const r of (await db.prepare("SELECT n.key, coalesce(p.name, '') name FROM person_names n LEFT JOIN people p ON p.id = n.person_id").all()).results) known.set(r.key, r.name);
  // A correction to a name follows through to the names already corrected to it.
  for (const [k, name] of known) if (name && !name.includes('|')) { const next = known.get(writerKey(name)); if (next !== undefined && next !== name && writerKey(next) !== writerKey(name)) known.set(k, next); }
  return known;
}
const TRAD = /^trad(\.|itional)?$/i;
// What a songherder typed about who wrote a song, as [{ label, names, trad }]. "words: Kipling; tune: trad." has two parts.
// Every piece is a name, however it looks, except "trad.".
export function writerParts(text, known = new Map()) {
  return text.split(/\s*;\s*/).map((part) => {
    const [, label = '', rest] = part.trim().match(/^(?:(words|lyrics|tune|music)\s*:\s*)?(.*)$/is);
    const pieces = (known.get(writerKey(rest)) ? [rest] : rest.split(/\s*[,/&]\s*|\s+and\s+/)).map((x) => x.trim()).filter((x) => writerKey(x));
    return { label: { words: 'Words', lyrics: 'Words', tune: 'Tune', music: 'Tune' }[label.toLowerCase()] ?? '', trad: pieces.some((x) => TRAD.test(x)), names: [...new Set(pieces.filter((x) => !TRAD.test(x)).flatMap((x) => (known.get(writerKey(x)) || tidyName(x)).split('|')))] };
  }).filter((p) => p.trad || p.names.length);
}
export const typedWriters = (text, known) => [...new Set(writerParts(text, known).flatMap((p) => p.names))];
