import { PAUSE_NAMES, parseSetlist, readSingers, joinSingers, songKey } from './setlist-text.js';

const $ = (id) => document.getElementById(id);
const { sing, setlist, rows, songs, singers, groups, twins, aliases } = JSON.parse($('data').textContent);
const credits = new Map(songs.map((s) => [s.song.toLowerCase(), s.credit]));
const groupBook = new Map(groups.map((g) => [g.name.toLowerCase(), g.members]));
const known = new Map(singers.filter((s) => s.includes(' ')).map((s) => [s.toLowerCase(), s]));
let backupKey = setlist.id ? `setlist-${setlist.id}` : `setlist-new-${sing.slug}`;
let dirty = false;

// Move and remove buttons, shared by songs and the break.
function addTools(li, what) {
  const tools = document.createElement('div');
  tools.className = 'tools';
  const tool = (text, name, act) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', name);
    b.addEventListener('click', () => { act(); changed(); });
    tools.append(b);
    return b;
  };
  const up = tool('↑', `Move ${what} up`, () => { li.previousElementSibling?.before(li); up.focus(); });
  const down = tool('↓', `Move ${what} down`, () => { li.nextElementSibling?.after(li); down.focus(); });
  tool('Remove', `Remove ${what}`, () => { li.remove(); $('add').focus(); });
  li.append(tools);
}
function addBreak(kind = 1) {
  const li = document.createElement('li'), name = document.createElement('strong');
  li.className = 'pause'; name.textContent = PAUSE_NAMES[kind]; li.dataset.kind = kind;
  li.append(name);
  addTools(li, kind === 2 ? 'the aftersing' : 'the break');
  $('rows').append(li);
}

function addRow(row = {}, focus = false) {
  if (row.after_break) addBreak(row.after_break);
  const li = document.createElement('li');
  const field = (name, label, max, list) => {
    const wrap = document.createElement('label');
    wrap.className = name;
    const input = document.createElement('input');
    input.name = name; input.value = row[name] ?? ''; input.maxLength = max; input.autocomplete = 'off';
    if (list) input.setAttribute('list', list);
    wrap.append(label, input);
    return wrap;
  };
  // One box per singer. Typing "A and B", or a group's name, spreads over as many boxes as it needs.
  const who = document.createElement('div');
  who.className = 'who';
  const showSingers = (names) => who.replaceChildren(...(names.length ? names : ['']).map((n, i) => {
    const wrap = field('singer', i ? `Singer ${i + 1}` : 'Singer', 200, 'singers');
    wrap.firstElementChild.value = n;
    return wrap;
  }));
  const typed = () => [...who.querySelectorAll('input')].map((i) => i.value.trim());
  showSingers(readSingers(row.singer ?? '', groupBook, known));
  who.addEventListener('change', () => {
    const now = typed().filter(Boolean), names = readSingers(now.join(', '), groupBook, known);
    if (names.join('|') !== now.join('|')) { showSingers(names); changed(); }
  });
  const song = field('song', 'Song', 200, 'songs'), credit = field('credit', 'Credit', 300);
  const titleBox = song.firstElementChild, creditBox = credit.firstElementChild;
  titleBox.addEventListener('change', () => { if (!creditBox.value) creditBox.value = credits.get(titleBox.value.trim().toLowerCase()) ?? ''; });
  // Some titles belong to more than one song, so ask which.
  const which = document.createElement('div');
  which.className = 'which'; which.setAttribute('role', 'group');
  const ask = () => {
    const now = titleBox.value.trim(), pair = twins.find((t) => t.key === songKey(now)), full = twins.flatMap((t) => t.songs.map((s) => ({ ...s, t }))).find((s) => songKey(s.title) === songKey(now));
    // Switching from one to the other takes the first writer's name with it.
    if (full && (!creditBox.value.trim() || full.t.songs.some((s) => s !== full && s.writer !== full.writer && s.writer === creditBox.value.trim()))) creditBox.value = full.writer;
    which.hidden = !pair;
    // Another name for a song: say which, and offer its lead title.
    const other = !pair && aliases.find((a) => a.key === songKey(now));
    if (other) {
      which.hidden = false;
      if (which.dataset.key === `=${other.key}`) return;
      which.dataset.key = `=${other.key}`; which.setAttribute('aria-label', 'Another name');
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = `Use “${other.lead}”`;
      b.addEventListener('click', () => { titleBox.value = other.lead; if (!creditBox.value) creditBox.value = credits.get(other.lead.toLowerCase()) ?? ''; ask(); changed(); titleBox.focus(); });
      which.replaceChildren(`This is another name for “${other.lead}”, and counts as that song. `, b);
      return;
    }
    // Leaving the title box to press a button runs this too, so the buttons have to stay put.
    if (!pair || which.dataset.key === pair.key) return;
    which.dataset.key = pair.key;
    which.setAttribute('aria-label', `Which ${pair.title}?`);
    which.replaceChildren(`${pair.songs.length} songs are called “${pair.title}”. Who wrote this one?`, ...pair.songs.map((s) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = s.writer;
      b.addEventListener('click', () => { titleBox.value = s.title; creditBox.value = s.writer; ask(); changed(); titleBox.focus(); });
      return b;
    }));
  };
  titleBox.addEventListener('input', ask); titleBox.addEventListener('change', ask);
  ask();
  const comment = field('comment', 'Comment', 500);
  comment.hidden = !row.comment;
  const more = document.createElement('div');
  more.className = 'more';
  const link = (text, act) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'link'; b.textContent = text;
    b.addEventListener('click', act);
    more.append(b);
    return b;
  };
  link('Add another singer', () => { showSingers([...typed().filter(Boolean), '']); who.lastElementChild.firstElementChild.focus(); });
  const say = link('Add a comment', () => { comment.hidden = false; say.hidden = true; comment.firstElementChild.focus(); });
  say.hidden = !comment.hidden;
  li.append(who, song, credit, which, comment, more);
  addTools(li, 'this song');
  $('rows').append(li);
  if (focus) who.querySelector('input').focus();
}

