// Same song? and Same person?: answers save in place, and more pairs load without leaving the page.
// Without this script, the same forms and the "Show 10 more" link still work with a reload.
import './group.js';

const list = document.getElementById('pairs'), more = document.getElementById('more-pairs');
const cards = () => [...list.querySelectorAll('li[data-pair]')];
const nodes = (html) => [...new DOMParser().parseFromString(html, 'text/html').body.children];
const send = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { accept: 'application/json' }, body, signal: AbortSignal.timeout(30000) });
  // Signed out, the answer is the sign-in page.
  if (!/json/.test(r.headers.get('content-type') ?? '')) throw new Error(r.url.includes('/login') || r.status === 401 || r.status === 403 ? 'You’ve been signed out. Sign in again in another tab, then try this again.' : 'That didn’t save. Try again.');
  return r.json();
};
const problem = (e) => (/^(You’ve|That didn’t)/.test(e.message) ? e.message : 'That didn’t go through. Check your connection and try again.');
const line = (cls, text, role = 'status') => { const p = document.createElement('p'); p.className = cls; p.setAttribute('role', role); p.textContent = text; return p; };

// Swaps in a section's new contents, keeping whatever was open.
function swap(id, html) {
  const now = document.getElementById(id), fresh = nodes(html)[0];
  if (!fresh) return now?.remove();
  if (!now) { const recent = document.getElementById('recent'); return id === 'linked' && recent ? recent.before(fresh) : document.getElementById('same').parentElement.append(fresh); }
  const name = (d) => d.querySelector('summary')?.firstChild?.textContent, open = new Set([...now.querySelectorAll('details[open]')].map(name));
  for (const d of fresh.querySelectorAll('details')) if (open.has(name(d))) d.open = true;
  now.replaceChildren(...fresh.childNodes);
}
// Something here is half answered, so leave the card alone.
const edited = (card) => ['a', 'b'].some((k) => { const now = card.querySelector(`input[name=w${k}]`), saved = card.querySelector(`input[name=was${k}]`); return now && now.value !== saved.value; }) || card.querySelector('details[open], input[name=answer]:checked') !== null;
// Skipped pairs stay out of the way until this tab is closed. They're still waiting for whoever looks next.
const store = `skipped:${list?.dataset.kind}`, skipped = new Set((() => { try { return JSON.parse(sessionStorage.getItem(store)) ?? []; } catch { return []; } })());
const remember = () => { try { sessionStorage.setItem(store, JSON.stringify([...skipped])); } catch {} };
const showSkips = () => { for (const b of list.querySelectorAll('.skip[hidden]')) b.hidden = false; };
// One request at a time. Answers that come in meanwhile are covered by one more afterward.
let busy = false, again = null;
async function refresh({ page = false, card = '' } = {}) {
  if (busy) { again = { page: page || again?.page, card: card || again?.card }; return; }
  busy = true; list.setAttribute('aria-busy', 'true');
  try {
    const body = new FormData(); body.set('kind', list.dataset.kind); body.set('show', list.dataset.show); for (const x of new Set([...cards().map((c) => c.dataset.pair), ...skipped])) body.append('have', x);
    if (page || !cards().length) body.set('more', '1'); if (card) body.set('again', card);
    const d = await send('/herd/tidy/pairs', body), open = new Set(d.open);
    // A pair can settle itself, when one of its titles was just joined to another.
    for (const c of cards()) if (body.getAll('have').includes(c.dataset.pair) && !open.has(c.dataset.pair) && c.getAttribute('aria-busy') !== 'true') c.remove();
    if (d.again) { const was = cards().find((c) => c.dataset.pair === card), now = nodes(d.again)[0].querySelector('li'); if (was && !edited(was)) { const note = was.querySelector('.saved'); was.replaceWith(now); if (note) now.append(note); } }
    const first = d.cards && nodes(d.cards)[0].querySelector('li');
    if (d.cards) list.append(...[...nodes(d.cards)[0].children].filter((c) => !cards().some((x) => x.dataset.pair === c.dataset.pair)));
    if (page && first?.isConnected) { first.tabIndex = -1; first.focus({ preventScroll: true }); }
    more.hidden = !d.left; document.querySelector('#same .pair-count').textContent = `${d.total} ${d.total === 1 ? 'pair' : 'pairs'}`;
    const views = document.querySelectorAll('#same nav.filter a'); if (views.length === 2) { views[0].textContent = `All ${d.every}`; views[1].textContent = `Sharing a Roud number (${d.sharing})`; }
    swap('linked', d.sections.linked); swap('recent', d.sections.recent);
    list.querySelector('.none')?.remove();
    if (!cards().length) {
      const li = document.createElement('li'); li.className = 'none settled'; li.textContent = d.total ? 'You’ve skipped the rest for now. ' : 'None waiting.';
      if (d.total) { const b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = 'Show them again'; b.onclick = () => { skipped.clear(); remember(); refresh({ page: true }).catch(() => {}); }; li.append(b); }
      list.append(li);
    }
    showSkips();
  } finally { busy = false; list.removeAttribute('aria-busy'); const next = again; again = null; if (next) await refresh(next); }
}

