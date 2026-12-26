import { longDate } from './text.js';
// How each piece of Home, About and Contact looks. The site and the editor both draw pages with this, so what you see while editing is what visitors get.
// `h` makes an element: React's in the editor, plain HTML on the site. `x` fills in what differs between the two:
//   rich(value)              formatted text
//   slot(value, className)   the pieces inside another piece
//   photo(src)               { src, srcSet, width, height }
//   latest, signup           the newest setlists, and the signup form if signups are open
//   editing                  true in the editor
export const TONES = { light: 'Gray', pale: 'Light gray', dark: 'Black' };
export const SPACES = { snug: 'Snug', roomy: 'Roomy' };
export const BOXES = { white: 'White', gray: 'Gray', black: 'Black' };
export const SHAPES = { square: '1 / 1', classic: '3 / 2', wide: '16 / 9', tall: '3 / 4' };
export const SIDES = ['left', 'center', 'right'];
export const COLUMNS = ['one', 'two', 'three', 'four'];
// What can go inside what.
export const PIECES = ['Text', 'Photo', 'Video', 'Button'];
export const INSIDE = { Section: [...PIECES, 'Columns', 'Box'], Columns: [...PIECES, 'Box'], Box: PIECES };
export const slotsOf = (type) => (type === 'Columns' ? COLUMNS : type === 'Section' || type === 'Box' ? ['inside'] : []);

export const mapTo = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.at, p.address].filter(Boolean).join(', '))}`;
const classes = (...c) => c.filter(Boolean).join(' ');

export function blocks(h, x) {
  const rich = (v) => h('div', { className: 'rich' }, x.rich(v));
  const img = (p, { sizes = '(min-width: 50rem) 34rem, 92vw', eager = false } = {}) => {
    const f = x.photo(p.src), [left, top] = p.focus ?? [50, 50], style = { ...(p.shape && { aspectRatio: SHAPES[p.shape], maxHeight: 'none' }), ...((left !== 50 || top !== 50) && { objectPosition: `${left}% ${top}%` }) };
    return h('img', { src: f.src, srcSet: f.srcSet, sizes: f.srcSet ? sizes : undefined, width: f.width, height: f.height, alt: p.alt ?? '', loading: eager ? undefined : 'lazy', fetchPriority: eager ? 'high' : undefined, style: Object.keys(style).length ? style : undefined });
  };
  // The full-width bands a page is made of.
  const band = (p, id, inner) => h('section', { ref: p.ref, id, className: classes('band', p.tone, p.space) }, inner);
  const stack = (...kids) => h('div', { className: 'in' }, ...kids);
  return {
    img,
    Section: (p) => band(p, undefined, x.slot(p.inside, 'in')),
    Where: (p) => band(p, 'where', stack(rich(p.html), h('ul', { className: 'cards where' }, ...(p.places ?? []).map((s, i) => h('li', { key: i },
      h('strong', null, s.day), h('span', null, s.what), h('span', null, s.at),
      s.address ? h('a', { href: mapTo(s), rel: 'noopener noreferrer', 'aria-label': `Map to ${s.at}, ${s.address}` }, s.address) : null,
      s.slug ? h('a', { href: `/setlists?sing=${s.slug}`, 'aria-label': `Setlists from ${s.at}` }, 'Past setlists') : null))))),
    Setlists: (p) => band(p, undefined, stack(rich(p.html),
      x.latest.length ? h('ul', { className: 'cards' }, ...x.latest.map((l, i) => h('li', { key: i }, h('a', { href: `/setlists/${l.slug}/${l.date}` }, longDate(l.date)), h('span', null, l.venue), h('span', null, `${l.songs} ${l.songs === 1 ? 'song' : 'songs'}`)))) : null,
      rich(p.more), x.signup)),
    Questions: (p) => band(p, 'faq', stack(rich(p.html), h('dl', { className: 'faq' }, ...(p.items ?? []).map((q, i) => h('div', { key: i }, h('dt', null, q.q), h('dd', null, rich(q.html))))))),
    Text: (p) => h('div', { ref: p.ref, className: 'rich' }, x.rich(p.html)),
    Photo: (p) => h('div', { ref: p.ref, className: classes('pic', p.side && `at-${p.side}`), style: p.width && p.width < 100 ? { '--wide': `${p.width}%` } : undefined },
      p.photo?.src ? img(p.photo) : x.editing ? h('div', { className: 'empty' }, 'Choose a photo in the panel') : null),
    Video: (p) => h('div', { ref: p.ref, className: 'video' }, p.video ? h('iframe', { src: `https://www.youtube-nocookie.com/embed/${p.video}`, title: 'YouTube video', loading: 'lazy', allow: 'encrypted-media; picture-in-picture', allowFullScreen: true, referrerPolicy: 'strict-origin-when-cross-origin' })
      : x.editing ? h('div', { className: 'empty' }, 'Paste a YouTube link in the panel') : null),
    Button: (p) => h('p', { ref: p.ref, className: classes('go', p.side && `at-${p.side}`) }, h('a', { className: p.primary ? 'button primary' : 'button', href: p.href || undefined }, p.label)),
    Columns: (p) => {
      const n = p.count ?? 2, share = n === 2 && p.split && p.split !== 6 ? { '--cols': `${p.split}fr ${12 - p.split}fr` } : undefined;
      return h('div', { ref: p.ref, className: classes('cols', `n${n}`, p.middle && 'middle', p.swap && 'swap'), style: share }, ...COLUMNS.slice(0, n).map((c) => x.slot(p[c], 'col', c)));
    },
    Box: (p) => h('div', { ref: p.ref, className: `box box-${p.box ?? 'white'}` }, x.slot(p.inside, 'in')),
  };
}
