// Finds setlists in text copied from Facebook pages.
import { splitCredit, isAftersing, looksLikeTitle, splitAftersing } from '../public/setlist-text.js';
import { songKey } from './text.js';
import { splitSingers } from './names.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const TIME = '(?:,?\\s*(?:at\\s*)?(\\d{1,2}):(\\d\\d)\\s*([ap])\\.?m\\.?)?';
const WEEKDAY = '(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\\s+)?';
const DAY = 86400_000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

function makeDate(y, m, d) {
  const ms = Date.UTC(y, m, d), t = new Date(ms);
  return t.getUTCMonth() === m && t.getUTCDate() === d ? iso(ms) : '';
}
const fullYear = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));

// Reads a line that is only a date, as Facebook shows above a post. Returns "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM".
export function readStamp(line, today) {
  const s = line.trim();
  const at = (date, [h, m, half]) => date && (h ? `${date}T${String((Number(h) % 12) + (half.toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${m}` : date);
  let m = s.match(new RegExp(`^${WEEKDAY}${MONTH}\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?${TIME}$`, 'i'));
  if (m) {
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), year = Number(m[3] ?? today.slice(0, 4));
    let date = makeDate(year, month, Number(m[2]));
    if (!m[3] && date > today) date = makeDate(year - 1, month, Number(m[2]));
    return at(date, m.slice(4));
  }
  m = s.match(new RegExp(`^${WEEKDAY}(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2})${TIME}$`, 'i'));
  if (m) return at(makeDate(fullYear(m[3]), m[1] - 1, Number(m[2])), m.slice(4));
  m = s.match(new RegExp(`^yesterday${TIME}$`, 'i'));
  if (m) return at(iso(Date.parse(today) - DAY), m.slice(1));
  if (/^\d+ (hours?|minutes?) ago$/i.test(s)) return today;
  m = s.match(/^(\d{1,2}|a)\s?(d|days?)( ago)?$/i);
  return m ? iso(Date.parse(today) - (m[1] === 'a' ? 1 : m[1]) * DAY) : '';
}

// Lines Facebook puts around posts. BREAK lines come after a post, so they also separate posts.
const BREAK = /^(like|comment|share|reply|send|reply\s+share.*|(comment|answer) as .*|all reactions:?|write a (public )?comment.*|write a reply.*|view (more|all|\d+).*(comments?|repl(y|ies)).*|see (more|all) comments|most relevant|all comments|newest|-{3,}|={3,}|_{3,})$/i;
const CLUTTER = /^(·|shared with.*|public group|private group|admin|moderator|author|top contributor|rising contributor|group expert|follow|join|edited|see translation|see less|\+\d+|[\d\s]+|\d+ (comments?|shares?|repl(y|ies)))$/i;
const PERSON = /^\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){1,3}$/u;
const GROUP = /^(merlin[’']?s rest pub sings?.*|.*monday (sea )?shanty sing.*)$/i;

// Splits a copied page into posts: [{ posted, text }]
export function splitPage(page, today) {
  const posts = [];
  let lines = [], posted = '';
  const flush = () => {
    while (lines[0] !== undefined && (!lines[0] || PERSON.test(lines[0]) || (GROUP.test(lines[0]) && lines[0].length < 60))) lines.shift();
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text) posts.push({ posted, text });
    lines = []; posted = '';
  };
  for (const raw of page.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '').replace(/\u00a0/g, ' ').split(/\r?\n/)) {
    const line = raw.trim();
    // Post headers can arrive as one line: "Moderator Top voice · December 14 at 7:10 PM·"
    const parts = line.includes('·') && line.length < 120 ? line.split('·').map((x) => x.trim()).filter(Boolean) : [line];
    // "Name · 7w" is a comment, not a post.
    if (parts.length > 1 && parts.some((x) => /^\d+\s?[smhdwy]$/i.test(x))) { flush(); continue; }
    const stampAt = parts.findIndex((x) => readStamp(x, today));
    if (stampAt >= 0) {
      if (rowsIn(lines).length) flush(); else lines = [];
      posted = readStamp(parts[stampAt], today);
    } else if (BREAK.test(line)) flush();
    else if (!CLUTTER.test(line)) { lines.push(line); if (/\bsee less$/i.test(line)) flush(); }
  }
  flush();
  return posts;
}

