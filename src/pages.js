// Draws Home, About and Contact from their pieces, and the page the editor opens in.
import { html, raw } from 'hono/html';
import { asset } from './assets.js';
import { layout, signupForm } from './views.js';
import { PAGES } from './site-content.js';
import { blocks, slotsOf } from './blocks.js';
import { escapeXml } from './text.js';

const WIDTHS = { merlins: [750, 1500], wabun: [600, 1100], 'ice-bar': [600, 960], crowd: [750, 1500] };
export function photoFile(src) {
  const w = WIDTHS[src], at = (x) => asset(`/photos/${src}-${x}.webp`);
  return w ? { src: at(w[1]), srcSet: w.map((x) => `${at(x)} ${x}w`).join(', ') } : { src: `/photo/${src.slice(1)}` };
}
// Makes an element as text. Everything is escaped unless it was made here or has already been cleaned.
const NAMES = { className: 'class' }, VOID = new Set(['img', 'br', 'input']);
const css = (style) => Object.entries(style).map(([k, v]) => `${k.startsWith('--') ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v}`).join(';');
const text = (k) => (k === null || k === undefined || k === false || k === '' ? '' : Array.isArray(k) ? k.map(text).join('') : k.isEscaped ? String(k) : escapeXml(k));
export function element(tag, props, ...kids) {
  let out = `<${tag}`;
  for (const [k, v] of Object.entries(props ?? {})) if (k !== 'key' && k !== 'ref' && v !== undefined && v !== null && v !== false) out += v === true ? ` ${k.toLowerCase()}` : ` ${NAMES[k] ?? k.toLowerCase()}="${escapeXml(k === 'style' ? css(v) : v)}"`;
  return raw(VOID.has(tag) ? `${out}>` : `${out}>${text(kids)}</${tag}>`);
}
function drawer({ sizes, latest, signup }) {
  const make = blocks(element, {
    rich: (v) => raw(v ?? ''), latest, signup: signup ? signupForm() : null,
    slot: (list, className) => element('div', { className }, (list ?? []).map(draw)),
    photo: (src) => { const size = sizes.get(src); return { ...photoFile(src), width: size?.[0], height: size?.[1] }; },
  });
  function draw(b) { return make[b.type](b); }
  return { draw, img: make.img };
}
const contactForm = ({ error = '', f = {} }) => html`<section class="band pale" id="write"><div>${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<h2>Send us a message</h2><form method="post" action="/contact" class="narrow"><label for="name">Name</label><input id="name" name="name" required maxlength="100" autocomplete="name" value="${f.name ?? ''}">
<label for="from">Email</label><input id="from" name="email" type="email" required maxlength="254" autocomplete="email" value="${f.email ?? ''}">
<label for="message">Message</label><textarea id="message" name="message" rows="7" required maxlength="5000">${f.message ?? ''}</textarea>
<div hidden><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div><div class="actions"><button class="primary">Send</button></div></form></div></section>`;


const json = (x) => raw(JSON.stringify(x).replace(/</g, '\\u003c'));
const nameOf = (page) => (page === 'home' ? 'Join the singing community' : PAGES[page].title);
// `mode` is '' for everyone, 'can' for someone who may edit, or { version } when looking at an old one.
export function sitePage(page, { content }, { mode = '', sizes, latest = [], signup = false, form = null, saved = false } = {}) {
  const { draw, img } = drawer({ sizes, latest, signup }), { title } = PAGES[page], h = content.hero;
  const bar = mode === 'can' ? (saved ? html`<div class="bar pagebar"><p role="status"><strong>Saved.</strong> Everyone can see it now.</p></div>` : '')
    : mode.version ? html`<div class="bar pagebar" role="status"><p><strong>${mode.version.id ? `${title} as of ${mode.version.when}` : `The original ${title} page`}.</strong> Only you can see this preview.</p><form method="post" action="/herd/pages/${page}/restore"><input type="hidden" name="id" value="${mode.version.id}"><button class="primary">Bring this version back</button></form><a href="/herd/pages/${page}">Back to versions</a></div>` : '';
  return layout(nameOf(page), html`${bar}<div id="sections">${content.blocks.map(draw)}</div>
${page === 'contact' && form ? contactForm(form) : ''}`,
  { wide: true, editable: mode === 'can' ? page : '', hero: h ? { photo: img(h.photo, { sizes: '100vw', eager: true }), title: h.title, text: h.text, height: h.height, place: h.place } : undefined });
}
// The editor is a small app of its own, so this page has none of the site's styles. They go in the preview instead.
export const editorPage = (page, { id, content }, { photos, latest, signup, sings }) => html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Editing ${PAGES[page].title} | Twin Cities Pub Sings</title>
<link rel="icon" href="${asset('/photos/logo-180.png')}"><link rel="stylesheet" href="${asset('/editor/editor.css')}"></head>
<body><div id="editor"><p class="wait">Opening the editor…</p></div><noscript><p class="wait">The editor needs JavaScript.</p></noscript>
<script type="application/json" id="page-data">${json({ page, title: PAGES[page].title, path: PAGES[page].path, base: id, content, latest, signup: signup ? String(signupForm()) : '', sings, siteStyle: asset('/style.css'), photos: photos.map((p) => ({ ...p, file: photoFile(p.src) })), form: page === 'contact' })}</script>
<script type="module" src="${asset('/editor/editor.js')}"></script></body></html>`;
export const versionsPage = (page, list, when) => layout(`Versions of ${PAGES[page].title}`, html`<h1>Versions of ${PAGES[page].title}</h1><p>Every save is kept. Bringing one back saves it as the newest, so nothing is lost.</p>
<ul class="entries">${list.map((v, i) => html`<li><strong>${when(v.at)}</strong>${i ? '' : ' (showing now)'}<span>${v.who}</span><a href="/herd/pages/${page}/${v.id}">Look at it</a></li>`)}
<li><strong>The original</strong>${list.length ? '' : ' (showing now)'}<span>From the Squarespace site</span><a href="/herd/pages/${page}/0">Look at it</a></li></ul><p><a class="button" href="${PAGES[page].path}">Back to the page</a></p>`, { herder: true });
