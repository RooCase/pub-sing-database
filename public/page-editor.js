// Edits Home, About and Contact right on the page. The server checks and cleans everything again when it's saved.
const { page, base, path, tones, shapes, spaces, boxes } = JSON.parse(document.getElementById('page-data').textContent);
const sections = document.getElementById('sections'), hero = document.querySelector('.over');
const $$ = (q, from = document) => [...from.querySelectorAll(q)];
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, run, label) => { const b = make('button', { type: 'button', textContent: text, onclick: run }); if (label) { b.setAttribute('aria-label', label); b.title = label; } return b; };
const fresh = (type) => document.querySelector(`template[data-new=${type}]`).content.firstElementChild;
document.body.classList.add('editing');

// The lists inside sections whose items can be dragged, and what one item is called
const LISTS = { where: ['.where', 'place'], faq: ['.faq', 'question'], tiles: ['.tiles', 'tile'] };
const EXTRAS = '.mini, .adder, .insert, .sizer';
const pick = (label, options, value, run) => { const s = make('select', { onchange: () => { run(s.value); changed(); } }, ...Object.entries(options).map(([v, textContent]) => make('option', { value: v, textContent, selected: v === (value ?? '') }))); s.setAttribute('aria-label', label); s.title = label; return s; };
const roomy = () => matchMedia('(min-width: 50rem)').matches; // Side-by-side layouts only exist on wider screens.

// The bar along the bottom
let dirty = false, busy = false, spot = null;
const status = make('p', { className: 'say' }); status.setAttribute('role', 'status');
function say(text, bad = false) { status.textContent = text; status.classList.toggle('error', bad); }
const run = (command) => () => { document.execCommand(command); typed(); };
const tool = (text, act, label) => { const b = button(text, act, label); b.onmousedown = (e) => e.preventDefault(); return b; };
const styles = make('select', {}, ...[['p', 'Text'], ['h2', 'Heading'], ['h3', 'Small heading'], ['h1', 'Page title']].map(([value, textContent]) => make('option', { value, textContent })));
styles.setAttribute('aria-label', 'Text style');
styles.onchange = () => { if (!back()) return; const side = sideOf(chosenBlocks()[0]); document.execCommand('formatBlock', false, styles.value); chosenBlocks().forEach((b) => setSide(b, side)); typed(); };
// Left, center or right, for the paragraphs and headings the cursor is in
const sides = make('select', {}, ...[['', 'Left'], ['center', 'Center'], ['right', 'Right']].map(([value, textContent]) => make('option', { value, textContent })));
sides.setAttribute('aria-label', 'Line up text'); sides.title = 'Line up text';
const sideOf = (b) => (b?.classList.contains('center') ? 'center' : b?.classList.contains('right') ? 'right' : '');
function setSide(b, side) { b.classList.remove('center', 'right'); if (side) b.classList.add(side); else if (!b.classList.length) b.removeAttribute('class'); }
function chosenBlocks() { const s = getSelection(), e = s.rangeCount && holder(s.anchorNode); if (!e) return []; const r = s.getRangeAt(0); return $$('p, h1, h2, h3', e).filter((b) => r.intersectsNode(b)); }
sides.onchange = () => { if (!back()) return say('Click in some text first.', true); const list = chosenBlocks(); if (!list.length) return say('Lists stay on the left.', true); list.forEach((b) => setSide(b, sides.value)); changed(); };
const undoButton = tool('Undo', () => step(-1)), redoButton = tool('Redo', () => step(1));
const save = button('Save', store), bar = make('div', { className: 'editbar' }, make('div', { className: 'formats' }, styles, sides, tool('Bold', run('bold')), tool('Italic', run('italic')), tool('Link', askLink), tool('List', run('insertUnorderedList'), 'Bulleted list'), tool('1. 2. 3.', run('insertOrderedList'), 'Numbered list')), undoButton, redoButton, make('span', { className: 'gap' }), button('Cancel', () => { location.href = path; }), save, status);
bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Editing'); save.className = 'primary';
document.body.append(bar);
try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch { /* Older browsers use their own. */ }

const holder = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('[data-rich]');
document.addEventListener('selectionchange', () => {
  const s = getSelection(); if (!s.rangeCount || !holder(s.anchorNode)) return;
  spot = s.getRangeAt(0).cloneRange();
  const b = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('p,h1,h2,h3'); if (b && document.activeElement !== styles) { styles.value = b.tagName.toLowerCase(); sides.value = sideOf(b); }
});
function back() { if (!spot || !document.contains(spot.startContainer)) return false; holder(spot.startContainer)?.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(spot); return true; }

