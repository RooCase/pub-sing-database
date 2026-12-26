import { PAUSE_NAMES, readSingers, joinSingers, splitSingers, songKey } from './setlist-text.js';

const $ = (id) => document.getElementById(id);
const { sing, setlist, rows: saved, singers, groups, songs, aliases } = JSON.parse($('data').textContent);
const keep = `live-${sing.slug}-${setlist.date}`, usual = new Map(singers.map(([name, ...list]) => [name.toLowerCase(), list])), credits = new Map(songs.map(([t, c]) => [t.toLowerCase(), c]));
const groupBook = new Map(groups.map((g) => [g.name.toLowerCase(), g.members])), known = new Map(singers.filter(([n]) => n.includes(' ')).map(([n]) => [n.toLowerCase(), n]));
const plain = (t) => t.normalize('NFKD').replace(/[\u0300-\u036f'’‘]/g, '').toLowerCase(), index = songs.map(([title, , times]) => ({ title, times, words: plain(title) })), names = [...singers.map(([n]) => n), ...groups.map((g) => g.name)].map((n) => ({ n, words: plain(n) }));
let rows = saved, editing = -1, breakNext = 0, unsaved = false, busy = false, stuck = false, timer;

// Every typed word has to start a word in the name or title.
const fits = (text, words) => words.every((w) => text.startsWith(w) || text.includes(` ${w}`) || text.includes(`-${w}`) || text.includes(`(${w}`));
const wordsOf = (t) => plain(t).split(/[\s,]+/).filter(Boolean);
// The name being typed, after the last "and" or comma.
const parts = () => { const m = $('who').value.match(/^(.*(?:,|&|\band\b)\s*)?(.*)$/i); return [m[1] ?? '', m[2]]; };
const whoNow = () => readSingers($('who').value.trim(), groupBook, known);
const chips = (box, items, act) => $(box).replaceChildren(...items.map((text) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', () => act(text)); return b; }));

function pickSingers() {
  const [before, now] = parts(), taken = whoNow().map((n) => n.toLowerCase()), words = wordsOf(now);
  if (known.has(now.trim().toLowerCase()) || groupBook.has(now.trim().toLowerCase())) return chips('who-picks', ['and…'], () => { $('who').value = `${$('who').value.trim()} and `; pickSingers(); $('who').focus(); });
  const list = names.filter((x) => !taken.includes(x.n.toLowerCase()) && (!words.length || fits(x.words, words))).slice(0, 8).map((x) => x.n);
  chips('who-picks', list, (n) => { $('who').value = before + n; pickSingers(); pickSongs(); $('what').focus({ preventScroll: true }); });
}
function pickSongs() {
  const theirs = [...new Set(whoNow().flatMap((n) => usual.get(n.toLowerCase()) ?? []))], typed = $('what').value.trim(), words = wordsOf(typed), sung = new Set(rows.map((r) => songKey(r.song)));
  const choose = (t) => { $('what').value = t; if (!$('credit').value) $('credit').value = credits.get(t.toLowerCase()) ?? ''; chips('what-picks', [], null); hint(); };
  if (!words.length) return chips('what-picks', theirs.filter((t) => t && !sung.has(songKey(t))).slice(0, 8), choose);
  if (index.some((s) => s.title === typed) || typed.length < 2) return chips('what-picks', [], null);
  const first = plain(typed), mine = new Set(theirs), score = (s) => (mine.has(s.title) ? 1000 : 0) + (s.words.replace(/^(the|an?) /, '').startsWith(first.replace(/^(the|an?) /, '')) ? 200 : 0) + Math.min(s.times, 100);
  chips('what-picks', index.filter((s) => fits(s.words, words)).sort((a, b) => score(b) - score(a)).slice(0, 8).map((s) => s.title), choose);
}
function hint() {
  const key = songKey($('what').value.trim()), before = key && rows.find((r, i) => i !== editing && songKey(r.song) === key), other = key && aliases.find((a) => a.key === key);
  $('hint').textContent = before ? `Already sung tonight${before.singer ? ` by ${before.singer}` : ''}.` : other ? `Another name for “${other.lead}”. It counts as that song.` : '';
}
function draw() {
  $('count').textContent = rows.length;
  $('doing').textContent = editing >= 0 ? `Change song ${editing + 1}` : `Song ${rows.length + 1}${['', ', after the break', ', starting the aftersing'][breakNext]}`;
  $('put').textContent = editing >= 0 ? 'Save change' : 'Add song'; $('cancel').hidden = editing < 0; $('pause').hidden = $('after').hidden = editing >= 0; $('pause').textContent = breakNext === 1 ? 'No break' : 'Break'; $('after').textContent = breakNext === 2 ? 'No aftersing' : 'Aftersing';
  const items = [];
  rows.forEach((r, i) => {
    if (r.after_break) { const li = document.createElement('li'); li.className = 'pause'; li.textContent = PAUSE_NAMES[r.after_break]; items.push(li); }
    const li = document.createElement('li'), title = document.createElement('strong'), who = document.createElement('span'), tools = document.createElement('div'); title.textContent = `${i + 1}. ${r.song || 'No title yet'}`; who.textContent = r.singer || 'No singer yet'; tools.className = 'tools';
    for (const [text, act] of [['Change', () => edit(i)], ['Remove', () => remove(i)]]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = text; b.setAttribute('aria-label', `${text} ${r.song || `song ${i + 1}`}`); b.addEventListener('click', act); tools.append(b); }
    li.append(title, who, tools); items.push(li);
  });
  $('list').replaceChildren(...items.reverse());
  $('finish').hidden = !setlist.id || !rows.length; if (setlist.id) $('finish').href = `/herd/preview/${setlist.id}`;
}
function clear() { editing = -1; for (const id of ['who', 'what', 'credit', 'comment']) $(id).value = ''; $('extra').open = false; pickSingers(); pickSongs(); hint(); draw(); }
function edit(i) { editing = i; const r = rows[i]; $('who').value = r.singer; $('what').value = r.song; $('credit').value = r.credit; $('comment').value = r.comment; $('extra').open = Boolean(r.comment); pickSingers(); pickSongs(); hint(); draw(); $('one').scrollIntoView(); }
function remove(i) {
  const [gone] = rows.splice(i, 1), next = rows[i], had = next?.after_break; if (gone.after_break && next && !had) next.after_break = gone.after_break;
  if (editing >= 0) clear();
  draw(); changed(); const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Put it back'; b.addEventListener('click', () => { if (next && rows.includes(next)) next.after_break = had; rows.splice(i, 0, gone); $('notice').replaceChildren(); draw(); changed(); }); $('notice').replaceChildren(`Removed ${gone.song || 'that song'}. `, b);
}

// The phone keeps its own copy until the server has it.
const say = (text, bad = false) => { $('state').textContent = text; $('state').classList.toggle('bad', bad); };
function changed() { unsaved = true; try { localStorage.setItem(keep, JSON.stringify({ version: setlist.version ?? 0, rows })); } catch {} save(); }
function stop(text, href, label) { stuck = true; const a = document.createElement('a'); a.href = href; a.textContent = label; a.target = '_blank'; $('notice').replaceChildren(`${text} `, a); say('Not saved. Everything is still on this phone.', true); }
const swap = (r, field, was, now) => { r[field] = field === 'song' ? now : joinSingers(splitSingers(r.singer).flatMap((n) => (n === was ? splitSingers(now) : [n]))); };
// A mistake that was corrected before is corrected again when it's saved. Say so, and let them keep what they typed.
const fixes = document.createElement('div'); fixes.setAttribute('role', 'status'); $('state').after(fixes);
function showFixed(fixed) {
  for (const { at, field, was, now } of fixed) {
    const r = rows[at], p = document.createElement('p'), b = document.createElement('button'); if (!r) continue; swap(r, field, was, now);
    b.type = 'button'; b.textContent = `Keep “${was}”`; b.addEventListener('click', () => { p.remove(); if (!rows.includes(r)) return; r.as_typed = was; swap(r, field, now, was); draw(); changed(); });
    p.append(`Changed “${was}” to “${now}”, because it was corrected before. `, b); fixes.append(p);
  }
}
async function save() {
  if (busy || stuck || !unsaved) return;
  busy = true; clearTimeout(timer); say('Saving…'); const sent = JSON.stringify(rows);
  try {
    const res = await fetch('/herd/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: setlist.id, version: setlist.version, singId: sing.id, title: setlist.title, date: setlist.date, intro: setlist.intro, live: true, rows: JSON.parse(sent) }), signal: AbortSignal.timeout(15000) });
    if (res.redirected || res.status === 401 || res.status === 403) return stop('You’ve been signed out. Sign in again in another tab, then reload this page.', '/login', 'Sign in');
    const { fixed = [], ...out } = await res.json();
    if (!res.ok) return stop(out.error, out.existing ? `/herd/edit/${out.existing}` : '/setlists', out.existing ? 'Open that setlist' : 'See all setlists');
    Object.assign(setlist, out);
    const same = JSON.stringify(rows) === sent; if (same) showFixed(fixed);
    if (same) { unsaved = false; localStorage.removeItem(keep); say(`Saved. ${rows.length} ${rows.length === 1 ? 'song' : 'songs'} in the draft.`); } else try { localStorage.setItem(keep, JSON.stringify({ version: setlist.version, rows })); } catch {}
    draw();
  } catch { say('No signal. Your songs are safe on this phone, and we’ll keep trying.', true); timer = setTimeout(save, 10000); return; } finally { busy = false; }
  if (unsaved) save();
}
addEventListener('online', save);
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });

$('one').addEventListener('submit', (e) => {
  e.preventDefault();
  const row = { singer: joinSingers(whoNow()), song: $('what').value.trim(), credit: $('credit').value.trim(), comment: $('comment').value.trim(), after_break: 0 };
  if (!row.song && !row.singer) return $('who').focus();
  if (editing >= 0) rows[editing] = { ...row, after_break: rows[editing].after_break }; else { row.after_break = rows.length ? breakNext : 0; breakNext = 0; rows.push(row); }
  $('notice').replaceChildren(); fixes.replaceChildren(); clear(); changed(); $('who').focus({ preventScroll: true }); $('one').scrollIntoView({ block: 'start' });
});
$('who').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('what').value) { e.preventDefault(); $('what').focus(); } });
$('who').addEventListener('input', () => { pickSingers(); pickSongs(); });
$('what').addEventListener('input', () => { pickSongs(); hint(); });
// A title typed out by hand gets its usual writer too.
$('what').addEventListener('change', () => { if (!$('credit').value) $('credit').value = credits.get($('what').value.trim().toLowerCase()) ?? ''; });
$('pause').addEventListener('click', () => { breakNext = breakNext === 1 ? 0 : 1; draw(); });
$('after').addEventListener('click', () => { breakNext = breakNext === 2 ? 0 : 2; draw(); });
$('cancel').addEventListener('click', clear);

let left = null; try { left = JSON.parse(localStorage.getItem(keep) ?? 'null'); } catch {}
// A save can land just as the page closes. Then the draft already has everything, and there's nothing to restore.
const alike = (a, b) => a.length === b.length && a.every((r, i) => songKey(r.song) === songKey(b[i].song) && r.singer.toLowerCase() === b[i].singer.toLowerCase() && r.comment === (b[i].comment ?? '') && (r.after_break || 0) === (b[i].after_break || 0));
if (left && alike(left.rows, saved)) { localStorage.removeItem(keep); left = null; }
if (left && left.version === (setlist.version ?? 0)) { rows = left.rows; clear(); changed(); } else {
  clear(); if (rows.length) say(`${rows.length} ${rows.length === 1 ? 'song' : 'songs'} in the draft so far.`);
  if (left) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Use the ones on this phone'; b.addEventListener('click', () => { rows = left.rows; $('notice').replaceChildren(); clear(); changed(); }); $('notice').append(`This phone has ${left.rows.length} songs that weren’t saved, and the draft has changed since. `, b); }
}