const collect = () => ({
  singId: Number($('sing').value), title: $('title').value, date: $('date').value, intro: $('intro').value,
  rows: [...$('rows').children].filter((li) => !li.matches('.pause')).map((li) => ({
    after_break: li.previousElementSibling?.matches('.pause') ? Number(li.previousElementSibling.dataset.kind) : 0,
    singer: joinSingers([...li.querySelectorAll('[name=singer]')].map((i) => i.value.trim()).filter(Boolean)),
    ...Object.fromEntries(['song', 'credit', 'comment'].map((n) => [n, li.querySelector(`[name=${n}]`).value])), ...(li.dataset.typed && { as_typed: li.dataset.typed }),
  })),
});
function fill(d) {
  if (d.singId) $('sing').value = d.singId;
  $('title').value = d.title; $('date').value = d.date; $('intro').value = d.intro;
  $('rows').replaceChildren();
  d.rows.forEach((r) => addRow(r));
  if (!d.rows.length) addRow();
}

// Every change is kept on this device until it's saved, in case the pub's signal drops.
function changed() {
  dirty = true;
  $('state').textContent = 'Not saved yet';
  try { localStorage.setItem(backupKey, JSON.stringify({ version: setlist.version, ...collect() })); } catch {}
}
function notice(text, link) {
  $('notice').replaceChildren(text);
  if (link) { const a = document.createElement('a'); a.href = link.href; a.textContent = link.text; if (link.newTab) a.target = '_blank'; $('notice').append(' ', a); }
  $('notice').scrollIntoView({ block: 'nearest' });
}