// Undo and redo cover everything: the page is copied after each change, and an earlier copy put back.
const bare = (e) => { const c = e.cloneNode(true); $$(EXTRAS, c).forEach((x) => x.remove()); $$('[contenteditable]', c).forEach((x) => x.removeAttribute('contenteditable')); [c, ...$$('.chosen, .dragged, .picked, .placing', c)].forEach((x) => x.classList.remove('chosen', 'dragged', 'picked', 'placing')); return c; };
const heroParts = () => (hero ? $$('[data-plain], img[data-photo]', hero) : []);
const copy = () => ({ sections: [...sections.children].map(bare), hero: heroParts().map(bare), look: hero?.className });
let past = [], at = 0, waiting = 0;
const settle = () => { undoButton.disabled = at === 0 && !waiting; redoButton.disabled = at === past.length - 1; };
function keep() { clearTimeout(waiting); waiting = 0; past = [...past.slice(0, at + 1), copy()].slice(-60); at = past.length - 1; settle(); }
const changed = () => { dirty = true; say(''); keep(); };
function typed() { dirty = true; if (status.textContent) say(''); clearTimeout(waiting); waiting = setTimeout(keep, 500); settle(); }
function step(by) {
  if (waiting) keep();
  if (!past[at + by]) return;
  at += by; const y = scrollY, was = past[at];
  sections.replaceChildren(...was.sections.map((s) => s.cloneNode(true))); [...sections.children].forEach(controls);
  heroParts().forEach((e, i) => e.replaceWith(was.hero[i].cloneNode(true))); if (hero) { hero.className = was.look; ready(hero); for (const s of $$('select[data-pre]', hero)) s.value = [...s.options].find((o) => o.value && hero.classList.contains(s.dataset.pre + o.value))?.value ?? ''; }
  spot = null; dirty = true; scrollTo(0, y); settle(); say(by < 0 ? 'Undone.' : 'Redone.');
}
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.closest?.('dialog')) return;
  const k = e.key.toLowerCase();
  if (k === 'z' || k === 'y') { e.preventDefault(); step(k === 'y' || e.shiftKey ? 1 : -1); }
  if (k === 's') { e.preventDefault(); store(); }
});

