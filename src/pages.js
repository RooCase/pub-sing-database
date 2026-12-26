// Draws Home, About and Contact from their sections, and adds the marks the editor needs when someone is editing.
import { html, raw } from 'hono/html';
import { asset } from './assets.js';
import { layout, signupForm } from './views.js';
import { PAGES, SHAPES, SPACES, BOXES, TONES } from './site-content.js';
import { longDate } from './text.js';

const WIDTHS = { merlins: [750, 1500], wabun: [600, 1100], 'ice-bar': [600, 960], crowd: [750, 1500] };
const HALF = '(min-width: 50rem) 34rem, 92vw';
// Sizes and positions are whole numbers and known names by the time they're saved, so they're safe in a style.
const look = (p) => { const s = [p.shape && `aspect-ratio:${SHAPES[p.shape]};max-height:none`, p.focus && `object-position:${p.focus[0]}% ${p.focus[1]}%`].filter(Boolean).join(';'); return s ? raw(`style="${s}"`) : ''; };
function photo(p, size, edit, { sizes = HALF, eager = false } = {}) {
  const w = WIDTHS[p.src], set = w ? raw(`src="${asset(`/photos/${p.src}-${w[1]}.webp`)}" srcset="${w.map((x) => `${asset(`/photos/${p.src}-${x}.webp`)} ${x}w`).join(', ')}" sizes="${sizes}"`) : raw(`src="/photo/${p.src.slice(1)}"`);
  return html`<img ${set} ${size ? raw(`width="${size[0]}" height="${size[1]}"`) : ''} alt="${p.alt}" ${eager ? raw('fetchpriority="high"') : raw('loading="lazy"')} ${look(p)} ${edit ? html`data-photo="${p.src}" data-shape="${p.shape ?? ''}" data-focus="${(p.focus ?? [50, 50]).join(' ')}"` : ''}>`;
}
const rich = (value, name, edit, label) => html`<div class="rich" ${edit ? html`data-rich="${name}" role="textbox" aria-multiline="true" aria-label="${label}"` : ''}>${raw(value)}</div>`;
const field = (tag, value, name, edit, label) => html`${raw(`<${tag}`)} ${edit ? html`data-plain="${name}" role="textbox" aria-label="${label}"` : ''}>${value}${raw(`</${tag}>`)}`;
const mapTo = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.at, p.address].filter(Boolean).join(', '))}`;
const place = (p, edit) => html`<li ${edit ? html`data-slug="${p.slug}"` : ''}>${field('strong', p.day, 'day', edit, 'Day')}${field('span', p.what, 'what', edit, 'What')}${field('span', p.at, 'at', edit, 'Place')}${edit ? field('span', p.address, 'address', edit, 'Address') : p.address ? html`<a href="${mapTo(p)}" rel="noopener noreferrer" aria-label="Map to ${p.at}, ${p.address}">${p.address}</a>` : ''}${!edit && p.slug ? html`<a href="/setlists?sing=${p.slug}" aria-label="Setlists from ${p.at}">Past setlists</a>` : ''}</li>`;
const question = (x, edit) => html`<div>${field('dt', x.q, 'q', edit, 'Question')}<dd>${rich(x.html, 'answer', edit, 'Answer')}</dd></div>`;

const video = (id, edit) => html`<div class="video" ${edit ? html`data-video="${id}"` : ''}><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="YouTube video" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
function section(s, { edit, sizes, latest, signup }) {
  let body;
  if (s.type === 'where') body = html`${rich(s.html, 'html', edit, 'Text')}<ul class="cards where">${s.places.map((p) => place(p, edit))}</ul>`;
  else if (s.type === 'setlists') body = html`${rich(s.html, 'html', edit, 'Text')}${latest.length ? html`<ul class="cards" ${edit ? raw('inert') : ''}>${latest.map((l) => html`<li><a href="/setlists/${l.slug}/${l.date}">${longDate(l.date)}</a><span>${l.venue}</span><span>${l.songs} ${l.songs === 1 ? 'song' : 'songs'}</span></li>`)}</ul>` : ''}
${rich(s.more, 'more', edit, 'Text under the setlists')}${signup ? html`<div ${edit ? raw('inert') : ''}>${signupForm()}</div>` : ''}`;
  else if (s.type === 'faq') body = html`${rich(s.html, 'html', edit, 'Text')}<dl class="faq">${s.items.map((x) => question(x, edit))}</dl>`;
  else if (s.type === 'tiles') body = html`${rich(s.html, 'html', edit, 'Text')}<ul class="tiles${s.items.some((x) => x.w) ? ' sized' : ''}">${s.items.map((x) => html`<li${x.w ? raw(` style="--w:${x.w}"`) : ''}>${x.photo ? html`<div class="pic">${photo(x.photo, sizes.get(x.photo.src), edit, { sizes: '(min-width: 50rem) 22rem, 92vw' })}</div>` : ''}${rich(x.html, 'tile', edit, 'Tile text')}</li>`)}</ul>`;
  else if (s.type === 'free') body = html`<div class="free">${s.blocks.map((b) => html`<div class="block${b.box ? ` box-${b.box}` : ''}${b.sit ? ` sit-${b.sit}` : ''}" style="${raw(`--x:${b.x};--y:${b.y};--w:${b.w};--h:${b.h};--z:${b.z}`)}">${b.video ? video(b.video, edit) : b.photo ? html`<div class="pic">${photo(b.photo, sizes.get(b.photo.src), edit, { sizes: `(min-width: 50rem) ${Math.round(b.w * 2.95)}rem, 92vw` })}</div>` : rich(b.html, 'block', edit, 'Text')}</div>`)}</div>`;
  else {
    const media = s.video ? video(s.video, edit) : s.photo ? html`<div class="pic">${photo(s.photo, sizes.get(s.photo.src), edit)}</div>` : '';
    const n = s.split ?? 6, flip = s.side === 'left';
    body = html`<div class="${media ? 'side' : 'plainly'}${flip ? ' flip' : ''}${s.middle ? ' middle' : ''}" ${s.split ? raw(`data-split="${n}" style="--cols:${flip ? 12 - n : n}fr ${flip ? n : 12 - n}fr;--f:${(flip ? 12 - n : n) / 12}"`) : ''}>${rich(s.html, 'html', edit, 'Text')}${media}</div>`;
  }
  const id = { where: 'where', faq: 'faq' }[s.type];
  return html`<section class="band ${s.tone}${s.space ? ` ${s.space}` : ''}" ${id ? html`id="${id}"` : ''} ${edit ? html`data-type="${s.type}"` : ''}><div>${body}</div></section>`;
}
// What "Add a section" starts from.
const BLANK = {
  text: { type: 'text', tone: 'light', side: 'right', html: '<h2>New heading</h2><p>New text.</p>' },
  faq: { type: 'faq', tone: 'dark', html: '<h2>Questions</h2>', items: [{ q: 'New question', html: '<p>The answer.</p>' }] },
  where: { type: 'where', tone: 'light', html: '<h2>Where and when</h2>', places: [{ slug: '', day: 'Day', what: 'What', at: 'Place', address: 'Address' }] },
  tiles: { type: 'tiles', tone: 'light', html: '<h2>New heading</h2>', items: ['First', 'Second', 'Third'].map((x) => ({ html: `<h3>${x} tile</h3><p>New text.</p>` })) },
  free: { type: 'free', tone: 'light', blocks: [{ x: 4, y: 0, w: 16, h: 4, z: 1, html: '<h2 class="center">New heading</h2>' }, { x: 0, y: 4, w: 11, h: 5, z: 2, html: '<p>Drag this block anywhere.</p>' }, { x: 13, y: 4, w: 11, h: 5, z: 3, html: '<p>Pull its edges to resize it.</p>', box: 'white' }] },
  setlists: { type: 'setlists', tone: 'pale', html: '<h2>What we’ve been singing</h2>', more: '<p><a href="/setlists">See all setlists</a></p>' },
};
const contactForm = ({ error = '', f = {} }) => html`<section class="band pale" id="write"><div>${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<h2>Send us a message</h2><form method="post" action="/contact" class="narrow"><label for="name">Name</label><input id="name" name="name" required maxlength="100" autocomplete="name" value="${f.name ?? ''}">
<label for="from">Email</label><input id="from" name="email" type="email" required maxlength="254" autocomplete="email" value="${f.email ?? ''}">
<label for="message">Message</label><textarea id="message" name="message" rows="7" required maxlength="5000">${f.message ?? ''}</textarea>
<div hidden><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div><div class="actions"><button class="primary">Send</button></div></form></div></section>`;