const DASH = /^(.+?)(?:\s*[–—]\s*|\s+-{1,2}\s+)(.+)$/, COLON = /^([^:]{2,40}):\s+(.+)$/;
// Openings that mean an announcement or a schedule, not a singer or a song.
const DAYNAME = '(?:mon|tues|wednes|thurs|fri|satur|sun)days?';
const NOTICE = new RegExp(`^(?:(?:mon|tues?|wed|thurs?|fri|sat|sun),? .*\\d.*|when|where|what|who|why|how|time|date|day|location|place|venue|address|cost|price|parking|food|doors|rsvp|info|details|note|p\\.?s|edit|update|updated|contact|phone|email|website|link|lost|found|reminder|next|tonight|tomorrow|host|songherder|theme|also|plus|please|https?|(?:1st|2nd|3rd|4th|5th|first|second|third|fourth|fifth|every|this|next) (?:${DAYNAME}|week|month).*|${DAYNAME}(?:,.*| \\d.*| at .*| nights?)?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.? \\d.*|\\d{1,2}(?::\\d\\d)? ?[ap]\\.?m.*|\\d{1,2}\\/\\d{1,2}(?:\\/\\d+)?)$`, 'i');
const HEADING = /^(who sang|what (was|we) s[ua]ng|here(['’]s| is| are) (what|who|the|a) .*|set ?list|songs? (that were |we )?s[ua]ng)/i;
const PAUSES = /^[\W_]*(break|intermission|half ?way|(first|second|1st|2nd) (set|half)|set (one|two|[12])|overtime|encores?|after the close|post-?game( recap)?)[\W_]*$/i;
// Also headings in capitals, like "FIRST HALF: FERMENTATION".
export const isPause = (l) => PAUSE.test(l);
const PAUSE = { test: (l) => PAUSES.test(l) || isAftersing(l) || /^(first|second|1st|2nd) half\s*[–—-]\s*(started|began|from) /i.test(l) || (/^[A-Z][A-Z\s:'’!-]{5,}$/.test(l) && l.split(/\s+/).length <= 5 && !/\s-+\s/.test(l)) };
// A dash counts when it has a space on at least one side, or is doubled: "Song - Ann", "Song (trad)- Ann", "Ann --Song".
const DASHES = /\s+[–—-]+\s*|\s*[–—]+\s*|\s*--+\s*|(?<=[^\s–—-])-+\s+/gu;
const words = (s) => s.split(/\s+/).filter(Boolean).length;

// Marks where the edge of a printed page cut a line off.
export const CUT = '⋯';
const ENDING = /^(assembled masses|(lots of )?folks|everyone|everybody|all)\b/i;

// Splits a line into two sides. `by` is what separates them in this list: 'dash', 'colon', 'comma', 'gap' or 'hyphen'.
function asRow(line, by = 'dash', known = new Set()) {
  const l = line.replace(/^(?:\d{1,2}[.)]\s+|[•*●▪]\s*)/, '');
  if ((l.length > 260 && by !== 'gap') || HEADING.test(l)) return null;
  const cut = (m) => m && [l.slice(0, m.index).trim(), l.slice(m.index + m[0].length).trim()];
  const cuts = (pattern) => [...l.matchAll(pattern)].filter((m) => m.index > 0 && m.index + m[0].length < l.length);
  // Colons and commas inside brackets belong to the credit, like "(Words: Someone, Someone)".
  const outside = (m) => !/\([^)]*$/.test(l.slice(0, m.index));
  let first, last;
  // Hyphens with no spaces: "Liam-Rivers of Texas". A name like Bonnie-Jean MacKay stays whole.
  if (by === 'hyphen') {
    const low = l.toLowerCase(), whole = [...known].flatMap((n) => (n.includes('-') ? [n, n.split(' ')[0]] : [])).filter((n) => n.includes('-') && low.startsWith(n) && /^\s*-/.test(low.slice(n.length))).sort((a, b) => b.length - a.length)[0];
    const m = l.slice(whole?.length ?? 0).match(/\s*-+\s*/), at = (whole?.length ?? 0) + (m?.index ?? 0), left = l.slice(0, at).trim(), right = m ? l.slice(at + m[0].length).trim() : '';
    if (!left || !right || !/^\p{L}/u.test(left) || words(left) > 6 || /[!?:]/.test(left) || NOTICE.test(left)) return null;
    return { first: [left, right], last: [left, right] };
  }
  // Columns lined up with spaces: "Nat Case         Sweet Thames". Two spaces after a sentence don't count.
  if (by === 'gap') { first = last = cut(cuts(/(?<![.!?:,])(?:\t|[ \u00a0]{2,})\s*/g).find((m) => words(l.slice(0, m.index)) <= 9)); return first && !NOTICE.test(first[0]) ? { first, last } : null; }
  if (by === 'colon') { const at = cuts(/:\s+/g).filter(outside); first = cut(at[0]); last = cut(at.at(-1)); }
  if (by === 'comma') {
    const at = cuts(/,\s+/g).filter(outside);
    // "Song, Ann Lee, Bo Diaz" has two singers.
    let n = at.length - 1;
    while (n > 0 && known.has(l.slice(at[n - 1].index + 1, at[n].index).trim().toLowerCase()) && l.slice(at[n - 1].index + 1, at[n].index).trim().includes(' ')) n--;
    first = cut(at[0]); last = cut(at[n]);
    if (last && (!/^[\p{Lu}[(]/u.test(last[1]) && !ENDING.test(last[1]))) return null;
    if (/[.!?]\s+\p{Lu}\p{L}+\s+\p{Ll}/u.test(l)) return null; // A sentence.
  }
  // "Brahm -" is a singer whose song wasn't noted.
  const alone = l.match(/^(\p{Lu}[\p{L}.'’]*(?:[ -]\p{Lu}[\p{L}.'’]*){0,3})\s+[–—-]+$/u);
  if (!first && alone) return { first: [alone[1], '?'], last: ['?', alone[1]] };
  if (!first) { const at = cuts(DASHES); first = cut(at[0]); last = cut(at.at(-1)); }
  if (!first || !last[1] || NOTICE.test(first[0])) return null;
  const bare = (x) => words(x.replace(/\(.*\)/, ''));
  return Math.min(bare(first[0]), bare(last[1])) <= 8 ? { first, last } : null;
}
// Which separator a list uses. Commas only count on lines that nothing else splits.
function separator(lines, known) {
  const dash = lines.filter((l) => asRow(l)).length, colon = lines.filter((l) => !asRow(l) && asRow(l, 'colon')).length;
  const comma = lines.filter((l) => !asRow(l) && !/:\s/.test(l) && words(l) <= 16 && asRow(l, 'comma', known)).length;
  const gap = lines.filter((l) => asRow(l, 'gap')).length;
  if (gap >= 6 && gap > 2 * Math.max(dash, colon, comma)) return 'gap';
  const tight = lines.filter((l) => !asRow(l) && asRow(l, 'hyphen', known)).length;
  if (tight >= 6 && tight > 2 * Math.max(dash, colon) && tight > comma) return 'hyphen';
  if (dash >= 4 && dash >= colon && dash >= comma) return 'dash';
  if (colon >= 4 && colon >= comma) return 'colon';
  return comma >= 6 ? 'comma' : dash >= 4 ? 'dash' : 'colon';
}
const rowsIn = (lines) => { const by = separator(lines, new Set()); return lines.filter((l) => asRow(l, by)); };

export const UNKNOWN_SONG = 'Song not noted';
function cleanSong(s) {
  const t = s.replace(/\s*\[[^\]]*\]\s*$/, '').replace(/^(?:\[[^\]]*\]\s*|(?:bonus|encore|closer|overtime):\s+)/i, '').replace(/\*+$/, '').trim();
  return !t || /^\?+$/.test(t) ? UNKNOWN_SONG : t;
}
// These lists are typed on a phone during the sing, mostly in lowercase, with the writer after "by".
function typedFast(singer, song, credit) {
  const upper = (s) => s.replace(/(?<![\p{L}'’])\p{Ll}/gu, (x) => x.toUpperCase());
  const by = !credit && song.match(/^(.{3,}?),?\s+by\s+((?!(?:the|a|an|and|my|your|our)\b)[\p{L}.'’-]+ (?!and\b|the\b)[\p{L}.'’-]+)$/iu);
  const title = by ? by[1] : song;
  return { singer: upper(singer).replace(/\bAnd\b/g, 'and').replace(/^Auld Paint Trio$/, 'Auld Paint').replace(/(?:,|\s+and|\s*&)\s*(?:All|Everyone|Everybody)$/, ' and Everyone'), song: title.replace(/^\p{Ll}/u, (x) => x.toUpperCase()), credit: by ? upper(by[2]) : credit };
}
function cleanSinger(s) {
  const t = s.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s*\/\s*closer\b/i, '').replace(/\s+/g, ' ').trim().replace(/(\p{L}{3,})\.$/u, '$1');
  return /^(all|everyone|everybody|all concerned|(the )?(whole )?group|various|ensemble|assembled masses|(lots of )?folks|\?+)$/i.test(t) ? (t.startsWith('?') ? '' : 'Everyone') : t;
}
const isKnown = (name, known) => splitSingers(cleanSinger(name)).some((n) => known.has(n.toLowerCase()));

// "A. Halston", "B. Sam": letters used as numbers. One "A. Smith" is only an initial.
function lettered(text) {
  const at = text.split('\n').map((l) => l.trim().match(/^([A-Z])[.)]\s+\S/)?.[1].charCodeAt(0)).filter(Boolean);
  return at.length >= 5 && at.every((c, i) => !i || c > at[i - 1]);
}
function tidyLines(text) {
  const lines = [], letters = lettered(text);
  for (const raw of splitAftersing(text).split('\n')) {
    const l = raw.replace(/\s*\bSee less$/i, '').trim().replace(/^(?:\d{1,2}[.)](?:\s+(?=\S)|(?=\p{L}))|[•*●▪]\s*(?=\S))/u, '').replace(letters ? /^[A-Z][.)]\s+(?=\S)/ : /^$/, ''), prev = lines.at(-1) ?? '';
    if (!l) continue;
    // A credit that wrapped onto the next line.
    const open = (prev.match(/\(/g) ?? []).length - (prev.match(/\)/g) ?? []).length;
    if (open > 0 && prev.length > 40 && /^[^(]*\)/.test(l)) lines[lines.length - 1] = `${prev} ${l}`;
    else lines.push(l);
  }
  return lines;
}
const isCutOff = (lines) => /(…|\.\.\.)\s*see more$|^see more$/i.test(lines.at(-1) ?? '');

// Folk club posts give a featured singer's name with a colon, then only song titles until the next name or the break.
function featured(lines, known) {
  const FLOOR = /^floor singers?:?$/i;
  const isHead = (l) => /:$/.test(l) && words(l) <= 12 && !HEADING.test(l) && !NOTICE.test(l.slice(0, -1)) && splitSingers(l.slice(0, -1).replace(/\(.*?\)/g, '')).every((n) => /^\p{Lu}[\p{L}.'’-]*( \p{Lu}[\p{L}.'’-]*){1,4}$/u.test(n));
  const heads = lines.flatMap((l, i) => (isHead(l) && !FLOOR.test(l) && lines.slice(i + 1, i + 4).length === 3 && lines.slice(i + 1, i + 4).every((x) => !isHead(x) && !PAUSE.test(x)) ? [i] : []));
  if (!heads.length) return null;
  const top = lines.slice(0, heads[0]).findLastIndex((l) => HEADING.test(l)), first = top + 1;
  if (top < 0 && heads[0] > 0) return null;
  const items = [];
  let singer = '';
  for (let i = first; i < lines.length; i++) {
    const l = lines[i];
    if (PAUSE.test(l) || FLOOR.test(l)) singer = '';
    else if (heads.includes(i)) singer = l.slice(0, -1).replace(/\s*\((?:w\/|with)\s*([^)]*)\)/i, ' and $1');
    else if (singer) {
      const cut = asRow(l), [song, credit] = cut ? [cut.last[0], cut.last[1].replace(/^from /, '')] : splitCredit(l);
      items.push({ row: { singer: cleanSinger(singer), song: cleanSong(song), credit } });
    } else items.push(asRow(l) ?? asRow(l, 'colon') ?? asRow(l, 'comma', known) ?? { alone: l });
  }
  return { items, first, end: lines.length };
}

// "Steven J Lev⋯" becomes the one known singer it could be. Otherwise the gap stays visible.
function finish(singer, names) {
  if (!singer.includes(CUT)) return singer;
  const [start, end] = singer.toLowerCase().split(CUT).map((x) => x.trim());
  const could = start.length >= 5 ? names.filter((n) => n.startsWith(start) && n.endsWith(end)) : [];
  return could.length === 1 ? could[0].replace(/(^|[\s-])\p{Ll}/gu, (c) => c.toUpperCase()) : singer.replaceAll(CUT, '…');
}

// Reads one post, or returns null if it isn't a setlist. `known` holds singers' names in lowercase.
export function readPost(text, known = new Set()) {
  const lines = tidyLines(text), cutOff = isCutOff(lines);
  if (cutOff) lines[lines.length - 1] = lines.at(-1).replace(/\s*(…|\.\.\.)?\s*see more$/i, '');
  const club = featured(lines, known);
  const by = separator(lines, known), clipped = lines.filter((l) => l.includes(CUT));
  // In columns, a stray dash is only punctuation.
  const flags = lines.map((l) => by === 'gap' || by === 'hyphen' ? asRow(l, by, known) : (by === 'dash' ? null : asRow(l, 'dash') && /\s[–—-]+\s/.test(l) ? asRow(l, 'dash') : asRow(l, by, known)) ?? asRow(l, 'dash'));
  // Chat like "Thanks, folks! Corrections - tell me!" or "Great night—thanks all! See you soon" can touch the list, but isn't a row.
  const spaced = (l) => /\s[–—-]+\s/.test(l), closed = (l) => /\)\s*-/.test(l);
  const chatty = (l) => /[.!?]\s+\p{Lu}[^()]*$/u.test(l) && !closed(l) && !(by === 'comma' && words(l) <= 9);
  for (let i = flags.findLastIndex(Boolean); i >= 0 && flags[i] && chatty(lines[i]); i--) flags[i] = null;
  const mostlySpaced = by === 'dash' && lines.filter((l, i) => flags[i] && spaced(l)).length > flags.filter(Boolean).length * 0.8;
  for (let i = flags.findIndex(Boolean); i >= 0 && flags[i] && (chatty(lines[i]) || (mostlySpaced && !spaced(lines[i]) && !closed(lines[i]))); i++) flags[i] = null;

  // The list starts at the first row with another row right after it, and ends after three lines that aren't rows.
  let first = club ? club.first : flags.findIndex((f, i) => f && flags[i + 1]);
  // A numbered row above the first clear one belongs to the list too, even if its columns ran together.
  const numbered = new Set(by === 'gap' || by === 'hyphen' ? text.split('\n').filter((l) => /^\s*\d{1,2}[.)]\s*\p{L}/u.test(l)).map((l) => tidyLines(l)[0]) : []);
  if (by === 'gap') { while (first > 0 && numbered.has(lines[first - 1])) first--; }
  if (first < 0) return readPlain(lines, known, cutOff);
  // Rows without a dash at the top of the list, when they open with a name we know.
  const opens = (l) => words(l) <= 10 && !/[.!?:]$/.test(l) && !HEADING.test(l) && [...known].some((n) => n.includes(' ') && l.toLowerCase().startsWith(`${n} `));
  if (!club && by === 'dash') while (first > 0 && opens(lines[first - 1])) first--;
  let items = [], end = first;
  if (club) ({ items, end } = club);
  else for (let i = first, misses = 0; i < lines.length && misses < 3; i++) {
    if (flags[i]) { misses = 0; end = i + 1; } else if (!PAUSE.test(lines[i]) && !(by === 'dash' && opens(lines[i]))) misses++;
  }
  // In a numbered list, a line of chat between the halves has no number.
  const chat = (i) => numbered.size > 5 && !flags[i] && !numbered.has(lines[i]);
  if (!club) for (let i = first; i < end; i++) if (!PAUSE.test(lines[i]) && !chat(i)) items.push(flags[i] ?? { alone: lines[i] });
  const pairs = items.filter((x) => x.first);
  if (!club && pairs.length < 4) return readPlain(lines, known, cutOff);

  // Credits sit on the song's side, and singers are often people we already know.
  const count = (test) => pairs.filter(test).length;
  const songFirst = count((p) => /\)$/.test(p.last[0])) + 2 * count((p) => isKnown(p.last[1], known));
  const singerFirst = count((p) => /\)\.?$/.test(p.first[1])) + 2 * count((p) => isKnown(p.first[0], known));
  // First names alone aren't known, but people lead more than once in a night and songs don't come round twice.
  const long = (side) => pairs.reduce((t, p) => t + words(p.first[side]), 0) / pairs.length;
  const kinds = (side) => new Set(pairs.map((p) => p.first[side].toLowerCase())).size, repeats = by === 'hyphen' && (Math.abs(kinds(0) - kinds(1)) >= 2 || Math.max(long(0), long(1)) > 2 * Math.min(long(0), long(1)));
  const looksSwapped = repeats ? (Math.abs(kinds(0) - kinds(1)) >= 2 ? kinds(0) > kinds(1) : long(0) > long(1)) : songFirst > singerFirst, sure = repeats || !pairs.length || Math.abs(songFirst - singerFirst) >= 3;
  // Songs in the aftersing are often listed without a singer, and there may be a line of thanks before them.
  const later = club ? -1 : lines.findIndex((l, i) => i > first && isAftersing(l));
  if (later >= 0) {
    for (const x of items) if (x.alone && lines.indexOf(x.alone) > later) x.fine = looksLikeTitle(x.alone);
    for (let i = Math.max(end, later + 1); lines[i] && (flags[i] || looksLikeTitle(lines[i])); i++) { items.push(flags[i] ?? { alone: lines[i], fine: true }); end = i + 1; }
  }
  // Song-first lists often close with a song everyone sang, with no name after it.
  if (!club && looksSwapped && lines[end] && words(lines[end]) <= 8 && !/[.!?:]$/.test(lines[end])) items.push({ alone: lines[end++] });

  // A row whose separator is missing or different can still be read when it has a name we know on the right side.
  const names = [...known].filter((n) => n.includes(' ')).sort((x, y) => y.length - x.length);
  function rescue(line) {
    if (looksSwapped) {
      let at = line.length;
      for (;;) {
        const low = line.slice(0, at).toLowerCase(), n = names.find((x) => low.endsWith(x) && /[\s,=_:.)–—-]$/.test(low.slice(0, -x.length)));
        if (!n) break;
        at -= n.length;
        const more = line.slice(0, at).match(/\s*(?:,|&|\/|\band)\s*$/i);
        if (!more || !names.some((x) => line.slice(0, more.index).toLowerCase().endsWith(x))) break;
        at = more.index;
      }
      const song = line.slice(0, at).replace(/[\s,=_:.–—-]+$/, '');
      return at < line.length && song ? { last: [song, line.slice(at).trim()], first: [song, line.slice(at).trim()] } : null;
    }
    const same = (x) => x.toLowerCase().replaceAll('-', ' '), n = names.find((x) => same(line).startsWith(same(x)) && /^[\s,=_:.–—-]/.test(line.slice(x.length)));
    const song = n && line.slice(n.length).replace(/^[\s,=_:.–—-]+/, '');
    return song ? { first: [line.slice(0, n.length), song], last: [line.slice(0, n.length), song] } : null;
  }
  // "Steven J Levine The Man at the Nore - the full version": the name ran into the song, and the dash came later.
  if (!looksSwapped && by === 'dash') for (const p of items) {
    const n = p.first && names.find((x) => p.first[0].toLowerCase().startsWith(`${x} `)), rest = n && p.first[0].slice(n.length).trim();
    // Not when what follows is a second singer.
    if (rest && words(rest) >= 3 && !/^(and|&|with|w\/|et al|\(|\+|,)/i.test(rest) && !names.some((x) => rest.toLowerCase().startsWith(x))) p.first = [p.first[0].slice(0, n.length), `${rest} (${p.first[1]})`];
  }
  for (let i = 0; i < items.length; i++) if (items[i].alone) items[i] = rescue(items[i].alone) ?? items[i];

  const build = (swap) => items.map((p) => {
    if (p.row) return p.row;
    const [song, credit] = splitCredit((p.alone ?? (swap ? p.last[0] : p.first[1])).replaceAll(CUT, '…'));
    const singer = p.alone ? '' : swap ? p.last[1] : p.first[0];
    if (by === 'hyphen') return typedFast(cleanSinger(finish(singer, names)), cleanSong(song), credit);
    return { singer: cleanSinger(finish(singer, names)), song: cleanSong(song), credit };
  });
  const intro = lines.slice(0, first);
  if (PAUSE.test(intro.at(-1) ?? '')) intro.pop();
  if (HEADING.test(intro.at(-1) ?? '') && intro.at(-1).length < 160) intro.pop();
  return { intro: intro.join('\n\n'), alone: items.filter((x) => x.alone && !x.fine).map((x) => x.alone), after: lines.slice(end), looksSwapped, sure, guessed: false, build, cutOff, clipped };
}