// Small windows for links, descriptions and videos
function ask(title, fields) {
  return new Promise((done) => {
    const form = make('form', { method: 'dialog' }, make('h2', { textContent: title })), box = make('dialog', { className: 'ask' }, form), inputs = {};
    for (const [name, label, value, type, help] of fields) {
      const i = make('input', { type: type ?? 'text', id: `ask-${name}` }); if (type === 'checkbox') i.checked = Boolean(value); else i.value = value ?? '';
      const l = make('label', { htmlFor: i.id }); if (type === 'checkbox') { l.className = 'check'; l.append(i, ` ${label}`); form.append(l); } else { l.textContent = label; form.append(l, i); }
      if (help) form.append(make('p', { className: 'help', textContent: help })); inputs[name] = i;
    }
    form.append(make('div', { className: 'actions' }, make('button', { className: 'primary', value: 'ok', textContent: 'OK' }), make('button', { value: 'no', formNoValidate: true, textContent: 'Cancel' })));
    box.onclose = () => { const ok = box.returnValue === 'ok'; box.remove(); done(ok ? Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.type === 'checkbox' ? i.checked : i.value.trim()])) : null); };
    document.body.append(box); box.showModal();
  });
}
async function askLink() {
  if (!back()) return say('Click in some text first.', true);
  const old = getSelection().anchorNode?.parentElement?.closest('a'), text = String(getSelection());
  const got = await ask(old ? 'Change this link' : 'Add a link', [['text', 'Words to show', old ? old.textContent : text], ['href', 'Goes to', old?.getAttribute('href'), 'text', 'A web address, an email address, or a page here such as /songs. Leave it empty to take the link away.'], ['button', 'Show it as a button', old?.classList.contains('button'), 'checkbox']]);
  if (!got || !back()) return;
  let href = got.href; if (/^[^\s@/:]+@[^\s@/]+\.\w+$/.test(href)) href = `mailto:${href}`; else if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(href)) href = `https://${href}`;
  if (href && !/^(https?:|mailto:|tel:|\/|#)/i.test(href)) return say('That link couldn’t be read. Copy it from your browser’s address bar.', true);
  if (old) { if (!href) old.replaceWith(...old.childNodes); else { old.setAttribute('href', href); if (got.text !== old.textContent) old.textContent = got.text || href; old.className = got.button ? (old.classList.contains('primary') ? 'button primary' : 'button') : ''; } }
  else if (href) { const a = make('a', { textContent: got.text || got.href, className: got.button ? 'button' : '' }); a.setAttribute('href', href); const s = getSelection(), r = s.getRangeAt(0); r.deleteContents(); r.insertNode(a); r.setStartAfter(a); r.collapse(true); s.removeAllRanges(); s.addRange(r); }
  changed();
}

// Photos are shrunk here first, which also drops the location a phone saves in them.
async function pickPhoto() {
  const input = make('input', { type: 'file', accept: 'image/*' });
  const file = await new Promise((done) => { input.onchange = () => done(input.files[0]); input.oncancel = () => done(null); input.click(); });
  if (!file) return null;
  say('Adding the photo…');
  try {
    const url = URL.createObjectURL(file), img = make('img', { src: url }); await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = make('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    const as = (type) => new Promise((done) => c.toBlob(done, type, 0.82)); let blob = await as('image/webp'); if (blob?.type !== 'image/webp') blob = await as('image/jpeg');
    const res = await fetch(`/herd/pages/photo?w=${c.width}&h=${c.height}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob }); const got = res.redirected ? {} : await res.json();
    if (!got.src) throw new Error(got.error);
    say(''); return { src: got.src, width: c.width, height: c.height };
  } catch (e) { say(e.message && !/decode|fetch|JSON/i.test(e.message) ? e.message : 'That photo couldn’t be added. Try a JPG or PNG, and check you’re still signed in.', true); return null; }
}
function show(img, p) { img.removeAttribute('srcset'); img.removeAttribute('sizes'); img.src = `/photo/${p.src.slice(1)}`; img.width = p.width; img.height = p.height; img.dataset.photo = p.src; img.dataset.shape ??= ''; img.dataset.focus = '50 50'; dress(img); }
function dress(img) { const s = shapes[img.dataset.shape]; img.style.aspectRatio = s ?? ''; img.style.maxHeight = s ? 'none' : ''; const f = img.dataset.focus.split(' '); img.style.objectPosition = f.join() === '50,50' ? '' : `${f[0]}% ${f[1]}%`; }
// Shape, and which part of the photo stays in view
function crop(img, shaped = true) {
  const was = [img.dataset.shape, img.dataset.focus], look = make('img', { src: img.currentSrc || img.src, alt: '' }), box = make('dialog', { className: 'ask' }), f = img.dataset.focus.split(' ');
  const r = img.getBoundingClientRect(), shape = make('select', { id: 'crop-shape' }, ...[['', 'Original'], ['square', 'Square'], ['classic', 'Classic (3 by 2)'], ['wide', 'Wide (16 by 9)'], ['tall', 'Tall (3 by 4)']].map(([value, textContent]) => make('option', { value, textContent, selected: value === was[0] })));
  const across = make('input', { type: 'range', id: 'crop-x', min: 0, max: 100, value: f[0] }), down = make('input', { type: 'range', id: 'crop-y', min: 0, max: 100, value: f[1] });
  const label = (text, e) => make('label', { htmlFor: e.id, textContent: text });
  const draw = () => { img.dataset.shape = shape.value; img.dataset.focus = `${across.value} ${down.value}`; dress(img); look.style.objectPosition = `${across.value}% ${down.value}%`; look.style.aspectRatio = shapes[shape.value] ?? (shaped && !img.closest('.tiles') ? '' : `${Math.round(r.width)} / ${Math.max(1, Math.round(r.height))}`); };
  shape.onchange = across.oninput = down.oninput = draw;
  const end = (ok) => { box.close(); box.remove(); if (!ok) { [img.dataset.shape, img.dataset.focus] = was; dress(img); } else if (was.join() !== [img.dataset.shape, img.dataset.focus].join()) changed(); };
  box.oncancel = (e) => { e.preventDefault(); end(false); };
  box.append(make('h2', { textContent: 'Crop this photo' }), make('div', { className: 'croplook' }, look), ...(shaped ? [label('Shape', shape), shape] : []), label('Left to right', across), across, label('Top to bottom', down), down, make('p', { className: 'help', textContent: 'The sliders pick which part stays in view when the photo is cropped.' }), make('div', { className: 'actions' }, Object.assign(button('OK', () => end(true)), { className: 'primary' }), button('Cancel', () => end(false))));
  document.body.append(box); draw(); box.showModal();
}
async function describe(img) { const got = await ask('Describe this photo', [['alt', 'What it shows', img.alt, 'text', 'For people who can’t see it. One short sentence is plenty.']]); if (got && got.alt !== img.alt) { img.alt = got.alt; changed(); } }
async function swapPhoto(img) { const p = await pickPhoto(); if (p) { show(img, p); changed(); await describe(img); } }
async function newPhoto() { const p = await pickPhoto(); if (!p) return null; const img = make('img', { alt: '' }); show(img, p); return make('div', { className: 'pic' }, img); }
async function newVideo(old) {
  const got = await ask('Show a YouTube video', [['url', 'YouTube link', old ? `https://youtu.be/${old}` : '']]); if (!got) return null;
  const id = got.url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})(?![\w-])/)?.[1]; if (!id) { say('That doesn’t look like a YouTube video link.', true); return null; }
  const v = make('div', { className: 'video' }, make('iframe', { src: `https://www.youtube-nocookie.com/embed/${id}`, title: 'YouTube video', referrerPolicy: 'strict-origin-when-cross-origin' })); v.dataset.video = id; return v;
}

// Typing
function plainOnly(e) {
  e.contentEditable = 'true';
  e.onkeydown = (k) => { if (k.key === 'Enter') k.preventDefault(); };
  e.onpaste = (p) => { p.preventDefault(); document.execCommand('insertText', false, p.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); };
  e.ondrop = (d) => d.preventDefault();
}
function richText(e) {
  e.contentEditable = 'true'; e.ondrop = (d) => d.preventDefault();
  e.onpaste = (p) => { // Pasted text arrives without the look of wherever it came from.
    p.preventDefault(); const parts = p.clipboardData.getData('text/plain').split(/\r?\n\s*\r?\n|\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) return document.execCommand('insertText', false, parts[0] ?? '');
    document.execCommand('insertHTML', false, parts.map((x) => make('p', { textContent: x }).outerHTML).join(''));
    // Paragraphs pasted over a heading shouldn't look like one.
    $$('h1, h2, h3', e).filter((h) => h.querySelector('p')).forEach((h) => h.replaceWith(...h.childNodes));
    typed();
  };
}
const ready = (from) => { $$('[data-plain]', from).forEach(plainOnly); $$('[data-rich]', from).forEach(richText); };
document.addEventListener('input', (e) => { if (e.target.isContentEditable) typed(); });
// Typing in two places is two steps to undo.
document.addEventListener('focusout', () => { if (waiting) keep(); });
document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && !a.closest('.editbar') && (a.isContentEditable || a.closest('.over'))) e.preventDefault(); });