// Puts one title or name in place of another on a song's row. The title box also rechecks which song it is.
function swap(li, field, was, now) {
  const box = [...li.querySelectorAll(`[name=${field}]`)].find((i) => i.value.trim() === was);
  if (box) { box.value = now; box.dispatchEvent(new Event('input')); }
  return box;
}
// Mistakes that were corrected before get corrected again when they're saved. Say so, and let them keep what they typed.
function showFixed(fixed, lis) {
  const box = document.createElement('div');
  for (const { at, field, was, now } of fixed) {
    if (!lis[at]?.isConnected || !swap(lis[at], field, was, now)) continue;
    const p = document.createElement('p'), b = document.createElement('button');
    b.type = 'button'; b.textContent = `Keep “${was}”`;
    b.addEventListener('click', () => { p.remove(); lis[at].dataset.typed = was; if (swap(lis[at], field, now, was)) { changed(); save(); } });
    p.append(`Changed “${was}” to “${now}”, because it was corrected before. `, b); box.append(p);
  }
  if (box.childElementCount) { $('notice').replaceChildren(box); $('notice').scrollIntoView({ block: 'nearest' }); }
}

let saving = false;
async function save() {
  if (saving || !$('editor').reportValidity()) return false;
  saving = true;
  $('state').textContent = 'Saving…';
  const before = JSON.stringify(collect()), lis = [...$('rows').children].filter((li) => !li.matches('.pause'));
  try {
    const res = await fetch('/herd/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: setlist.id, version: setlist.version, ...JSON.parse(before) }),
    });
    const { fixed = [], ...out } = await res.json();
    if (!res.ok) {
      $('state').textContent = 'Not saved';
      notice(out.error, out.existing && { href: `/herd/edit/${out.existing}`, text: 'Open that setlist', newTab: true });
      return false;
    }
    localStorage.removeItem(backupKey);
    if (!setlist.id) { history.replaceState(null, '', `/herd/edit/${out.id}`); backupKey = `setlist-${out.id}`; }
    Object.assign(setlist, out);
    $('notice').replaceChildren();
    const same = JSON.stringify(collect()) === before;
    showFixed(fixed, lis);
    if (!same) { changed(); return false; }
    dirty = false;
    $('state').textContent = 'Saved';
    // Stay here when something was corrected, so they see it.
    return !fixed.length;
  } catch {
    $('state').textContent = 'Not saved';
    notice('Couldn’t reach the server. Your changes are kept on this device, so you can try again when you have signal.');
    return false;
  } finally { saving = false; }
}

fill({ ...setlist, singId: sing.id, rows });
const backup = JSON.parse(localStorage.getItem(backupKey) ?? 'null');
if (backup) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = 'Restore them';
  b.addEventListener('click', () => { fill(backup); setlist.version = backup.version; changed(); $('notice').replaceChildren(); });
  $('notice').append('This device has changes that weren’t saved. ', b);
}

$('editor').addEventListener('input', (e) => { if (e.target.id !== 'pasted') changed(); });
$('editor').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  if (e.target.closest('li') === $('rows').lastElementChild && e.target.closest('li')) { addRow({}, true); changed(); }
});
$('add').addEventListener('click', () => { addRow({}, true); changed(); });
$('pause').addEventListener('click', () => { addBreak(); addRow({}, true); changed(); });
$('after').addEventListener('click', () => { addBreak(2); addRow({}, true); changed(); });
$('split').addEventListener('click', () => {
  const { rows: found, unread } = parseSetlist($('pasted').value);
  if (found.length) {
    for (const li of [...$('rows').children]) if (!li.matches('.pause') && [...li.querySelectorAll('input')].every((i) => !i.value.trim())) li.remove();
    found.forEach((r) => addRow(r));
    changed();
  }
  $('pasted').value = unread.join('\n');
  $('paste-result').textContent = `Added ${found.length} ${found.length === 1 ? 'song' : 'songs'}.` +
    (unread.length ? ` ${unread.length === 1 ? 'One line' : `${unread.length} lines`} couldn’t be read and ${unread.length === 1 ? 'is' : 'are'} still in the box.` : '');
});
$('save').addEventListener('click', save);
$('editor').addEventListener('submit', async (e) => { e.preventDefault(); if (await save()) location.href = `/herd/preview/${setlist.id}`; });
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