// Reads lists with nothing between singer and song: "Tim Whiskey Johnny". Known full names help; otherwise the first word is the singer.
function readPlain(lines, known, cutOff) {
  const head = lines.slice(0, 5).findIndex((l) => /\b(sung|sang|set ?list)\b/i.test(l));
  if (head < 0) return null;
  const body = [];
  let end = head + 1;
  while (end < lines.length && words(lines[end]) <= 12 && !/[.!:]$/.test(lines[end])) { if (!PAUSE.test(lines[end])) body.push(lines[end]); end++; }
  if (body.length < 6) return null;
  const names = [...known].filter((n) => n.includes(' ')).sort((a, b) => b.length - a.length);
  const rows = body.map((line) => {
    let at = 0;
    for (;;) {
      const rest = line.slice(at), low = rest.toLowerCase();
      const name = names.find((n) => low.startsWith(`${n} `));
      at += name ? name.length : rest.match(/^\S+/)?.[0].length ?? 0;
      const more = line.slice(at).match(/^\s*(?:[+&]|and\b)\s*/i);
      if (!more) break;
      at += more[0].length;
    }
    const [song, credit] = splitCredit(line.slice(at).trim());
    return song ? { singer: cleanSinger(line.slice(0, at)), song: cleanSong(song), credit } : { singer: '', song: line, credit: '' };
  });
  return { intro: lines.slice(0, head).concat(lines[head].replace(/\s*[^.!?]*\b(sung|sang|set ?list)\b[^.!?]*:?$/i, '').trim() || []).join('\n\n'), alone: [], after: lines.slice(end), looksSwapped: false, sure: true, guessed: true, build: () => rows, cutOff, clipped: lines.filter((l) => l.includes(CUT)) };
}