// Dragging. It uses pointer events, so a finger works as well as a mouse. `aim` finds where a drop would land: { mark: [left, top, width, height], drop }.
const mark = make('div', { className: 'mark', hidden: true }); document.body.append(mark);
function handle(item, name, aim, nudge) {
  const h = make('button', { type: 'button', className: 'grip', textContent: '⠿' }); h.title = 'Drag to move, or use the arrow keys'; h.setAttribute('aria-label', `Move this ${name}. Drag it, or use the arrow keys.`);
  h.onkeydown = (e) => { const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (!by) return; e.preventDefault(); if (nudge(by)) { changed(); h.focus(); item.scrollIntoView({ block: 'nearest' }); } };
  h.onpointerdown = (e) => {
    if (e.button) return;
    e.preventDefault(); h.focus({ preventScroll: true }); h.setPointerCapture(e.pointerId);
    let x = e.clientX, y = e.clientY, target = null, frame = 0; const from = [x, y]; let going = false;
    const look = () => {
      target = aim(x, y); mark.hidden = !target;
      if (target) { const [l, t, w, k] = target.mark; Object.assign(mark.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${k}px` }); }
    };
    const crawl = () => { // Scrolls when held near the top or bottom.
      const low = bar.getBoundingClientRect().top, d = y < 70 ? y - 70 : y > low - 70 ? y - low + 70 : 0; if (d) { scrollBy(0, Math.max(-22, Math.min(22, d / 3))); look(); }
      frame = requestAnimationFrame(crawl);
    };
    const stop = (drop) => {
      cancelAnimationFrame(frame); h.onpointermove = h.onpointerup = h.onpointercancel = null; removeEventListener('keydown', esc, true); mark.hidden = true; item.classList.remove('dragged'); document.body.classList.remove('dragging');
      if (drop && going && target && target.drop() !== false) { changed(); item.scrollIntoView({ block: 'nearest' }); }
    };
    const esc = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); stop(false); } };
    h.onpointermove = (m) => {
      if (!m.buttons) return stop(false); // Let go somewhere we couldn’t see.
      x = m.clientX; y = m.clientY;
      if (!going) { if (Math.hypot(x - from[0], y - from[1]) < 6) return; going = true; item.classList.add('dragged'); document.body.classList.add('dragging'); crawl(); }
      look();
    };
    h.onpointerup = () => stop(true); h.onpointercancel = () => stop(false); addEventListener('keydown', esc, true);
  };
  return h;
}
const swapWith = (item) => (by) => { const other = by < 0 ? item.previousElementSibling : item.nextElementSibling; if (!other || !other.matches(':not(.mini)')) return false; if (by < 0) other.before(item); else other.after(item); return true; };
// Where among a list's items the pointer is. Items side by side get an upright line, stacked ones a flat line.
function between(items, x, y, item) {
  let best = null;
  for (const e of items) { const r = e.getBoundingClientRect(), dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = Math.hypot(dx, dy); if (!best || d < best.d) best = { e, r, d }; }
  if (!best) return null;
  const { e, r } = best, beside = items.some((o) => o !== e && Math.abs(o.getBoundingClientRect().top - r.top) < 4), after = beside ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
  return { d: best.d, mark: beside ? [after ? r.right + 3 : r.left - 9, r.top, 6, r.height] : [r.left, after ? r.bottom - 3 : r.top - 3, r.width, 6], drop() { const next = after ? e.nextElementSibling : e; if (e === item || next === item) return false; if (after) e.after(item); else e.before(item); } };
}

// Controls on each item in a list
function itemControls(list, item, name) {
  const inner = LISTS[item.closest('[data-type]').dataset.type][0];
  const aim = (x, y) => { // The same kind of list in another section works too.
    const spots = $$(`#sections ${inner}`).map((l) => between([...l.children], x, y, item)).filter(Boolean).sort((a, b) => a.d - b.d); return spots[0] ?? null;
  };
  const alone = () => item.parentElement.children.length < 2;
  const move = (x, y) => { const t = aim(x, y); return t && { ...t, drop: () => { if (alone()) { say(`That section needs at least one ${name}. Move the whole section instead.`, true); return false; } return t.drop(); } }; };
  const kids = [handle(item, name, move, swapWith(item))], cropTile = button('Crop', () => crop(item.querySelector('.pic img')), 'Crop this photo');
  if (name === 'tile') {
    const img = () => item.querySelector('.pic img');
    const photo = button('', async () => { if (img()) return swapPhoto(img()); const p = await newPhoto(); if (p) { item.prepend(p); label(); changed(); await describe(img()); } }), off = button('Remove photo', () => { item.querySelector('.pic').remove(); label(); changed(); });
    const label = () => { photo.textContent = img() ? 'Replace photo' : 'Add photo'; off.hidden = cropTile.hidden = !img(); }; label(); kids.push(photo, off);
  }
  kids.push(button('Copy', () => { const c = bare(item); item.after(c); ready(c); itemControls(item.parentElement, c, name); changed(); }, `Copy this ${name}`));
  kids.push(button('Remove', () => { if (alone()) return say(`Keep at least one ${name}, or delete the section.`, true); item.remove(); changed(); say(`Removed. Press Undo to bring it back.`); }, `Remove this ${name}`));
  if (name === 'tile') kids.splice(-2, 0, cropTile);
  item.append(make('div', { className: 'mini itembar', contentEditable: 'false' }, ...kids));
  if (name === 'tile') tileSizer(list, item);
}
// The photo or video beside a section's text. It can be dragged to the other side, or to another section.
function mediaControls(sec) {
  const grid = sec.querySelector('.side, .plainly'), media = grid.querySelector(':scope > .pic, :scope > .video'); if (!media) return;
  const img = media.querySelector('img'), name = img ? 'photo' : 'video';
  const aim = (x, y) => {
    for (const s of $$('#sections > [data-type=text]')) {
      const r = s.getBoundingClientRect(); if (y < r.top || y > r.bottom) continue;
      const g = s.querySelector('.side, .plainly'), b = g.getBoundingClientRect(), left = x < b.left + b.width / 2;
      return { mark: [left ? b.left - 9 : b.right + 3, b.top, 6, b.height], drop() {
        if (g !== grid) { const theirs = g.querySelector(':scope > .pic, :scope > .video'); if (theirs) grid.append(theirs); g.append(media); } else if (g.classList.contains('flip') === left) return false;
        g.classList.toggle('flip', left); share(g); for (const [q, own] of [[grid, sec], [g, s]]) { const has = q.querySelector(':scope > .pic, :scope > .video'); q.classList.toggle('side', Boolean(has)); q.classList.toggle('plainly', !has); redo(own); }
      } };
    }
    return null;
  };
  const flip = () => { grid.classList.toggle('flip'); share(grid); return true; };
  media.append(make('div', { className: 'mini mediabar', contentEditable: 'false' }, handle(media, name, aim, flip), ...(img ? [button('Replace', () => swapPhoto(img), 'Replace this photo'), button('Crop', () => crop(img), 'Crop this photo'), button('Describe', () => describe(img), 'Describe this photo')] : [button('Change', async () => { const v = await newVideo(media.dataset.video); if (v) { media.replaceWith(v); redo(sec); changed(); } }, 'Change this video')]),
    button('Remove', () => { media.remove(); grid.classList.replace('side', 'plainly'); redo(sec); changed(); say('Removed. Press Undo to bring it back.'); }, `Remove this ${name}`)));
}
// How much of the width the text gets, in twelfths
const splitOf = (grid) => Number(grid.dataset.split || 6);
function share(grid, n = splitOf(grid)) {
  n = Math.min(9, Math.max(3, n)); const first = grid.classList.contains('flip') ? 12 - n : n;
  grid.dataset.split = n; grid.style.setProperty('--cols', `${first}fr ${12 - first}fr`); grid.style.setProperty('--f', first / 12);
}
// An edge that can be pulled. `begin` gives a function that takes how far it has moved, in pixels.
function sizer(kind, label, item, begin, nudge) {
  const h = make('button', { type: 'button', className: `sizer ${kind}`, title: label }); h.setAttribute('aria-label', `${label}. Drag it, or use the arrow keys.`); h.contentEditable = 'false';
  h.onkeydown = (e) => { const d = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] }[e.key]; if (!d) return; e.preventDefault(); if (nudge(...d) !== false) changed(); };
  h.onpointerdown = (e) => pull(h, item, e, begin); return h;
}
function pull(h, item, e, begin) {
  if (e.button) return;
  e.preventDefault(); e.stopPropagation(); h.focus({ preventScroll: true }); h.setPointerCapture(e.pointerId);
  const was = [item.style.cssText, item.className, item.dataset.split], from = [e.clientX, e.clientY, scrollY], place = item.closest('.free'); let move = null, x = e.clientX, y = e.clientY, frame = 0;
  const go = () => move(x - from[0], y - from[1] + scrollY - from[2]);
  const crawl = () => { const low = bar.getBoundingClientRect().top, d = y < 60 ? y - 60 : y > low - 60 ? y - low + 60 : 0; if (d) { scrollBy(0, Math.max(-18, Math.min(18, d / 3))); go(); } frame = requestAnimationFrame(crawl); };
  const stop = (ok) => {
    cancelAnimationFrame(frame); h.onpointermove = h.onpointerup = h.onpointercancel = null; removeEventListener('keydown', esc, true); place?.classList.remove('placing'); document.body.classList.remove('dragging'); mark.hidden = true;
    if (!move) return; if (!ok) { [item.style.cssText, item.className] = was; if (was[2] === undefined) delete item.dataset.split; else item.dataset.split = was[2]; } else if (item.style.cssText !== was[0]) changed();
  };
  const esc = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); stop(false); } };
  h.onpointermove = (m) => { if (!m.buttons) return stop(false); x = m.clientX; y = m.clientY; if (!move) { if (Math.hypot(x - from[0], y - from[1]) < 4) return; move = begin(); place?.classList.add('placing'); document.body.classList.add('dragging'); crawl(); } go(); };
  h.onpointerup = () => stop(true); h.onpointercancel = () => stop(false); addEventListener('keydown', esc, true);
}

