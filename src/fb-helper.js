// Runs in the herder's own Facebook tab. It never scrolls, posts or sends anything: it opens "See more" on posts
// the person has scrolled to, remembers the ones that look like setlists, and copies them when asked.
// Must stay self-contained, because the import page hands out its source text.
export function fbHelper() {
  if (window.pubSingHelper) return;
  window.pubSingHelper = true;
  const kept = new Map(), looked = new Set(), puzzles = new Map(); // Puzzles are posts whose date couldn't be read.
  let unsaved = false;
  const waiting = new Set(), opened = new Set(); // "See more" buttons still to press, and the posts they belong to.
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:270px;padding:14px;background:#0e1110;color:#eef0ea;font:15px/1.45 system-ui;border:1px solid #8fd0ae;border-radius:6px';
  const status = document.createElement('div'), copy = document.createElement('button'), stop = document.createElement('button'), why = document.createElement('button');
  copy.textContent = 'Copy setlists'; stop.textContent = 'Close'; why.textContent = 'Copy date details';
  for (const b of [copy, stop, why]) b.style.cssText = 'margin:10px 8px 0 0;padding:7px 12px;font:inherit;background:#8fd0ae;color:#0b1a12;border:0;border-radius:6px;cursor:pointer';
  const style = document.createElement('style');
  style.textContent = '@media print { .pub-sing-helper { display: none !important } }';
  box.className = 'pub-sing-helper';
  box.append(style, status, copy, stop, why);
  document.body.append(box);

  const dated = () => [...kept.values()].filter((p) => p.date).length;
  const show = () => {
    why.style.display = puzzles.size ? '' : 'none';
    status.textContent = `Scroll down slowly. ${looked.size} posts seen, ${kept.size} setlists kept${kept.size ? `, ${dated()} with dates` : ''}.${waiting.size > 3 ? ` Still opening ${waiting.size}, so go slower.` : ''}${unsaved ? '' : kept.size ? ' All copied.' : ''}`;
  };
  const MESSAGE = '[data-ad-preview=message],[data-ad-comet-preview=message],[data-ad-rendering-role=story_message]';
  const HEADING = 'h2,h3,h4,[role=heading]';
  // Comments are articles too: labelled "Comment by …", or nested inside a post.
  const isComment = (el) => {
    for (let a = el.closest('[role=article]'); a; a = a.parentElement.closest('[role=article]')) {
      if (/^(comment|reply)\b/i.test(a.getAttribute('aria-label') ?? '') || a.parentElement.closest('[role=article]')) return true;
    }
    return false;
  };
  const outside = (el) => box.contains(el) || el.closest('[role=navigation],[role=banner],[role=complementary],[role=dialog] [role=navigation]') || isComment(el);
  const near = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > -200 && r.top < innerHeight + 200; };
  const isSetlist = (t) => /\b(who|what|songs?|list)\b.{0,50}\b(sang|sung)\b|set ?list/i.test(t)
    || t.split('\n').filter((l) => /^.{2,}?(\s*[–—]\s*|\s-{1,2}|-{1,2}\s|:\s).{2,}/.test(l.trim())).length >= 4;
  const DATE = /^((mon|tues|wednes|thurs|fri|satur|sun)day,? )?((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(, \d{4})?( at \d{1,2}:\d\d\s?[ap]m)?|\d{1,2}\/\d{1,2}\/\d{2,4}|yesterday at .*)$/i;

  // Text as it looks on screen. Facebook sometimes stores a date's letters out of order, with hidden extras.
  function seen(el) {
    const edge = el.getBoundingClientRect(), letters = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (letters.length > 300) break;
      const style = getComputedStyle(n.parentElement);
      if (style.visibility === 'hidden' || style.opacity === '0') continue;
      for (let i = 0; i < n.data.length; i++) {
        range.setStart(n, i); range.setEnd(n, i + 1);
        const r = range.getBoundingClientRect(), middle = r.top + r.height / 2;
        if (r.width > 0 && middle > edge.top - 2 && middle < edge.bottom + 2 && r.left > edge.left - 2 && r.right < edge.right + 2) letters.push([r.left, n.data[i]]);
      }
    }
    return letters.sort((a, b) => a[0] - b[0]).map((l) => l[1]).join('');
  }
  function asDate(raw) {
    const t = (raw ?? '').replace(/\s+/g, ' ').replace(/[\s·]+$/, '').trim().replace(/([a-z])(\d)/i, (m, a, b, at, all) => (/^[a-z]+\d/i.test(all) ? `${a} ${b}` : m));
    if (DATE.test(t)) return t;
    const ago = t.match(/^(\d{1,2}|an?) ?(m|mins?|minutes?|h|hrs?|hours?|d|days?)( ago)?$/i);
    if (!ago) return '';
    const minutes = (Number(ago[1]) || 1) * ({ m: 1, h: 60, d: 1440 })[ago[2][0].toLowerCase()];
    return new Date(Date.now() - minutes * 60000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  // Every line drawn between the top of a post and its words, nearest the words first. It goes by what's on the page,
  // not by which parts are links, because Facebook changes how it builds the date.
  function linesAbove(root, words) {
    const floor = words.getBoundingClientRect().top + 2, lines = [], range = document.createRange(), shown = new Map();
    const box = (e) => { if (!shown.has(e)) { const c = getComputedStyle(e); shown.set(e, { hidden: c.visibility === 'hidden' || c.opacity === '0', clip: /hidden|clip/.test(c.overflow + c.overflowY) ? e.getBoundingClientRect() : null }); } return shown.get(e); };
    const visible = (e, x, y) => { for (; e && e !== root.parentElement; e = e.parentElement) { const { hidden, clip } = box(e); if (hidden || (clip && (y < clip.top - 1 || y > clip.bottom + 1 || x < clip.left - 1 || x > clip.right + 1))) return false; } return true; };
    const add = (rect, text, e) => {
      const y = rect.top + rect.height / 2, x = rect.left + rect.width / 2;
      if (!rect.width || y > floor || y < floor - 160 || !visible(e, x, y)) return;
      let line = lines.find((l) => Math.abs(l.y - y) < 5); if (!line) lines.push(line = { y, parts: [] });
      line.parts.push([rect.left, text]);
    };
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(), left = 1500; n && left > 0; n = walk.nextNode()) {
      const e = n.parentElement;
      if (words.contains(n) || isComment(e) || /^(style|script|title)$/i.test(e.tagName)) continue;
      for (let i = 0; i < n.data.length && left-- > 0; i++) { range.setStart(n, i); range.setEnd(n, i + 1); add(range.getBoundingClientRect(), n.data[i], e); }
    }
    for (const u of root.querySelectorAll('use')) { const t = document.getElementById((u.getAttribute('href') ?? u.getAttribute('xlink:href') ?? '').slice(1))?.textContent; if (t && !words.contains(u)) add((u.ownerSVGElement ?? u).getBoundingClientRect(), ` ${t} `, u.parentElement); }
    return lines.sort((a, b) => b.y - a.y).map((l) => l.parts.sort((a, b) => a[0] - b[0]).map((p) => p[1]).join(''));
  }
  function dateAbove(post, words) {
    for (let root = post, up = 0; root && up < 4 && !root.matches('body,[role=main],[role=feed]'); root = root.parentElement, up++) {
      for (const line of linesAbove(root, words)) for (const part of line.split(/[·•|]/)) {
        const d = asDate(part.replace(/^.*?\b(?=(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,? )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* ?\d)/i, ''));
        // Further out, "3d" could belong to someone's comment.
        if (d && (up === 0 || !/^\s*\d+ ?[a-z]+\s*$/i.test(part))) return d;
      }
    }
    return '';
  }
  // What the top of a post is made of, for working out why its date can't be read.
  function describe(post, words) {
    const out = [];
    for (const e of post.querySelectorAll('*')) {
      if (e === words || out.length > 150) break;
      const r = e.getBoundingClientRect(), own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim().slice(0, 40);
      const about = ['role', 'aria-label', 'aria-labelledby', 'aria-hidden', 'href', 'xlink:href'].map((k) => (e.hasAttribute(k) ? ` ${k}="${e.getAttribute(k).split('?')[0].slice(0, 50)}"` : '')).join('');
      if (own || about || /^(canvas|svg|use|text|h\d)$/i.test(e.tagName)) out.push(`<${e.tagName.toLowerCase()}${about}> ${Math.round(r.width)}x${Math.round(r.height)} ${getComputedStyle(e).position} ${own}`);
    }
    return out.join('\n');
  }
  function dateOf(post) {
    const byId = (id) => (id ? document.getElementById(id.replace(/^#/, ''))?.textContent : '');
    for (const a of post.querySelectorAll('a')) {
      if (isComment(a) || a.textContent.length > 300 || !a.getBoundingClientRect().height) continue;
      const labels = [a, ...a.querySelectorAll('[aria-label],[aria-labelledby]')].flatMap((e) => [e.getAttribute('aria-label'), byId(e.getAttribute('aria-labelledby'))]);
      const drawn = [...a.querySelectorAll('use')].map((u) => byId(u.getAttribute('href') ?? u.getAttribute('xlink:href')));
      for (const raw of [...labels, ...drawn, a.innerText]) { const d = asDate(raw); if (d) return d; }
      const d = asDate(seen(a));
      if (d) return d;
    }
    return '';
  }

  // The whole post around a piece of its text. The group feed marks posts; one person's page may not.
  function postAround(el) {
    const count = (e) => [...e.querySelectorAll(MESSAGE)].filter((m) => !isComment(m)).length;
    for (let e = el; e.parentElement; e = e.parentElement) {
      if ((e.parentElement.getAttribute('role') === 'feed' || e.hasAttribute('aria-posinset') || e.getAttribute('role') === 'article') && count(e) <= 2) return e;
    }
    let e = el;
    while (e.parentElement && !e.parentElement.matches('body,[role=main],[role=feed]')) {
      if (e.querySelector(HEADING) || count(e.parentElement) > Math.max(count(e), 1)) break;
      e = e.parentElement;
    }
    return e;
  }

  // Just the words of a post, without its header, buttons or comments, starting from its "See more" button.
  function wordsAround(button) {
    let e = button.parentElement;
    for (let up = e.parentElement; up && !up.matches('body,[role=main],[role=feed]'); up = up.parentElement) {
      if (up.querySelector(`${HEADING},[role=article]`) || [...up.querySelectorAll('[role=button]')].some((b) => b !== button)) break;
      e = up;
    }
    return e;
  }

  const blocks = new Set(); // Posts found by their "See more" button, on pages that don't mark a post's text.
  function tick() {
    const buttons = [...document.querySelectorAll('[role=button]')].filter((b) => /^see (more|less)$/i.test(b.textContent.trim()) && !b.closest('a[href]') && near(b) && !outside(b));
    for (const b of buttons) if (!b.closest(MESSAGE)) blocks.add(wordsAround(b));
    for (const b of buttons) if (/more/i.test(b.textContent)) waiting.add(b);
    // Posts scrolled past before they finished opening are still read, as long as they're on the page.
    const messages = [...document.querySelectorAll(MESSAGE)].filter((m) => (near(m) || opened.has(m)) && !outside(m) && !m.parentElement.closest(MESSAGE));
    for (const m of [...messages, ...[...blocks].filter((e) => e.isConnected && (near(e) || opened.has(e)))]) {
      const text = m.innerText.trim();
      if (text.length < 20) continue;
      looked.add(text.replace(/[\s….]*see more$/i, '').slice(0, 40));
      if (/see more$/im.test(text) || !isSetlist(text)) continue;
      const id = text.replace(/\s*see less\s*$/i, '').slice(0, 300), had = kept.get(id);
      if (had?.date) continue;
      const post = postAround(m), date = dateOf(post) || dateAbove(post, m);
      if (!date && puzzles.size < 3) puzzles.set(id, describe(post, m)); else if (date) puzzles.delete(id);
      if (!had || date) { kept.set(id, { text, date }); unsaved = true; }
    }
    // One at a time, at about the pace of a person clicking.
    for (const b of waiting) if (!b.isConnected || !/^see more$/i.test(b.textContent.trim()) || Number(b.dataset.pubSing ?? 0) >= 3) waiting.delete(b);
    const more = [...waiting].sort((a, b) => near(b) - near(a) || Number(a.dataset.pubSing ?? 0) - Number(b.dataset.pubSing ?? 0))[0];
    if (more) {
      opened.add(more.closest(MESSAGE) ?? wordsAround(more)); more.dataset.pubSing = Number(more.dataset.pubSing ?? 0) + 1; more.click(); }
    show();
  }
  const leaving = (e) => { if (unsaved) e.preventDefault(); };
  addEventListener('beforeunload', leaving);
  const timer = setInterval(tick, 700);
  tick();

  const toClipboard = async (all) => {
    try { await navigator.clipboard.writeText(all); return true; } catch {
      const t = document.createElement('textarea'); t.value = all; box.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
    }
  };
  copy.onclick = async () => {
    const ok = await toClipboard([...kept.values()].map((p) => `---\n${p.date}\n${p.text}`).join('\n') + '\n---');
    if (ok) { unsaved = false; show(); }
    copy.textContent = ok ? `Copied ${kept.size}` : 'Couldn’t copy';
    setTimeout(() => { copy.textContent = 'Copy setlists'; }, 2500);
  };
  why.onclick = async () => { why.textContent = (await toClipboard([...puzzles.values()].join('\n\n---\n\n'))) ? 'Copied' : 'Couldn’t copy'; setTimeout(() => { why.textContent = 'Copy date details'; }, 2500); };
  stop.onclick = () => { if (!unsaved || confirm('Close the helper? Anything you haven’t copied is lost.')) { clearInterval(timer); removeEventListener('beforeunload', leaving); box.remove(); window.pubSingHelper = false; } };
}