// Works out which Monday a post is about, from its own words first, then from when it was posted.
export const singDate = (...args) => findDate(...args).date;
// `sure` is false when the post doesn't say, and the day it was posted leaves doubt.
function findDate(posted, intro, today = '9999') {
  const says = (date) => ({ date, sure: true });
  const day = posted.slice(0, 10), limit = day || today;
  const fits = (d) => d && d <= limit && (!day || Date.parse(day) - Date.parse(d) < 45 * DAY);
  // Without a year, use the latest one that fits, and the right weekday if there is one.
  const latest = (m, d, monday) => {
    for (let y = Number(limit.slice(0, 4)), n = 0; y < 9999 && n < 12; y--, n++) {
      const date = makeDate(y, m, d);
      if (date && date <= limit && (!monday || nthMonday(date))) return date;
    }
    return '';
  };
  const month = (s) => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
  for (const m of intro.matchAll(new RegExp(`(\\bmon(?:day)?,?\\s+)?\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, 'gi'))) {
    const date = m[4] ? makeDate(Number(m[4]), month(m[2]), Number(m[3])) : m[1] || day ? latest(month(m[2]), Number(m[3]), Boolean(m[1])) : '';
    if (fits(date)) return says(date);
  }
  for (const m of intro.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g)) {
    const date = m[3] ? makeDate(fullYear(m[3]), m[1] - 1, Number(m[2])) : day ? latest(m[1] - 1, Number(m[2]), true) : '';
    if (fits(date)) return says(date);
  }
  if (!day) {
    // "Merlins Rest Pub Sing, August 2026" is enough, because each pub has its own Monday.
    const m = intro.match(new RegExp(`\\b${MONTH}\\s+(\\d{4})\\b`, 'i')), at = venuesNamed(intro);
    if (!m || at.length !== 1) return { date: '', sure: false };
    const start = Date.UTC(Number(m[2]), month(m[1]), 1), back = (8 - new Date(start).getUTCDay()) % 7;
    return says(iso(start + (back + 7 * Object.keys(VENUES).indexOf(at[0])) * DAY));
  }
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(), ago = (n) => iso(Date.parse(day) - n * DAY);
  if (/\b(last|this|on) sunday\b/i.test(intro)) return says(ago(weekday || (/last sunday/i.test(intro) ? 7 : 0)));
  // Monday's sing is often posted after midnight, so "tonight" on a Tuesday still means Monday.
  if (weekday !== 1 && weekday !== 2 && /\b(tonight|this (afternoon|evening)|today)\b/i.test(intro)) return says(day);
  if (weekday === 0 && scheduled(day) === 'merlins-special' && day >= '2022-04') return { date: day, sure: false };
  let back = (weekday + 6) % 7;
  if (back === 0 && posted.length > 10 && posted.slice(11) < '19:00') back = 7; // Posted before that night's sing.
  return { date: ago(back), sure: back <= 2 || /last (night|monday)|yesterday/i.test(intro) };
}
export const nthMonday = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() === 1 ? Math.ceil(Number(date.slice(8)) / 7) : 0);

const VENUES = { 'west-end': /west end|\bat the local\b/i, dubliner: /dubliner|\bthe dub\b/i, merlins: /merlin/i, wabun: /wabun/i };
export const venuesNamed = (text) => Object.keys(VENUES).filter((k) => VENUES[k].test(text));

// Where a sing met depends on the year. From posts in the Merlin's Rest group:
//   to Feb 2020: 4th Mondays at Merlin's Rest, with some themed sings there on Sundays
//   Mar 2020 to mid-2021: everything on Zoom. After that, Zoom sings only when a post says so
//   from Jun 2021: 4th Mondays at Wabun. Apr 2022 to Aug 2023: Merlin's sings on Sundays
//   from Sep 2023: 3rd Mondays at Merlin's Rest. From 2025: 1st Mondays at the West End
function scheduled(date) {
  const nth = nthMonday(date), sunday = new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
  if (date >= '2020-03-16' && date <= '2021-06-20') return 'online';
  if (sunday) return date < '2023-09' ? 'merlins-special' : '';
  if (nth === 4) return date < '2020-03-16' ? 'merlins-fourth' : 'wabun';
  // At first, the Dubliner had 1st Mondays and Merlin's had 3rd. They moved to 2nd and 4th around January 2013.
  if (nth === 3) return date >= '2023-09' || date < '2013' ? 'merlins' : '';
  if (nth === 1) return date >= '2025' ? 'west-end' : date < '2013' ? 'dubliner' : '';
  return nth === 2 ? 'dubliner' : '';
}
function whichSing(date, text) {
  const usual = date ? scheduled(date) : '', named = venuesNamed(text);
  if (/\bfolk club\b/i.test(text)) return { slug: 'folk-club', usual: 'folk-club' };
  if (date >= '2020-03-16' && /\b(zoom\w*|virtual|online|internets?|on the screens)\b/i.test(text)) return { slug: 'online', usual: 'online' };
  if (named.length !== 1) return { slug: usual, usual };
  if (named[0] === 'merlins' && date) {
    if (/^merlins-/.test(usual)) return { slug: usual, usual };
    if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0) return { slug: 'merlins-special', usual: 'merlins-special' };
  }
  return { slug: named[0], usual };
}

export async function fingerprint(rows) {
  const plain = rows.map((r) => [songKey(r.singer), songKey(r.song)].sort().join('|')).join('\n');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// How much of the shorter list is also in the other, by song.
export function overlap(a, b) {
  const [x, y] = [a, b].map((rows) => new Set(rows.map((r) => songKey(r.song)).filter(Boolean)));
  const small = Math.min(x.size, y.size);
  return small ? [...x].filter((k) => y.has(k)).length / small : 0;
}

// Text that seems to be a setlist but couldn't be read, so it can be shown instead of silently dropped.
export const nearMiss = (text) => {
  const rows = text.split('\n').filter((l) => asRow(l)).length;
  return rows >= 3 || /who sang what|here['’]?s (who|what) (we )?sang/i.test(text) || (/see more$/i.test(text) && (rows >= 2 || /\b(what|who|songs?|list)\b.{0,40}\b(sung|sang)\b/i.test(text)));
};

// Singers from saved setlists, plus those in waiting posts whose layout is clear.
export function knownSingers(saved, posts) {
  const known = new Set(saved.map((n) => n.toLowerCase()));
  for (const p of posts) {
    const read = readPost(p.text);
    if (read?.sure && !read.guessed) for (const r of read.build(read.looksSwapped)) for (const n of splitSingers(r.singer)) known.add(n.toLowerCase());
  }
  return known;
}

const PARTICLES = /^(and|kids|family|friends?|crew|daughters?|sons?|wife|husband|co|de|van|von|der|den|la|le|du|da|di|o|of|the|ten|ter|y|bin|al)$/;
const oddName = (n) => n.split(' ').some((w) => /^\p{Ll}/u.test(w) && !PARTICLES.test(w));

// Adds what a herder needs to know to each waiting post.
export function assess(posts, { sings, setlists, singers, today }) {
  const known = knownSingers(singers, posts);
  const bySing = new Map(setlists.map((l) => [`${l.sing_id}|${l.date}`, l]));
  const out = posts.map((p) => {
    const read = readPost(p.text, known) ?? { intro: '', alone: [], after: [], build: () => [], sure: true, unreadable: true };
    const about = `${read.intro}\n${tidyLines(p.text).slice(0, 6).filter((l) => HEADING.test(l) || /\b(sung|sang)\b/i.test(l)).join('\n')}`;
    let { date, sure } = findDate(p.posted, about, today);
    const problems = [], notes = [], weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
    // Posts written after midnight sometimes give Tuesday's date.
    if (date && weekday(date) === 2 && !/folk club/i.test(about)) {
      date = iso(Date.parse(date) - DAY);
      problems.push('The post gives a Tuesday date, so this uses the Monday before. Check it.');
    }
    // A list posted a week or more late belongs to the last Monday its own sing met, not the Monday just before the post.
    const told = venuesNamed(about), whose = told.length === 1 ? told[0] : !told.length && /shanty/i.test(about) && scheduled(date) === 'merlins' ? 'dubliner' : '';
    const nth = { 'west-end': 1, dubliner: 2, merlins: 3 }[whose];
    if (p.posted && nth && date >= '2025' && nthMonday(date) && nthMonday(date) !== nth && !new RegExp(`${MONTH}\\s+\\d{1,2}(?!\\d)|\\d/\\d`, 'i').test(about)) {
      const back = [1, 2, 3].map((n) => iso(Date.parse(date) - 7 * n * DAY)).find((d) => nthMonday(d) === nth);
      if (back) { date = back; sure = true; problems.push('This goes by when that sing usually meets, because the post went up later. Check the date.'); }
    }
    const { slug, usual } = whichSing(date, about), sing = sings.find((x) => x.slug === slug), rows = read.build(read.looksSwapped);
    if (read.unreadable) problems.push('This post can’t be read as a setlist any more. Skip it, or paste it again.');
    if (!date) problems.push('No date found. Set it below.');
    else if (!sure) problems.push('The post doesn’t say which day this was. The date is a guess from when it was posted.');
    if (date && !sing) problems.push('It’s not clear which sing this was. Pick it below.');
    else if (date && usual && usual !== slug) problems.push(`The post says ${sing.venue}, but that day’s sing was usually ${sings.find((x) => x.slug === usual)?.label ?? sings.find((x) => x.slug === usual)?.venue ?? 'somewhere else'}.`);
    else if (date && sing && !usual && !sing.past && sing.nth_monday !== nthMonday(date)) problems.push(`The post mentions ${sing.venue}, but this wasn’t its usual Monday. Check the sing.`);
    if (slug === 'west-end' && date && date < '2025') problems.push('The West End sing started in 2025, so this is probably another sing.');
    if (/\b(line-?up|plan(s|ned)?|sign ?up)\b.{0,40}\bso far\b|we['’]?re going to (begin|sing|start)/i.test(p.text)) problems.push('This looks like a plan for a coming sing, not what was sung.');
    const lost = [...read.after, ...read.intro.split('\n\n')].filter((l) => l && words(l) <= 14 && !HEADING.test(l));
    if (lost.length >= 6) problems.push(`${lost.length} lines around the list weren’t read as songs. Check the original post.`);
    if (read.clipped?.length) problems.push(`${read.clipped.length === 1 ? 'One line was' : `${read.clipped.length} lines were`} cut off at the edge of the PDF. Copying this post from Facebook will fill them in.`);
    if (!read.sure) problems.push('It’s not clear which side is the singer. Check them.');
    if (read.guessed) problems.push('Nothing separates singers from songs here, so the split is a guess. Check each row.');
    if (read.alone.length) problems.push(`No singer given for: ${read.alone.slice(0, 3).join('; ')}${read.alone.length > 3 ? '; and more' : ''}.`);
    const odd = rows.flatMap((r) => splitSingers(r.singer)).filter(oddName);
    if (odd.length) problems.push(`Check the singer: ${odd.slice(0, 3).join('; ')}.`);
    if (read.cutOff) problems.push('The post was cut off at “See more”. Expand it on Facebook and import it again.');
    if (read.after.length) notes.push(`Left out, after the list: ${read.after.join(' ').slice(0, 200)}`);
    const full = [...new Set(rows.map((r) => r.singer))].filter((n) => n.includes(' ') && read.intro.includes(n));
    if (full.length) notes.push(`The intro gives full names: ${full.join(', ')}.`);
    const existing = sing && bySing.get(`${sing.id}|${date}`);
    if (existing) problems.push('There’s already a setlist for this night.');
    return { ...p, ...read, rows, date, sing, problems, notes, existing };
  });
  const nights = Map.groupBy(out.filter((p) => p.sing && p.date), (p) => `${p.sing.id}|${p.date}`);
  for (const group of nights.values()) if (group.length > 1) for (const p of group) p.problems.push('Another waiting post is for the same night.');
  return out;
}