// Free sections: blocks sit on a grid of 24 columns, and rows that grow when their text needs it.
const COLS = 24, ROW = 28, GAP = 12;
const val = (e, k) => Number(e.style.getPropertyValue(`--${k}`)) || 0, put = (e, at) => { for (const [k, v] of Object.entries(at)) e.style.setProperty(`--${k}`, v); };
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
function gridOf(free) {
  const width = free.getBoundingClientRect().width, col = (width + GAP) / COLS, tops = [0];
  for (const t of getComputedStyle(free).gridTemplateRows.split(' ')) { const n = parseFloat(t); if (n >= 0) tops.push(tops.at(-1) + n + GAP); }
  const top = (r) => (r < tops.length ? tops[r] : tops.at(-1) + (r - tops.length + 1) * ROW);
  const row = (px) => { let r = 0; while (top(r + 1) <= px) r++; return px - top(r) > top(r + 1) - px ? r + 1 : r; };
  return { col, top, row };
}
function centerLine(free, on) { mark.hidden = !on; if (on) { const r = free.getBoundingClientRect(); Object.assign(mark.style, { left: `${r.left + r.width / 2 - 1}px`, top: `${r.top}px`, width: '2px', height: `${r.height}px` }); } }
function blockControls(block) {
  const free = () => block.closest('.free'), at = () => ({ x: val(block, 'x'), y: val(block, 'y'), w: val(block, 'w'), h: val(block, 'h') }), img = block.querySelector('.pic img'), video = block.querySelector('.video'), name = img ? 'photo' : video ? 'video' : 'text';
  const grip = make('button', { type: 'button', className: 'grip', textContent: '⠿', title: 'Drag to place it anywhere, or use the arrow keys' }); grip.setAttribute('aria-label', `Move this ${name}. Drag it, or use the arrow keys.`);
  const middle = (x, w) => centerLine(free(), x * 2 + w === COLS);
  grip.onpointerdown = (e) => pull(grip, block, e, () => { const g = gridOf(free()), o = at(); return (dx, dy) => { const x = clamp(Math.round(o.x + dx / g.col), 0, COLS - o.w); put(block, { x, y: Math.min(300, g.row(Math.max(0, g.top(o.y) + dy))) }); middle(x, o.w); }; });
  grip.onkeydown = (e) => { const d = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] }[e.key]; if (!d) return; e.preventDefault(); const o = at(); put(block, { x: clamp(o.x + d[0], 0, COLS - o.w), y: clamp(o.y + d[1], 0, 300) }); changed(); };
  const size = (wide, high) => [() => { const g = gridOf(free()), o = at(); return (dx, dy) => { if (wide) { const w = clamp(Math.round(o.w + dx / g.col), 1, COLS - o.x); put(block, { w }); middle(o.x, w); } if (high) put(block, { h: clamp(g.row(g.top(o.y + o.h) + dy) - o.y, 1, 120) }); }; }, (dx, dy) => { const o = at(); put(block, { w: clamp(o.w + (wide ? dx : 0), 1, COLS - o.x), h: clamp(o.h + (high ? dy : 0), 1, 120) }); }];
  const layers = (way) => () => { const all = [...free().children].filter((b) => b !== block).sort((a, b) => val(a, 'z') - val(b, 'z')); if (way > 0) all.push(block); else all.unshift(block); all.forEach((b, i) => put(b, { z: i + 1 })); changed(); };
  const kids = [grip, button('Center', () => { const o = at(), w = o.w % 2 ? Math.max(2, o.w - 1) : o.w; put(block, { w, x: (COLS - w) / 2 }); changed(); }, 'Center this across the page')];
  if (img) kids.push(button('Replace', () => swapPhoto(img), 'Replace this photo'), button('Crop', () => crop(img, false), 'Crop this photo'), button('Describe', () => describe(img), 'Describe this photo'));
  else if (video) kids.push(button('Change', async () => { const v = await newVideo(video.dataset.video); if (v) { block.replaceChildren(v); blockControls(block); changed(); } }, 'Change this video'));
  else kids.push(pick('Box behind the text', { '': 'No box', ...boxes }, Object.keys(boxes).find((k) => block.classList.contains(`box-${k}`)), (v) => { for (const k of Object.keys(boxes)) block.classList.toggle(`box-${k}`, k === v); }), pick('Where the text sits in its block', { '': 'Top', middle: 'Middle', bottom: 'Bottom' }, ['middle', 'bottom'].find((k) => block.classList.contains(`sit-${k}`)), (v) => { for (const k of ['middle', 'bottom']) block.classList.toggle(`sit-${k}`, k === v); }));
  kids.push(button('To front', layers(1), 'Put this in front'), button('To back', layers(-1), 'Put this behind'), button('Copy', () => { const c = bare(block); put(c, { y: val(block, 'y') + 2, x: clamp(val(block, 'x') + 1, 0, COLS - val(block, 'w')), z: free().children.length + 1 }); free().append(c); ready(c); blockControls(c); changed(); choosePart(c); }, `Copy this ${name}`),
    button('Remove', () => { if (free().children.length < 2) return say('Keep at least one block, or delete the section.', true); block.remove(); changed(); say('Removed. Press Undo to bring it back.'); }, `Remove this ${name}`));
  block.append(make('div', { className: 'mini itembar', contentEditable: 'false' }, ...kids), sizer('e', 'Change the width', block, ...size(true, false)), sizer('s', 'Change the height', block, ...size(false, true)), sizer('se', 'Change the size', block, ...size(true, true)));
}
function choosePart(b) { $$('.picked', sections).forEach((e) => e.classList.remove('picked')); b?.classList.add('picked'); }
function addBlock(free, kid, at) {
  const low = Math.max(0, ...[...free.children].map((b) => val(b, 'y') + val(b, 'h'))), b = make('div', { className: 'block' }, kid);
  put(b, { x: 6, y: low, w: 12, h: 4, z: free.children.length + 1, ...at }); free.append(b); ready(b); blockControls(b); return b;
}
const textBlock = (html) => { const e = make('div', { className: 'rich', innerHTML: html }); e.dataset.rich = 'block'; e.setAttribute('role', 'textbox'); e.setAttribute('aria-multiline', 'true'); e.setAttribute('aria-label', 'Text'); return e; };
// Turns a text or tiles section into a free one, with everything where it was.
function loosen(sec) {
  if (!roomy()) return say('Make the window wider to place things freely.', true);
  const whole = sec.querySelector(':scope > div:not(.mini)').getBoundingClientRect(), col = (whole.width + GAP) / COLS, next = fresh('free').cloneNode(true), free = next.querySelector('.free'); let z = 0;
  const box = (r) => { const w = clamp(Math.round((r.width + GAP) / col), 1, COLS); return { x: clamp(Math.round((r.left - whole.left) / col), 0, COLS - w), y: Math.max(0, Math.round((r.top - whole.top) / ROW)), w, h: Math.max(1, Math.ceil((r.height + GAP) / ROW)), z: ++z }; };
  const wants = []; const words = (e, r, cls) => { const html = bare(e).innerHTML; if (e.textContent.trim()) wants.push([textBlock(html), box(r), cls]); };
  const pic = (e, r) => { const c = bare(e); wants.push([c, box(r)]); };
  const intro = sec.querySelector('[data-rich=html]'); words(intro, intro.getBoundingClientRect());
  for (const m of $$('.side > .pic, .side > .video', sec)) pic(m, m.getBoundingClientRect());
  for (const li of $$('.tiles > li', sec)) { const r = li.getBoundingClientRect(), p = li.querySelector('.pic'), k = p ? p.getBoundingClientRect() : null; if (p) pic(p, k); const top = k ? k.bottom : r.top; words(li.querySelector('.rich'), { left: r.left, width: r.width, top, height: r.bottom - top }, 'box-white'); }
  free.replaceChildren(); for (const t of [...Object.keys(tones), ...Object.keys(spaces)]) next.classList.toggle(t, sec.classList.contains(t));
  sec.replaceWith(next); for (const [kid, at, cls] of wants) { const b = addBlock(free, kid, at); if (cls) { b.classList.add(cls); redoBlock(b); } }
  controls(next, true); changed(); choose(next); say('Now you can drag every piece anywhere, and pull its edges to resize it.');
}
const redoBlock = (b) => { [...b.children].filter((x) => x.matches(EXTRAS)).forEach((x) => x.remove()); blockControls(b); };
// Tiles: pulling an edge gives every tile a set width, in twelfths.
function tileSizer(list, item) {
  const fix = () => { if (list.classList.contains('sized')) return; const all = $$(':scope > li', list), w = list.getBoundingClientRect().width + 16, each = all.map((li) => clamp(Math.round((li.getBoundingClientRect().width + 16) / w * 12), 2, 12)); all.forEach((li, i) => put(li, { w: each[i] })); list.classList.add('sized'); };
  item.append(sizer('e', 'Change this tile’s width', item, () => { fix(); const o = val(item, 'w'), col = (list.getBoundingClientRect().width + 16) / 12; return (dx) => put(item, { w: clamp(Math.round(o + dx / col), 2, 12) }); }, (dx) => { if (!roomy()) return false; fix(); put(item, { w: clamp(val(item, 'w') + dx, 2, 12) }); }));
}