list?.addEventListener('submit', async (e) => {
  const form = e.target, card = form.closest('li[data-pair]'); if (!card || !form.matches('[action="/herd/match"]')) return;
  e.preventDefault(); if (card.getAttribute('aria-busy') === 'true') return;
  const body = new FormData(form); if (e.submitter?.name) body.set(e.submitter.name, e.submitter.value);
  card.setAttribute('aria-busy', 'true'); card.querySelector('.problem, .saved')?.remove();
  try {
    const d = await send(form.action, body);
    if (!d.ok) { card.append(line('problem', d.message, 'alert')); refresh().catch(() => {}); return; }
    if (d.stays) {
      for (const k of ['a', 'b']) { const saved = card.querySelector(`input[name=was${k}]`); if (saved) saved.value = body.get(`w${k}`); }
      card.append(line('saved', d.message)); refresh(body.get('ra') || body.get('rb') || body.get('rab') ? { card: card.dataset.pair } : {}).catch(() => {}); return; }
    for (const old of list.querySelectorAll('.settled')) old.remove();
    const note = document.createElement('li'), both = document.createElement('strong'); note.className = 'settled'; note.tabIndex = -1; note.setAttribute('role', 'status');
    both.textContent = `${body.get('a')} and ${body.get('b')}`; note.append(both, `: ${d.message}${d.undo ? ' You can undo it under Recent changes.' : ''}`);
    card.replaceWith(note); note.focus({ preventScroll: true });
    // The answer is saved either way. If this fails, the page is only a little out of date.
    refresh().catch(() => {});
  } catch (err) { card.append(line('problem', problem(err), 'alert')); } finally { card.removeAttribute('aria-busy'); }
});
more?.addEventListener('click', async (e) => {
  e.preventDefault(); if (more.getAttribute('aria-busy') === 'true') return;
  more.setAttribute('aria-busy', 'true'); const text = more.textContent; more.textContent = 'Loading…'; document.querySelector('.more-pairs .problem')?.remove();
  try { await refresh({ page: true }); } catch (err) { more.parentElement.append(line('problem', problem(err), 'alert')); } finally { more.textContent = text; more.removeAttribute('aria-busy'); }
});
list?.addEventListener('click', (e) => {
  if (!e.target.matches('.skip')) return;
  const card = e.target.closest('li[data-pair]'), next = card.nextElementSibling ?? card.previousElementSibling;
  skipped.add(card.dataset.pair); remember(); card.remove();
  if (next?.isConnected) { next.tabIndex = -1; next.focus({ preventScroll: true }); }
  if (!cards().length) refresh().catch(() => {});
});
if (list) { for (const c of cards()) if (skipped.has(c.dataset.pair)) c.remove(); if (skipped.size && !cards().length) refresh().catch(() => {}); showSkips(); }
