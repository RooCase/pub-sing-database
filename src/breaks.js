// Finds where a written list notes its break or its aftersing, and marks the song that came next.
import { isAftersing, splitAftersing } from '../public/setlist-text.js';
import { splitSingers } from './names.js';

const PAUSE = /^[\W_]*(\d+[.)]\s*)?[\W_]*((break|intermission|half ?way|break at the half)|(second|2nd) (half|set)|(half|set) (two|2))[\W_]*$/i;
export const isBreak = (line) => PAUSE.test(line) || /^[\W_]*(break[\W_]+)+break[\W_]*$/i.test(line);
const flat = (s) => s.normalize('NFKD').toLowerCase().replace(/^\W*\d+[.)]\s*/, '').replace(/\b(the|a|an)\b/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

// 2 for the song, 1 for a singer. Song spellings may have been fixed since, so a long shared start is enough.
function likeness(line, row) {
  if (!line || !row) return 0;
  const text = flat(line), song = flat(row.song.replace(/\(.*?\)/g, ''));
  const names = splitSingers(row.singer).some((n) => { const first = flat(n.split(/\s+/)[0]); return first.length > 1 && text.includes(first); });
  return (song.length > 2 && text.includes(song.slice(0, 9)) ? 2 : 0) + (names ? 1 : 0);
}

// Returns the positions of songs that follow a break, the one that starts the aftersing, and how many couldn't be placed.
export function findBreaks(rows, text) {
  const lines = splitAftersing(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean), at = new Set(), later = new Set(), either = (l) => isBreak(l) || isAftersing(l);
  let lost = 0;
  lines.forEach((line, i) => {
    if (!either(line)) return;
    const before = lines.slice(0, i).filter((l) => !either(l)).slice(-3).reverse(), after = lines.slice(i + 1).filter((l) => !either(l)).slice(0, 3);
    if (!after.length || !before.length) return;
    let best = 0, place = -1;
    for (let r = 1; r < rows.length; r++) {
      const next = Math.max(...after.map((l, k) => likeness(l, rows[r]) * (1 - k * 0.2))), last = Math.max(...before.map((l, k) => likeness(l, rows[r - 1]) * (1 - k * 0.2)));
      // The songs on both sides have to agree, or the one after it match completely.
      const score = next + last;
      if (((next >= 1 && last >= 1 && score >= 3) || next === 3) && score > best) { best = score; place = r; }
    }
    if (place > 0) (isBreak(line) ? at : later).add(place); else lost++;
  });
  return { at: [...at], after: [...later], lost };
}
export const markBreaks = (rows, text) => { const { at, after } = findBreaks(rows, text); return rows.map((r, i) => ({ ...r, after_break: after.includes(i) ? 2 : at.includes(i) ? 1 : 0 })); };
