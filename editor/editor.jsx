// The page editor for Home, About and Contact, built on Puck (https://puckeditor.com). `npm run build:editor` turns this into public/editor/.
// It only edits. The server checks and cleans everything again when it's saved, and visitors never load any of this.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Puck, usePuck, FieldLabel, RichTextMenu } from '@puckeditor/core';
import '@puckeditor/core/no-external.css';
import './editor.css';
import { blocks, TONES, SPACES, BOXES, SHAPES, INSIDE, COLUMNS, slotsOf } from '../src/blocks.js';

const start = JSON.parse(document.getElementById('page-data').textContent);
const photos = new Map(start.photos.map((p) => [p.src, p]));
const missing = { file: { src: '' } };

// ---- Between the saved page and Puck. Puck wants an id on every piece, and the site doesn't.
let made = 0;
const newId = (type) => `${type}-${Date.now().toString(36)}-${(made += 1)}`;
const toPuck = (list) => (list ?? []).map(({ type, ...props }) => ({ type, props: { ...props, id: newId(type), ...Object.fromEntries(slotsOf(type).map((k) => [k, toPuck(props[k])])) } }));
// A ready-made start is an ordinary section once it's on the page.
const fromPuck = (list) => (list ?? []).map(({ type: named, props: { id, ...props } }) => { const type = READY[named] ? 'Section' : named; return { type, ...props, ...Object.fromEntries(slotsOf(type).map((k) => [k, fromPuck(props[k])])) }; });
const pageOf = (data) => ({ hero: start.content.hero ? data.root?.props?.hero ?? data.root?.hero : null, blocks: fromPuck(data.content) });