const redo = (sec) => { $$(EXTRAS, sec).forEach((x) => x.remove()); controls(sec); };

// Controls on each section
const KINDS = [['free', 'Free layout', 'Put text, photos and videos anywhere, at any size'], ['text', 'Text', 'With or without a photo or video'], ['tiles', 'Tiles', 'A row of boxes, each with text and a photo'], ['faq', 'Questions', 'Questions and answers'], ['where', 'Places', 'Days, places and addresses'], ['setlists', 'Setlists', 'The three newest, and the email signup']];
function insert(sec) {
  return new Promise((done) => {
    const box = make('dialog', { className: 'ask kinds' }, make('h2', { textContent: 'Add a section' }), ...KINDS.map(([type, name, what]) => { const b = make('button', { type: 'button', onclick() { box.close(type); } }, make('strong', { textContent: name }), make('span', { textContent: what })); return b; }), make('button', { type: 'button', className: 'link', textContent: 'Cancel', onclick() { box.close(''); } }));
    box.onclose = () => { const type = box.returnValue; box.remove(); if (type) { const s = fresh(type).cloneNode(true); sec.after(s); controls(s); changed(); s.scrollIntoView({ block: 'center', behavior: 'smooth' }); choose(s); } done(); };
    document.body.append(box); box.showModal();
  });
}
function controls(sec, dressed = false) {
  ready(sec);
  const type = sec.dataset.type, tone = make('select', { onchange() { for (const t of Object.keys(tones)) sec.classList.toggle(t, t === tone.value); changed(); } }, ...Object.entries(tones).map(([value, textContent]) => make('option', { value, textContent, selected: sec.classList.contains(value) })));
  tone.setAttribute('aria-label', 'Background color'); tone.title = 'Background color';
  const c = make('div', { className: 'mini sectionbar' }, handle(sec, 'section', (x, y) => between([...sections.children], Math.min(Math.max(x, 1), innerWidth - 1), y, sec), swapWith(sec)), tone, pick('Space above and below', { '': 'Normal space', ...spaces }, Object.keys(spaces).find((k) => sec.classList.contains(k)), (v) => { for (const k of Object.keys(spaces)) sec.classList.toggle(k, k === v); }));
  if (type === 'text') {
    const grid = sec.querySelector('.side, .plainly'), put = (e) => { if (!e) return false; grid.append(e); grid.classList.replace('plainly', 'side'); redo(sec); changed(); return true; };
    if (grid.classList.contains('plainly')) c.append(button('Add photo', async () => { const p = await newPhoto(); if (put(p)) await describe(p.querySelector('img')); }), button('Add video', async () => put(await newVideo())));
    else {
      mediaControls(sec);
      c.append(pick('Line up text and photo', { '': 'Line up tops', middle: 'Line up middles' }, grid.classList.contains('middle') ? 'middle' : '', (v) => grid.classList.toggle('middle', v === 'middle')));
      grid.append(sizer('split', 'Change how the width is shared', grid, () => { const o = splitOf(grid), w = grid.getBoundingClientRect().width / 12, way = grid.classList.contains('flip') ? -1 : 1; share(grid); return (dx) => share(grid, Math.round(o + way * dx / w)); }, (dx) => { if (!dx || !roomy()) return false; share(grid, splitOf(grid) + (grid.classList.contains('flip') ? -dx : dx)); }));
    }
  }
  if (LISTS[type]) {
    const [inner, name] = LISTS[type], list = sec.querySelector(inner);
    [...list.children].forEach((x) => itemControls(list, x, name));
    c.append(button(`Add ${name}`, () => { const e = fresh(type).querySelector(`${inner} > *`).cloneNode(true); list.append(e); ready(e); itemControls(list, e, name); changed(); e.querySelector('[data-plain], [data-rich]').focus(); }));
  }
  if (type === 'free') {
    const free = sec.querySelector('.free'); if (!dressed) [...free.children].forEach(blockControls);
    const add = (b) => { changed(); choosePart(b); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return b; };
    c.append(button('Add text', () => add(addBlock(free, textBlock('<p>New text.</p>'))).querySelector('.rich').focus()), button('Add photo', async () => { const p = await newPhoto(); if (p) await describe(add(addBlock(free, p, { h: 10 })).querySelector('img')); }), button('Add video', async () => { const v = await newVideo(); if (v) add(addBlock(free, v, { h: 10 })); }));
  }
  if (type === 'text' || type === 'tiles') c.append(button('Place freely', () => loosen(sec), 'Let every piece of this section go anywhere'));
  c.append(button('Copy', () => { const s = bare(sec); sec.after(s); controls(s); changed(); choose(s); }, 'Copy this section'), button('Delete', () => { if (sections.children.length < 2) return say('A page needs at least one section.', true); sec.remove(); changed(); say('Section deleted. Press Undo to bring it back.'); }, 'Delete this section'));
  sec.prepend(c); sec.append(make('div', { className: 'mini insert' }, button('+ Add a section', () => insert(sec), 'Add a section below this one')));
}
// The section last touched keeps its controls showing, for phones and tablets.
function choose(sec) { $$('.chosen', sections).forEach((s) => s.classList.remove('chosen')); sec?.classList.add('chosen'); }
document.addEventListener('pointerdown', (e) => { const s = e.target.closest?.('#sections > section'); if (s) { choose(s); choosePart(e.target.closest('.block')); } });

