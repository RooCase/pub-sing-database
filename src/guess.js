// Guesses who a first name on an old list belongs to, from what each person sings, where and when.
import { memo } from './memo.js';
import { isPerson, splitSingers } from './names.js';

const NICKNAMES = ['robert rob bob bobby', 'richard rich rick dick', 'steven stephen steve', 'michael mike mick', 'james jim jimmy', 'david dave', 'gabriel gabe', 'nathaniel nathan nat nate natan', 'timothy tim', 'daniel dan danny',
  'samuel sam samantha', 'jonathan jon jonathon', 'john jon johnny', 'alexander alex alec', 'elizabeth liz beth betsy', 'katherine kate katie kathy kath', 'wallis wally wallace', 'matthew matt', 'mattie matt', 'thomas tom tommy', 'william will bill billy',
  'christopher chris', 'christine chris', 'patrick pat', 'patricia pat patty', 'benjamin ben', 'donald don', 'jeffrey jeff', 'nicholas nick', 'andrew andy drew', 'anthony tony', 'rebecca becky', 'jessica jess', 'clifford cliff', 'theodore theo ted', 'kenneth ken', 'martin marty',
  'deborah deb debbie', 'susan sue', 'charles charlie chuck', 'peter pete', 'joseph joe', 'eric erik', 'steven steve', 'maggie margaret', 'lawrence larry', 'gregory greg', 'laurence larry', 'ronald ron', 'russell russ', 'emily em', 'jennifer jen jenny'].map((l) => l.split(' '));
const nicknames = memo((first) => NICKNAMES.filter((n) => n.includes(first)));
const norm = memo((s) => s.toLowerCase().replace(/’/g, "'").replace(/\./g, '').trim());
const parts = memo((name) => norm(name).split(/\s+/));

// "John" and "John W" are short. "John Wiens" isn't.
export const isShort = (name) => { const w = parts(name); return isPerson(name) && (w.length === 1 || (w.length === 2 && w[1].replace(/\W/g, '').length === 1)); };
// 1 for the same first name, less for a nickname, 0 when it can't be them.
export function fits(short, full) {
  const s = parts(short), f = parts(full);
  if (f.length < 2 || (s[1] && !f.at(-1).startsWith(s[1]) && !(f.length > 2 && f[1].startsWith(s[1])))) return 0;
  if (s[0] === f[0] || s[0] === f[0].split('-')[0]) return 1;
  return nicknames(s[0]).some((n) => n.includes(f[0])) ? 0.3 : 0;
}

const PULL = 15; // How many songs someone needs before their own favorites outweigh what everyone sings.
const STRANGER = 0.6; // How likely it is to be someone who isn't on record by full name.

// Rows are every line on every setlist: { id, setlist_id, singer, song_key, date, venue }.
export function reader(rows) {
  const people = new Map(), songs = new Map(), total = rows.length, nights = new Map();
  const when = new Map(rows.map((r) => [r.date, 0])); for (const d of when.keys()) when.set(d, Date.parse(d) / 86_400_000);
  const day = new Map(rows.map((r) => [r, when.get(r.date)]));
  for (const r of rows) {
    if (r.song_key) songs.set(r.song_key, (songs.get(r.song_key) ?? 0) + 1);
    for (const name of splitSingers(r.singer)) if (isPerson(name)) {
      const key = norm(name); let night = nights.get(r.setlist_id); if (!night) nights.set(r.setlist_id, night = new Map());
      night.set(key, [...(night.get(key) ?? []), r]);
      if (!isShort(name)) { let p = people.get(key); if (!p) people.set(key, p = { name, sang: [], songs: new Map() }); p.sang.push({ id: r.setlist_id, day: day.get(r), venue: r.venue }); if (r.song_key) p.songs.set(r.song_key, [...(p.songs.get(r.song_key) ?? []), r]); }
    }
  }
  const byFirst = new Map(), given = new Map();
  // Filed by first name, and by "Bonnie" for "Bonnie-Jean", so only people a short name could fit are looked at.
  [...people.values()].forEach((p, at) => { const first = parts(p.name)[0]; for (const f of new Set([first, first.split('-')[0]])) given.set(f, [...(given.get(f) ?? []), [at, p]]); });
  const near = (first) => [...new Map([first, ...nicknames(first).flat()].flatMap((f) => given.get(f) ?? []))].sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  const candidates = (short) => { const k = norm(short); if (!byFirst.has(k)) byFirst.set(k, near(parts(short)[0]).map((p) => ({ p, fit: fits(short, p.name) })).filter((x) => x.fit)); return byFirst.get(k); };

  // `lines` are what that name sang that night. `hide` leaves one person's own entry out, for testing.
  function guess(short, lines, hide) {
    const { setlist_id: id, date, venue } = lines[0], keys = lines.map((l) => l.song_key).filter(Boolean), today = when.get(date);
    const common = (k) => ((songs.get(k) ?? 0) + 0.5) / total;
    const found = candidates(short).map(({ p, fit }) => {
      let near = 0, other = 0; const around = new Set();
      for (const r of p.sang) if (r.id !== id) { const d = Math.abs(r.day - today); other++; if (d < 2500) near += Math.exp(-d / 250) * (r.venue === venue ? 1 : 0.4); if (d <= 366) around.add(r.id); }
      let score = Math.log(fit * (near + 0.03));
      for (const k of keys) score += Math.log(((p.songs.get(k) ?? []).filter((r) => r.setlist_id !== id).length + PULL * common(k)) / (other + PULL)) - Math.log(common(k));
      const listed = p !== hide && nights.get(id).has(norm(p.name));
      if (listed) score += Math.log(0.03);
      return { name: p.name, score, listed, nights: around.size, sung: keys.map((k) => (p.songs.get(k) ?? []).filter((r) => r.setlist_id !== id).length) };
    });
    const sum = found.reduce((t, x) => t + Math.exp(x.score), STRANGER);
    return found.map((x) => ({ ...x, chance: Math.exp(x.score) / sum })).sort((a, b) => b.chance - a.chance);
  }
  return { people, nights, candidates, guess };
}