// ---- Photos are shrunk here first, which also drops the location a phone saves in them.
async function upload(file) {
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url;
    try { await img.decode(); } catch { throw new Error('That file couldn’t be opened as a photo. Try a JPG or PNG.'); }
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const as = (type) => new Promise((done) => { c.toBlob(done, type, 0.82); });
    let blob = await as('image/webp'); if (blob?.type !== 'image/webp') blob = await as('image/jpeg');
    let res; try { res = await fetch(`/herd/pages/photo?w=${c.width}&h=${c.height}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob }); } catch { throw new Error('The photo didn’t upload. Check your connection and try again.'); }
    if (res.redirected) throw new Error('You’ve been signed out. Sign in again in another tab, then add the photo again.');
    const got = await res.json().catch(() => ({ error: 'The photo didn’t upload. Try again.' }));
    if (got.error) throw new Error(got.error);
    photos.set(got.src, { src: got.src, width: c.width, height: c.height, file: { src: `/photo/${got.src.slice(1)}` } });
    return got.src;
  } finally { URL.revokeObjectURL(url); }
}

function PhotoField({ field, value, onChange, id }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [picking, setPicking] = useState(false), input = useRef(null);
  // The panel keeps its own copy, because Puck hands a change back a moment later. Changes it hands back that came from here are skipped, so a quick second change isn't lost.
  const [p, setP] = useState(value ?? {}), now = useRef(p), mine = useRef([]);
  useEffect(() => { const k = JSON.stringify(value ?? {}), at = mine.current.indexOf(k); if (at >= 0) { mine.current.splice(0, at + 1); return; } mine.current = []; now.current = value ?? {}; setP(now.current); }, [value]);
  const put = (x) => { now.current = x; mine.current.push(JSON.stringify(x)); setP(x); onChange(x); }, set = (more) => put({ ...now.current, ...more });
  const shown = photos.get(p.src), [left, top] = p.focus ?? [50, 50];
  const add = async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    setBusy(true); setError('');
    try { put({ src: await upload(file), alt: '' }); setPicking(false); } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return <div className="photo-field"><FieldLabel label={field.label ?? 'Photo'} el="div">
    {shown && <img className="thumb" src={shown.file.src} alt="" style={{ aspectRatio: SHAPES[p.shape], objectPosition: `${left}% ${top}%` }} />}
    <div className="row"><button type="button" disabled={busy} onClick={() => input.current.click()}>{busy ? 'Adding…' : 'Add from this device'}</button>
      <button type="button" aria-expanded={picking} onClick={() => setPicking(!picking)}>{picking ? 'Close' : 'Use one we have'}</button></div>
    <input ref={input} type="file" accept="image/*" hidden onChange={add} aria-label="Add a photo" />
    {error && <p className="error" role="alert">{error}</p>}
    {picking && <ul className="shelf">{[...photos.values()].map((x) => <li key={x.src}><button type="button" aria-pressed={x.src === p.src} aria-label={`Use photo ${x.src}`} onClick={() => { put({ src: x.src, alt: x.src === p.src ? p.alt : '' }); setPicking(false); }}><img src={x.file.src} alt="" loading="lazy" /></button></li>)}</ul>}
    {shown && <>
      <label>What it shows, for people who can’t see it<textarea rows={2} maxLength={300} value={p.alt ?? ''} onChange={(e) => set({ alt: e.target.value })} /></label>
      <label>Shape<select value={p.shape ?? ''} onChange={(e) => set({ shape: e.target.value || undefined })}><option value="">As it is</option><option value="square">Square</option><option value="classic">Classic (3:2)</option><option value="wide">Wide (16:9)</option><option value="tall">Tall (3:4)</option></select></label>
      {(p.shape || field.always) && <><label>Show more of the left or right<input type="range" min="0" max="100" value={left} onChange={(e) => set({ focus: [Number(e.target.value), top] })} /></label>
        <label>Show more of the top or bottom<input type="range" min="0" max="100" value={top} onChange={(e) => set({ focus: [left, Number(e.target.value)] })} /></label></>}
    </>}
  </FieldLabel></div>;
}

const videoId = (x) => /(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})(?![\w-])/.exec(x)?.[1] ?? (/^[\w-]{11}$/.test(x.trim()) ? x.trim() : '');
function VideoField({ field, value, onChange }) {
  const [typed, setTyped] = useState(value ? `https://youtu.be/${value}` : ''), bad = typed.trim() && !videoId(typed);
  return <FieldLabel label={field.label}><input className="plain" type="text" value={typed} aria-invalid={Boolean(bad)} onChange={(e) => { setTyped(e.target.value); onChange(videoId(e.target.value)); }} />
    {bad && <p className="error" role="alert">That doesn’t look like a YouTube link.</p>}</FieldLabel>;
}
const okLink = (x) => !x || /^(https?:\/\/[^/\s]\S*|mailto:\S+@\S+|tel:[+\d().-]+|\/(?!\/)\S*|#[\w-]+)$/i.test(x);
// People leave off https:// and mailto:, so those are filled in when they move on.
const fixLink = (x) => { const s = x.trim(); return okLink(s) ? s : /^[^\s@/]+@[^\s@/]+\.\w+$/.test(s) ? `mailto:${s}` : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) ? `https://${s}` : s; };
function LinkField({ field, value, onChange }) {
  return <FieldLabel label={field.label}><input className="plain" type="text" value={value ?? ''} placeholder="https://… or /songs" onChange={(e) => onChange(e.target.value)} onBlur={(e) => onChange(fixLink(e.target.value))} />
    {!okLink(value) && <p className="error" role="alert">That link won’t work. Paste a whole web address, or a page here like /songs.</p>}</FieldLabel>;
}
const custom = (Field, label, more) => ({ type: 'custom', label, ...more, render: (props) => <Field {...props} field={{ label, ...more }} /> });

// ---- Text, with only the formatting the site keeps
const AddLink = ({ editor }) => {
  const on = editor?.isActive('link');
  return <RichTextMenu.Control title={on ? 'Remove link' : 'Link'} active={on} icon={<b className="linkmark">{on ? 'Unlink' : 'Link'}</b>} onClick={() => {
    if (on) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
    const { from, to } = editor.state.selection;
    if (from === to) { window.alert('Select the words you want to link first.'); return; }
    const href = fixLink(window.prompt('Where should it go? Paste a web address, or type a page here like /songs.') ?? '');
    if (!href) return;
    if (!okLink(href)) { window.alert('That link won’t work. Paste a whole web address, or a page here like /songs.'); return; }
    editor.chain().focus().setTextSelection({ from, to }).setLink({ href }).run();
  }} />;
};
const menu = ({ editor }) => <RichTextMenu>
  <RichTextMenu.Group><RichTextMenu.HeadingSelect /></RichTextMenu.Group>
  <RichTextMenu.Group><RichTextMenu.Bold /><RichTextMenu.Italic /><AddLink editor={editor} /></RichTextMenu.Group>
  <RichTextMenu.Group><RichTextMenu.BulletList /><RichTextMenu.OrderedList /></RichTextMenu.Group>
  <RichTextMenu.Group><RichTextMenu.AlignLeft /><RichTextMenu.AlignCenter /><RichTextMenu.AlignRight /></RichTextMenu.Group>
</RichTextMenu>;
const words = (label) => ({ type: 'richtext', label, contentEditable: true, renderMenu: menu, renderInlineMenu: menu,
  options: { heading: { levels: [1, 2, 3] }, blockquote: false, code: false, codeBlock: false, strike: false, underline: false, horizontalRule: false, link: { openOnClick: false, HTMLAttributes: { target: null, rel: null } } } });
// The site marks centered text with a class, and the editor does it with a style.
const forEditor = (html) => (html ?? '').replace(/<(p|h[123]) class="(center|right)">/g, '<$1 style="text-align: $2">');
const forSite = (html) => (typeof html === 'string' ? html : '').replace(/<(p|h[123])([^>]*?) style="[^"]*text-align:\s*(center|right)[^"]*"([^>]*)>/g, '<$1 class="$3">');
const RICH = { Text: ['html'], Where: ['html'], Setlists: ['html', 'more'], Questions: ['html'] };
const eachText = (list, change) => list.map((b) => ({ ...b, ...Object.fromEntries((RICH[b.type] ?? []).map((k) => [k, change(b[k])])), ...(b.type === 'Questions' && { items: (b.items ?? []).map((q) => ({ ...q, html: change(q.html) })) }), ...Object.fromEntries(slotsOf(b.type).map((k) => [k, eachText(b[k] ?? [], change)])) }));

// ---- The pieces
const pick = (label, options, type = 'select') => ({ type, label, options: options.map(([value, text]) => ({ value, label: text })) });
const from = (list, first) => [...(first ? [first] : []), ...Object.entries(list)];
const yes = (label, on, off) => pick(label, [[false, off], [true, on]], 'radio');
const tone = { tone: pick('Background', from(TONES), 'radio'), space: pick('Height', from(SPACES, ['', 'Normal']), 'radio') };
const side = pick('Position', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], 'radio');
const slot = (type) => ({ type: 'slot', allow: INSIDE[type] });
const React_h = (tag, props, ...kids) => React.createElement(tag, props, ...kids);
const look = blocks(React_h, {
  editing: true, latest: start.latest, signup: start.signup ? <div inert dangerouslySetInnerHTML={{ __html: start.signup }} /> : null,
  rich: (v) => v, slot: (Inside, className, key) => (Inside ? <Inside key={key} className={className} minEmptyHeight={90} /> : null),
  photo: (src) => { const p = photos.get(src) ?? missing; return { ...p.file, width: p.width, height: p.height }; },
});
const piece = (type, label, fields, defaultProps) => ({ label, fields, defaultProps, inline: true, render: ({ puck, ...props }) => look[type]({ ...props, ref: puck.dragRef }) });
const put = (type, props) => ({ type, props });
const text = (html) => put('Text', { html });

const components = {
  Section: piece('Section', 'Empty section', { inside: slot('Section'), ...tone }, { tone: 'light', space: '', inside: [] }),
  Where: piece('Where', 'When and where', { html: words('Text above'), places: { type: 'array', label: 'Places', getItemSummary: (x) => [x.day, x.at].filter(Boolean).join(': ') || 'New place', defaultItemProps: { slug: '', day: 'Day', what: 'What', at: 'Place', address: '' },
    arrayFields: { day: { type: 'text', label: 'Day' }, what: { type: 'text', label: 'What' }, at: { type: 'text', label: 'Place' }, address: { type: 'text', label: 'Address' }, slug: pick('Link to past setlists', [['', 'No link'], ...start.sings.map((s) => [s.slug, s.name])]) } }, ...tone },
  { tone: 'light', space: '', html: '<h2>When and where</h2>', places: [{ slug: '', day: 'Day', what: 'What', at: 'Place', address: '' }] }),
  Setlists: piece('Setlists', 'Latest setlists', { html: words('Text above'), more: words('Text below'), ...tone }, { tone: 'pale', space: '', html: '<h2>What we’ve been singing</h2>', more: '<p><a href="/setlists">See all setlists</a></p>' }),
  Questions: piece('Questions', 'Questions and answers', { html: words('Text above'), items: { type: 'array', label: 'Questions', getItemSummary: (x) => x.q || 'New question', defaultItemProps: { q: 'New question', html: '<p>The answer.</p>' }, arrayFields: { q: { type: 'text', label: 'Question', contentEditable: true }, html: words('Answer') } }, ...tone },
    { tone: 'dark', space: '', html: '<h2>Questions</h2>', items: [{ q: 'New question', html: '<p>The answer.</p>' }] }),
  Text: piece('Text', 'Text', { html: words('Text') }, { html: '<p>Write something here.</p>' }),
  Photo: piece('Photo', 'Photo', { photo: custom(PhotoField, 'Photo'), width: pick('Size', [[100, 'Full width'], [75, 'Three quarters'], [50, 'Half'], [33, 'A third']]), side }, { photo: null, width: 100, side: 'left' }),
  Video: piece('Video', 'YouTube video', { video: custom(VideoField, 'YouTube link') }, { video: '' }),
  Button: piece('Button', 'Button', { label: { type: 'text', label: 'Words on it' }, href: custom(LinkField, 'Where it goes'), primary: yes('Style', 'Filled', 'Outline'), side }, { label: 'New button', href: '', primary: false, side: 'left' }),
  Columns: {
    ...piece('Columns', 'Columns', { count: pick('How many', [[2, '2'], [3, '3'], [4, '4']], 'radio'), split: pick('Widths', [[6, 'Equal'], [8, 'Left is wider'], [9, 'Left is much wider'], [4, 'Right is wider'], [3, 'Right is much wider'], [7, 'Left is a little wider'], [5, 'Right is a little wider']]), middle: yes('Line up', 'In the middle', 'At the top'), swap: yes('On phones', 'Right column first', 'Left column first'), ...Object.fromEntries(COLUMNS.map((c) => [c, slot('Columns')])) },
      { count: 2, split: 6, middle: false, swap: false, one: [], two: [], three: [], four: [] }),
    resolveFields: (data, { fields }) => { if ((data.props.count ?? 2) === 2) return fields; const { split, swap, ...rest } = fields; return rest; },
  },
  Box: piece('Box', 'Box', { box: pick('Color', from(BOXES), 'radio'), inside: slot('Box') }, { box: 'white', inside: [] }),
  // Ready-made starts. Each one becomes an ordinary section as soon as it's dropped in.
};
const READY = {
  PhotoBeside: ['Text beside a photo', () => [put('Columns', { ...components.Columns.defaultProps, middle: true, one: [text('<h2>New heading</h2><p>Write something here.</p>')], two: [put('Photo', { ...components.Photo.defaultProps })] })]],
  JustText: ['Heading and text', () => [text('<h2>New heading</h2><p>Write something here.</p>')]],
  Boxes: ['Three boxes', () => [put('Columns', { ...components.Columns.defaultProps, count: 3, ...Object.fromEntries(COLUMNS.slice(0, 3).map((c, i) => [c, [put('Box', { box: 'white', inside: [text(`<h3>${['First', 'Second', 'Third'][i]} box</h3><p>Write something here.</p>`)] })]])) })]],
  Banner: ['Big photo', () => [put('Photo', { ...components.Photo.defaultProps })]],
};
for (const [k, [label, inside]] of Object.entries(READY)) components[k] = { ...components.Section, label, defaultProps: { tone: 'light', space: '', inside: inside() } };

// ---- The page around them
const names = { short: 'Short', '': 'Normal', tall: 'Tall' }, places = { left: 'Left', '': 'Center', right: 'Right' };
const hero = start.content.hero && { type: 'object', label: 'Top of the page', objectFields: { title: { type: 'text', label: 'Big title' }, text: { type: 'textarea', label: 'Line under the title' }, photo: custom(PhotoField, 'Photo', { always: true }), height: pick('Height', Object.entries(names), 'radio'), place: pick('Words', Object.entries(places), 'radio') } };
const Root = ({ children, hero: h }) => <>
  <header className={`site${h ? ` over${h.height ? ` ${h.height}` : ''}${h.place ? ` at-${h.place}` : ''}` : ''}`}>
    {h && look.img(h.photo ?? {}, { sizes: '100vw', eager: true })}
    <div className="top"><span className="brand">Twin Cities Pub Sings</span></div>
    {h && <div className="hero"><h1>{h.title}</h1><p>{h.text}</p></div>}
  </header>
  <main className="wide"><div id="sections">{children}</div></main>
  {start.form && <p className="note">The message form shows here on the real page.</p>}
</>;
const config = {
  root: { fields: hero ? { hero } : {}, render: Root },
  components,
  categories: { ready: { title: 'Sections', components: ['PhotoBeside', 'JustText', 'Boxes', 'Banner', 'Questions', 'Where', 'Setlists', 'Section'] }, pieces: { title: 'Pieces to put in a section', components: ['Text', 'Photo', 'Video', 'Button', 'Columns', 'Box'] } },
};
// Whole sections go on the page, and pieces go inside them. A piece dropped straight on the page gets a section of its own.
const TOP = new Set(['Section', 'Where', 'Setlists', 'Questions']);
const wrapLoose = (list) => list.map((b) => (TOP.has(b.type) ? b : { type: 'Section', tone: 'light', inside: [b] }));

// ---- Saving
const fingerprint = (data) => JSON.stringify(wrapLoose(eachText(pageOf(data).blocks, forSite))) + JSON.stringify(data.root?.props?.hero ?? null);
let dirty = false;
function Save() {
  const { appState } = usePuck(), [say, setSay] = useState(''), [busy, setBusy] = useState(false), first = useRef(null), now = fingerprint(appState.data);
  first.current ??= now;
  const changed = now !== first.current;
  useEffect(() => { dirty = changed; }, [changed]);
  const save = async () => {
    setBusy(true); setSay('');
    try {
      const page = pageOf(appState.data), content = { hero: page.hero, blocks: wrapLoose(eachText(page.blocks, forSite)) };
      const res = await fetch(`/herd/pages/${start.page}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base: start.base, content }) });
      if (res.redirected) throw new Error('You’ve been signed out. Sign in again in another tab, then press Save again here.');
      const got = await res.json(); if (got.error) throw new Error(got.error);
      dirty = false; window.location.href = `${start.path}?saved=1`;
    } catch (e) { setSay(e instanceof TypeError || e instanceof SyntaxError ? 'It didn’t save. Check your connection and press Save again.' : e.message); setBusy(false); }
  };
  return <div className="saving">{say && <p className="error" role="alert">{say}</p>}<a href={start.path}>Leave</a><button type="button" className="save" disabled={busy || !changed} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></div>;
}
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// The preview is its own small window, so the site's styles go in there and not on the editor.
function Frame({ children, document: doc }) {
  useEffect(() => {
    if (!doc || doc.getElementById('site-style')) return;
    const link = doc.createElement('link'); link.id = 'site-style'; link.rel = 'stylesheet'; link.href = start.siteStyle; doc.head.prepend(link);
    doc.documentElement.lang = 'en'; doc.body.classList.add('in-editor');
  }, [doc]);
  return <>{children}</>;
}
// On a phone Puck folds its top bar away, so Save gets a place of its own at the bottom.
const overrides = { headerActions: () => <div className="wide-only"><Save /></div>, iframe: Frame, puck: ({ children }) => <>{children}<div className="phone-only"><Save /></div></> };
const data = { content: toPuck(eachText(start.content.blocks, forEditor)), root: { props: start.content.hero ? { hero: { height: '', place: '', ...start.content.hero } } : {} } };
const wide = window.innerWidth > 900;
createRoot(document.getElementById('editor')).render(<Puck config={config} data={data} overrides={overrides} headerTitle={`Editing ${start.title}`} height="100dvh"
  ui={{ leftSideBarVisible: wide, rightSideBarVisible: wide }}
  viewports={[{ width: 390, height: 'auto', label: 'Phone', icon: 'Smartphone' }, { width: 820, height: 'auto', label: 'Tablet', icon: 'Tablet' }, { width: 1280, height: 'auto', label: 'Computer', icon: 'Monitor' }]} />);