[...sections.children].forEach(controls);
function heroPick(label, options, pre) { const keys = Object.keys(options).filter(Boolean), s = pick(label, options, keys.find((k) => hero.classList.contains(pre + k)), (v) => { for (const k of keys) hero.classList.toggle(pre + k, k === v); }); s.dataset.pre = pre; return s; }
if (hero) { ready(hero); hero.append(make('div', { className: 'mini' }, button('Replace the top photo', () => swapPhoto(hero.querySelector('img[data-photo]'))), button('Crop', () => crop(hero.querySelector('img[data-photo]'), false), 'Crop the top photo'), heroPick('Height of the top photo', { '': 'Normal height', short: 'Short', tall: 'Tall' }, ''), heroPick('Where the title sits', { '': 'Title in the center', left: 'Title on the left', right: 'Title on the right' }, 'at-'))); }
keep(); dirty = false; say('Click any text to change it. Drag ⠿ to move things around.');

// Saving
const words = (e) => (e?.textContent ?? '').trim(), photoOf = (img) => img && { src: img.dataset.photo, alt: img.alt, shape: img.dataset.shape, focus: img.dataset.focus?.split(' ').map(Number) };
function read(whole) {
  const sec = bare(whole), get = (name, from = sec) => from.querySelector(`[data-rich="${name}"]`)?.innerHTML ?? '', plain = (name, from) => words(from.querySelector(`[data-plain="${name}"]`)), type = sec.dataset.type;
  const s = { type, tone: Object.keys(tones).find((t) => sec.classList.contains(t)), space: Object.keys(spaces).find((k) => sec.classList.contains(k)), html: get('html') };
  if (type === 'text') Object.assign(s, { side: sec.querySelector('.flip') ? 'left' : 'right', split: Number(sec.querySelector('[data-split]')?.dataset.split) || undefined, middle: Boolean(sec.querySelector('.side.middle')), photo: photoOf(sec.querySelector('.pic img')), video: sec.querySelector('.video')?.dataset.video });
  if (type === 'where') s.places = $$('.where > li', sec).map((li) => ({ slug: li.dataset.slug, day: plain('day', li), what: plain('what', li), at: plain('at', li), address: plain('address', li) }));
  if (type === 'setlists') s.more = get('more');
  if (type === 'faq') s.items = $$('.faq > div', sec).map((d) => ({ q: plain('q', d), html: get('answer', d) }));
  if (type === 'tiles') s.items = $$('.tiles > li', sec).map((li) => ({ html: get('tile', li), photo: photoOf(li.querySelector('.pic img')), w: sec.querySelector('.tiles.sized') ? val(li, 'w') || 4 : undefined }));
  if (type === 'free') s.blocks = $$('.free > .block', sec).map((b) => ({ x: val(b, 'x'), y: val(b, 'y'), w: val(b, 'w'), h: val(b, 'h'), z: val(b, 'z'), html: get('block', b), photo: photoOf(b.querySelector('.pic img')), video: b.querySelector('.video')?.dataset.video, box: Object.keys(boxes).find((k) => b.classList.contains(`box-${k}`)), sit: ['middle', 'bottom'].find((k) => b.classList.contains(`sit-${k}`)) }));
  return s;
}
async function store() {
  if (busy) return; busy = true; save.disabled = true; say('Saving…');
  const content = { hero: hero && { title: words(hero.querySelector('[data-plain=title]')), text: words(hero.querySelector('[data-plain=text]')), photo: photoOf(hero.querySelector('img[data-photo]')), height: ['short', 'tall'].find((k) => hero.classList.contains(k)), place: ['left', 'right'].find((k) => hero.classList.contains(`at-${k}`)) }, sections: [...sections.children].map(read) };
  try {
    const res = await fetch(`/herd/pages/${page}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base, content }) });
    if (res.redirected) throw new Error('You’ve been signed out. Sign in again in another tab, then come back here and press Save.');
    const got = await res.json(); if (!res.ok) throw new Error(got.error);
    dirty = false; location.href = `${path}?saved=1`;
  } catch (e) { say(e instanceof TypeError || e instanceof SyntaxError ? 'It didn’t save. Check your connection and press Save again.' : e.message, true); busy = false; save.disabled = false; }
}
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