const json = (x) => raw(JSON.stringify(x).replace(/</g, '\\u003c'));
// `mode` is '' for everyone, 'can' for someone who may edit, 'edit' while editing, or { version } when looking at an old one.
export function sitePage(page, { id, content }, { mode = '', sizes, latest = [], signup = false, form = null, saved = false } = {}) {
  const edit = mode === 'edit', data = { edit, sizes, latest, signup }, { title, path } = PAGES[page], h = content.hero;
  const bar = edit ? '' : mode === 'can' ? (saved ? html`<div class="bar pagebar"><p role="status"><strong>Saved.</strong> Everyone can see it now.</p></div>` : '')
    : mode.version ? html`<div class="bar pagebar" role="status"><p><strong>${mode.version.id ? `${title} as of ${mode.version.when}` : `The original ${title} page`}.</strong> Only you can see this preview.</p><form method="post" action="/herd/pages/${page}/restore"><input type="hidden" name="id" value="${mode.version.id}"><button class="primary">Bring this version back</button></form><a href="/herd/pages/${page}">Back to versions</a></div>` : '';
  return layout(page === 'home' ? 'Join the singing community' : title, html`${bar}<div id="sections">${content.sections.map((s) => section(s, data))}</div>
${page === 'contact' && form && !edit ? contactForm(form) : ''}
${edit ? html`${Object.entries(BLANK).map(([type, s]) => html`<template data-new="${type}">${section(s, data)}</template>`)}
<script type="application/json" id="page-data">${json({ page, base: id, path, tones: TONES, shapes: SHAPES, spaces: SPACES, boxes: BOXES })}</script>` : ''}`,
  { wide: true, script: edit ? '/page-editor.js' : undefined, editing: edit, editable: mode === 'can' ? page : '', hero: h ? { photo: photo(h.photo, sizes.get(h.photo.src), edit, { sizes: '100vw', eager: true }), title: h.title, text: h.text, height: h.height, place: h.place } : undefined });
}
export const versionsPage = (page, list, when) => layout(`Versions of ${PAGES[page].title}`, html`<h1>Versions of ${PAGES[page].title}</h1><p>Every save is kept. Bringing one back saves it as the newest, so nothing is lost.</p>
<ul class="entries">${list.map((v, i) => html`<li><strong>${when(v.at)}</strong>${i ? '' : ' (showing now)'}<span>${v.who}</span><a href="/herd/pages/${page}/${v.id}">Look at it</a></li>`)}
<li><strong>The original</strong>${list.length ? '' : ' (showing now)'}<span>From the Squarespace site</span><a href="/herd/pages/${page}/0">Look at it</a></li></ul><p><a class="button" href="${PAGES[page].path}">Back to the page</a></p>`, { herder: true });
