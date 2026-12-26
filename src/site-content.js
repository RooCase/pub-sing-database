// What Home, About and Contact say, and the checks on anything saved to them. Pages are lists of sections, edited on the page itself.
import { TONES, SPACES, BOXES, SHAPES, SIDES, COLUMNS, INSIDE, slotsOf } from './blocks.js';
const all = async (stmt) => (await stmt.all()).results;
export const PAGES = { home: { title: 'Home', path: '/' }, about: { title: 'About', path: '/about' }, contact: { title: 'Contact', path: '/contact' } };

// The pages as they came from the Squarespace site.
const ICE_BAR = { src: 'ice-bar', alt: 'A packed pub listening to a singer under red and green neon signs.' };
export const ORIGINAL = {
  home: { hero: { title: 'Twin Cities Pub Sings, Minneapolis – St. Paul', text: 'Come join us on Monday nights, when we sing in local pubs (and outdoors in a park once a month, weather permitting).', photo: { src: 'merlins', alt: '' } }, sections: [
    { type: 'where', tone: 'light', html: '<h2>Pub sing locations, times and general rules</h2><p>All sings run from 7:00 pm to 9:00 pm (with a 10–15 minute break in the middle) on the following days each month:</p>', places: [
      { slug: 'west-end', day: '1st Monday', what: 'Sea Shanty Sing', at: 'The Local West End', address: '1607 Park Pl. Blvd., St. Louis Park, MN 55416' },
      { slug: 'dubliner', day: '2nd Monday', what: 'Sea Shanty Sing', at: 'The Dubliner Pub', address: '2162 University Ave W, St. Paul, MN 55114' },
      { slug: 'merlins', day: '3rd Monday', what: 'General-Purpose Pub Sing', at: 'Merlin’s Rest Pub', address: '3601 E. Lake St., Minneapolis, MN 55406' },
      { slug: 'wabun', day: '4th Monday', what: 'Outdoor Sing (weather permitting)', at: 'Wabun Picnic Area', address: '4655 46th Ave. S., Minneapolis, MN 55406' }] },
    { type: 'text', tone: 'light', side: 'right', html: "<h3>Rules and guidelines</h3><ol><li>We don’t sing from songbooks. They’re great references, but we lead songs from memory (or from a cheat sheet or phone if we need it).</li><li>No instruments. This is for two reasons: no breaks for retuning, and also it keeps the focus on the people leading the songs. In sings where someone accompanies with a guitar or piano, they quickly end up running the sing. No points deducted, but it’s not what we do.</li><li>As many people as possible take a turn, and then if there’s time, we do repeats. Songherder’s choice if there’s not enough time to go all the way around a second time.</li><li>How the singers are put in order is up to the songherder. Sometimes, it’s in the order they got on the list; other times, it’s arranged by the songherder for balance; and still other times, it’s a circle around the room. Songherder’s choice.</li><li>Sing songs with a chorus or repeat a bit. There are a few event-specific exceptions, like our traditional closer at the Dubliner, “A Seaman’s Hymn” by A.L. Lloyd.</li></ol>", photo: { src: 'wabun', alt: 'Singers in coats around lantern-lit picnic tables at an outdoor night sing.' } },
    { type: 'setlists', tone: 'pale', html: '<h2>What we’ve been singing</h2>', more: '<p>Every list we have goes back to 2012. <a href="/setlists">See all setlists</a>, or look up <a href="/songs">songs</a> and <a href="/singers">singers</a>.</p>' },
    { type: 'text', tone: 'dark', side: 'right', html: "<h2>Our history</h2><p>Back in 2009, a band called The Eddies on the River had been performing sea shanties for 10 years, long before it was cool. Then one day, Nat Case saw the Eddies perform, loved their songs, and asked them if they’d ever thought of hosting shanty sings so their fans could get up and lead songs too.</p><p><a class=\"button\" href=\"/about\">Read our history</a></p>", photo: ICE_BAR },
    { type: 'text', tone: 'light', side: 'left', html: "<h2>YouTube and Facebook</h2><p>Erik (the owner of the YouTube channel “Salty Dog Shanty”) has taken a great deal of time over the years recording us singing at the pub. He records several songs a session, picks his favorites and uploads them to YouTube. It’s a great resource for learning the songs we sing and generally seeing, hearing and finding out more about what our community does!</p><p><a class=\"button primary\" href=\"https://www.youtube.com/@Saltydogshanty/featured\">YouTube: Salty Dog Shanty</a></p><p><a class=\"button primary\" href=\"https://www.facebook.com/groups/334574405544\">Facebook: Second Monday Shanty Sing</a></p><p><a class=\"button primary\" href=\"https://www.facebook.com/groups/MerlinsSings/\">Facebook: Merlins Rest Pub Sing (also Wabun)</a></p>", video: 'OBmrAIfvfoQ' },
    { type: 'faq', tone: 'dark', html: '<h2>Frequently asked questions</h2>', items: [
      { q: "What the heck is a pub sing and a sea shanty?!", html: "<p>A pub sing is a public event where people get together in a bar to take turns leading a song while the crowd sings along with them. It’s not a band or karaoke: there are no machines, instruments, or songbooks, just people lifting their voices in song. It’s old-school social singing, like people have been doing all down through history. The person who organizes a pub sing is the songherder, who wrangles the individuals who want to sing into a working order for the evening. We have a crew of songherders who take turns running pub sings, and the people who get up and lead songs change every week, based on who is present and who wants to lead.</p><p>A sea shanty is a traditional song that sailors down through history sang together to help keep them working in time with each other, hauling on ropes or heaving at the capstan to hoist the anchor. Field workers and other laborers have similar traditions of singing songs to keep them working together too. Sailors also sang forebitters, which are songs they sang while off duty to pass the time, tell stories, and warn one another of the dangers they faced at sea and ashore. We sing shanties, forebitters, and modern songs of the sea.</p>" },
      { q: "How does anyone know all these songs?", html: "<p>Some people have been coming to the sings for many years, others have backgrounds in folk singing or other musical traditions, and still others may know some sea shanties from video games, movies, or TV programs.</p><p>Everyone starts somewhere, and no one will be upset if you ask what a certain song is called so you can pull up the lyrics and sing along.</p>" },
      { q: "Where do I go to find what was sung on a given night?", html: "<p>At every sing, the songherder makes a list of who wants to sing and in what order. Afterward, the list goes up here, under <a href=\"/setlists\">The Music</a>, and on the <a href=\"https://www.facebook.com/groups/334574405544\">Second Monday Shanty Sing</a> or <a href=\"https://www.facebook.com/groups/MerlinsSings/\">Merlins Rest Pub Sing (also Wabun)</a> Facebook page.</p>" },
      { q: "If I have never led a song before, can I lead one? What are the rules? How will I know if everyone knows the song?", html: "<p>Anyone can lead a song. The important thing is that it should have a chorus for the rest of the group to sing or hum along with. See the <a href=\"#where\">rules and guidelines</a> for more details. If you are concerned that the group may not know a song you want to lead, you can always ask the group or the songherder beforehand, but we know a lot of songs and learn new ones fast, so usually you can just start right in and sing!</p>" }] }] },
  about: { hero: null, sections: [{ type: 'text', tone: 'light', side: 'right', html: "<h1>Singing every Monday!</h1><h2>A short history of Twin Cities Pub Sings</h2><p>Back in 2009, a band called The Eddies on the River had been performing sea shanties for 10 years, long before it was cool. Then one day, Nat Case saw the Eddies perform, loved their songs, and asked them if they’d ever thought of hosting shanty sings so their fans could get up and lead songs too. The Eddies said yes, they’d thought about it but never gotten around to it, so they thanked Nat for the nudge and in October of that year, Phil Platt from the Eddies hosted the very first Second Monday Shanty Sing at the Dubliner Pub in St. Paul.</p><p>Word spread among local singers, and soon, the shanty sings were attracting not just Eddies fans but shape note singers, Morris dancers, choir people, historical reenactors (who really knew their shanties), and other singers from all over the Twin Cities. Then in 2010, Nat started the Third Monday Pub Sing at Merlins Rest in Minneapolis, where they branched out from shanties and welcomed people to sing any kind of song they wanted, as long as it had a chorus everyone could sing along with.</p><p>Lots more singing ensued over the years, and when the bars shut down during the pandemic, some sang on Zoom while a band of guerilla pub singers gathered out back of the Dubliner and sang around a fire pit on cold winter nights. Then, The Wellerman came and sea shanties exploded online, and the guerilla pub singers suddenly found themselves surrounded by socially distanced young folks, marveling at these historical relics belting out shanties from centuries ago. We also started a Fourth Monday outdoor sing at Wabun Park, and when they reopened all the bars and we had our homecoming shanty sing back at the Dub, the place was packed with singers new and old, celebrating the return of real-live pub singing and creating the most enthusiastic harmonies you’ll ever hear in a bar.</p><p>Then in 2025, local media finally got wind of us. An article in Axios Twin Cities, an interview with songherder Doug McNair on WCCO Radio, and a Maury’s Stories TV feature on Channel 9 brought us to the attention of the public—and we were immediately swamped with singers eager to join in. Other pubs took notice, too, and we were soon invited to start a First Monday Pub Sing at The Local West End in St. Louis Park. That brought us to where we are today—singing together almost every Monday night and bringing in new singers from all across the Cities.</p><p>And most important, over the past 17 years, we’ve built a community and a tradition of singing that just keep growing stronger. The Eddies have retired but still show up once in a while, the next generation of songherders is leading us into the future, and a third generation of young singers is bringing major energy and stepping up to help run the sings. And you can hear us singing all the way back down the years on our YouTube channel at <a href=\"https://www.youtube.com/@Saltydogshanty/featured\">Salty Dog Shanty</a>.</p><p>Please come join us and add your voice to this great tradition of pub singing. Sláinte!</p><p>-Doug</p><p><a class=\"button\" href=\"/#where\">Where and when we sing</a></p><p><a class=\"button\" href=\"/contact\">Ask a question</a></p>", photo: ICE_BAR }] },
  contact: { hero: null, sections: [{ type: 'text', tone: 'pale', side: 'right', html: "<h1>If you have a question, feel free to reach out!</h1><p>You can also ask in a Facebook group:</p><p><a class=\"button\" href=\"https://www.facebook.com/groups/334574405544\">Second Monday Shanty Sing</a></p><p><a class=\"button\" href=\"https://www.facebook.com/groups/MerlinsSings/\">Merlins Rest Pub Sing (also Wabun)</a></p>" }] },
};

// Rebuilds formatted text from a short list of allowed tags. Nothing typed or pasted is ever passed through as it came.
const SAME = { b: 'strong', strong: 'strong', i: 'em', em: 'em', div: 'p', p: 'p', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h3', ul: 'ul', ol: 'ol', li: 'li', a: 'a', br: 'br' };
const BLOCK = new Set(['p', 'h1', 'h2', 'h3']), LIST = new Set(['ul', 'ol']);
const text = (x) => x.replace(/&nbsp;|\u00a0/g, ' ').replace(/&(?!(?:[a-z]{2,8}|#\d{1,6});)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function link(attrs) {
  const get = (name) => { const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')); return m ? m[1] ?? m[2] : ''; };
  const href = safeLink(get('href').replace(/&amp;/g, '&')), kind = /\bbutton\b/.test(get('class')) ? (/\bprimary\b/.test(get('class')) ? ' class="button primary"' : ' class="button"') : '';
  return href && `<a${kind} href="${href.replace(/&/g, '&amp;')}">`;
}
// A web, email or phone address, or a place on this site. Anything else, such as javascript:, comes back empty.
export function safeLink(x) {
  const s = String(x ?? '').trim();
  return s.length <= 1000 && !/[\s"'<>\\`]/.test(s) && /^(https?:\/\/[^/]|mailto:[^@]+@|tel:\+?[\d().-]+$|\/(?!\/)|#[\w-]+$)/i.test(s) ? s : '';
}
export function cleanHtml(input) {
  const out = [], stack = [], has = (t) => stack.includes(t), shut = (n) => { while (stack.length > n) out.push(`</${stack.pop()}>`); };
  const open = (t, tag = `<${t}>`) => { stack.push(t); out.push(tag); };
  // Text and links always sit in a paragraph, heading or list item.
  const ready = () => { if (LIST.has(stack.at(-1))) open('li'); else if (!stack.length) open('p'); };
  for (const [whole, , slash, name, attrs, words] of String(input ?? '').slice(0, 40_000).matchAll(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|([^<]+)|</gi)) {
    if (words !== undefined || whole === '<') { if (whole.trim() || (stack.length && !LIST.has(stack.at(-1)))) { ready(); out.push(text(whole)); } continue; }
    const tag = SAME[name?.toLowerCase()];
    if (!tag) continue;
    if (tag === 'br') { if (stack.length && !LIST.has(stack.at(-1))) out.push('<br>'); continue; }
    if (slash) { const at = stack.lastIndexOf(tag); if (at >= 0 && !(tag === 'p' && has('li'))) shut(at); continue; }
    if (BLOCK.has(tag)) { if (!has('li')) { shut(0); const side = /\bclass\s*=\s*["'][^"']*\b(center|right)\b/i.exec(attrs)?.[1].toLowerCase(); open(tag, side ? `<${tag} class="${side}">` : undefined); } }
    else if (LIST.has(tag)) { shut(0); open(tag); }
    else if (tag === 'li') { const at = stack.findIndex((t) => LIST.has(t)); if (at < 0) { shut(0); open('ul'); } else shut(at + 1); open('li'); }
    else if (!has(tag)) { const made = tag === 'a' ? link(attrs) : `<${tag}>`; if (made) { ready(); open(tag, made); } }
  }
  shut(0);
  let html = out.join(''), was;
  do { was = html; html = html.replace(/<(p|h1|h2|h3|li|ul|ol|strong|em)(?: class="\w+")?>(?:\s|<br>)*<\/\1>|<a [^>]*>(?:\s|<br>)*<\/a>/g, '').replace(/(?:<br>|\s)+(<\/(?:p|h1|h2|h3|li)>)/g, '$1'); } while (html !== was);
  return html;
}

const plain = (x, max) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const BUILT_IN = { merlins: [1500, 2000], wabun: [1100, 1467], 'ice-bar': [960, 540], crowd: [1500, 560] };
export async function photoSize(db, src) {
  if (Object.hasOwn(BUILT_IN, src)) return BUILT_IN[src];
  const id = Number(/^u(\d{1,9})$/.exec(src)?.[1] ?? 0), p = id && await db.prepare('SELECT width, height FROM site_photos WHERE id = ?').bind(id).first();
  return p ? [p.width, p.height] : null;
}
// Pages used to be lists of fixed sections. This turns one of those into the pieces the editor works with, so old versions still open.
const isButton = /<p(?: class="(\w+)")?><a class="button( primary)?" href="([^"]*)">([^<]*)<\/a><\/p>/;
const plainText = (x) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function pieces(words) {
  const out = []; let rest = words ?? '', m;
  while ((m = isButton.exec(rest))) {
    if (m.index) out.push({ type: 'Text', html: rest.slice(0, m.index) });
    out.push({ type: 'Button', label: plainText(m[4]), href: plainText(m[3]), ...(m[2] && { primary: true }), ...(m[1] && { side: m[1] }) });
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) out.push({ type: 'Text', html: rest });
  return out;
}
export function upgrade(content) {
  if (content.blocks) return content;
  const media = (s) => (s.video ? [{ type: 'Video', video: s.video }] : s.photo ? [{ type: 'Photo', photo: s.photo }] : []);
  const blocks = content.sections.map((s) => {
    const look = { tone: s.tone, ...(s.space && { space: s.space }) };
    if (s.type === 'where') return { type: 'Where', ...look, html: s.html, places: s.places };
    if (s.type === 'setlists') return { type: 'Setlists', ...look, html: s.html, more: s.more };
    if (s.type === 'faq') return { type: 'Questions', ...look, html: s.html, items: s.items };
    if (s.type === 'free') return { type: 'Section', ...look, inside: s.blocks.flatMap((b) => { const kids = [...media(b), ...pieces(b.html)]; return b.box ? [{ type: 'Box', box: b.box, inside: kids }] : kids; }) };
    if (s.type === 'tiles') {
      const rows = []; for (let i = 0; i < s.items.length; i += 3) rows.push(s.items.slice(i, i + 3));
      return { type: 'Section', ...look, inside: [...pieces(s.html), ...rows.map((r) => ({ type: 'Columns', count: Math.max(2, r.length), ...Object.fromEntries(COLUMNS.slice(0, Math.max(2, r.length)).map((c, i) => [c, r[i] ? [{ type: 'Box', box: 'white', inside: [...media(r[i]), ...pieces(r[i].html)] }] : []])) }))] };
    }
    const words = pieces(s.html), beside = media(s), flip = s.side === 'left', n = s.split ?? 6;
    if (!beside.length || !words.length) return { type: 'Section', ...look, inside: [...words, ...beside] };
    // A photo on the left still comes after the words on a phone, as it did before.
    return { type: 'Section', ...look, inside: [{ type: 'Columns', count: 2, ...(n !== 6 && { split: flip ? 12 - n : n }), ...(s.middle && { middle: true }), ...(flip && { swap: true }), one: flip ? beside : words, two: flip ? words : beside }] };
  });
  return { hero: content.hero, blocks };
}
export const walk = (list, see) => { for (const b of list ?? []) { see(b); for (const k of slotsOf(b.type)) walk(b[k], see); } };

// A page as sent by the editor, checked and rebuilt from only what's known. Returns a sentence when something's wrong.
export async function checkPage(db, page, given) {
  if (!PAGES[page] || !given || typeof given !== 'object' || !Array.isArray(given.blocks)) return 'That page couldn’t be read.';
  if (!given.blocks.length) return 'A page needs at least one section.';
  if (given.blocks.length > 40) return 'That’s more than 40 sections.';
  const whole = (x, low, high) => (Number.isFinite(Number(x)) ? Math.min(high, Math.max(low, Math.round(Number(x)))) : low), one = (x, list) => (Object.hasOwn(list, x ?? '') ? x : null);
  const list = (x, max) => (Array.isArray(x) ? x : []).slice(0, max);
  const photo = async (p) => {
    const src = plain(p?.src, 20); if (!src || !await photoSize(db, src)) return null;
    const focus = Array.isArray(p.focus) && p.focus.length === 2 ? p.focus.map((x) => whole(x, 0, 100)) : null;
    return { src, alt: plain(p.alt, 300), ...(one(p.shape, SHAPES) && { shape: p.shape }), ...(focus && focus.join() !== '50,50' && { focus }) };
  };
  const slugs = new Set((await all(db.prepare('SELECT slug FROM sings'))).map((s) => s.slug));
  const side = (b) => (SIDES.includes(b.side) && b.side !== 'left' ? { side: b.side } : {});
  let count = 0;
  const inside = async (given, parent) => {
    const kids = [];
    for (const b of list(given, 100)) { if (!INSIDE[parent].includes(b?.type) || b.props) throw new Error('One of the pieces couldn’t be read.'); const kid = await PIECE[b.type](b); if (kid) kids.push({ type: b.type, ...kid }); }
    return kids;
  };
  const PIECE = {
    Text: async (b) => { const html = cleanHtml(b.html); return html && { html }; },
    Photo: async (b) => { const p = await photo(b.photo); return p && { photo: p, ...(b.width && whole(b.width, 20, 100) < 100 && { width: whole(b.width, 20, 100) }), ...side(b) }; },
    Video: async (b) => (/^[\w-]{11}$/.test(b.video ?? '') ? { video: b.video } : null),
    Button: async (b) => { const label = plain(b.label, 80); return label && { label, href: safeLink(b.href), ...(b.primary === true && { primary: true }), ...side(b) }; },
    Columns: async (b) => {
      const n = whole(b.count ?? 2, 2, 4), cols = {}; let any = false;
      for (const c of COLUMNS.slice(0, n)) { cols[c] = await inside(b[c], 'Columns'); any ||= cols[c].length > 0; }
      const split = b.split ? whole(b.split, 3, 9) : 6;
      return any && { count: n, ...(n === 2 && split !== 6 && { split }), ...(b.middle === true && { middle: true }), ...(b.swap === true && { swap: true }), ...cols };
    },
    Box: async (b) => { const kids = await inside(b.inside, 'Box'); return kids.length && { box: one(b.box, BOXES) ?? 'white', inside: kids }; },
    Section: async (b) => { const kids = await inside(b.inside, 'Section'); return kids.length && { ...look(b), inside: kids }; },
    Where: async (b) => ({ ...look(b), html: cleanHtml(b.html), places: list(b.places, 20).map((x) => ({ slug: slugs.has(x?.slug) ? x.slug : '', day: plain(x?.day, 80), what: plain(x?.what, 120), at: plain(x?.at, 120), address: plain(x?.address, 200) })).filter((x) => x.day || x.what || x.at || x.address) }),
    Setlists: async (b) => ({ ...look(b), html: cleanHtml(b.html), more: cleanHtml(b.more) }),
    Questions: async (b) => ({ ...look(b), html: cleanHtml(b.html), items: list(b.items, 60).map((x) => ({ q: plain(x?.q, 300), html: cleanHtml(x?.html) })).filter((x) => x.q || x.html) }),
  };
  const look = (b) => ({ tone: one(b.tone, TONES) ?? 'light', ...(one(b.space, SPACES) && { space: b.space }) }), blocks = [];
  try {
    for (const b of given.blocks) {
      if (!['Section', 'Where', 'Setlists', 'Questions'].includes(b?.type) || b.props) return 'One of the sections couldn’t be read.';
      const made = await PIECE[b.type](b); if (made) blocks.push({ type: b.type, ...made });
    }
  } catch (e) { if (/couldn’t be read/.test(e.message)) return e.message; throw e; }
  walk(blocks, () => { count += 1; });
  if (count > 400) return 'That page has more than 400 pieces. Take some out and save again.';
  if (!blocks.length) return 'Every section is empty, so nothing was saved.';
  let hero = null;
  if (ORIGINAL[page].hero) { hero = { title: plain(given.hero?.title, 200), text: plain(given.hero?.text, 400), photo: await photo(given.hero?.photo) ?? ORIGINAL[page].hero.photo, ...(['short', 'tall'].includes(given.hero?.height) && { height: given.hero.height }), ...(['left', 'right'].includes(given.hero?.place) && { place: given.hero.place }) }; if (!hero.title) return 'The big title at the top is empty.'; }
  return { hero, blocks };
}
// Every photo there is to choose from: the ones that came with the site, then uploads, newest first.
export const photoList = async (db) => [...(await all(db.prepare('SELECT id, width, height FROM site_photos ORDER BY id DESC LIMIT 200'))).map((p) => ({ src: `u${p.id}`, width: p.width, height: p.height })), ...Object.entries(BUILT_IN).map(([src, [width, height]]) => ({ src, width, height }))];

// Version 0 is the original.
export async function loadPage(db, page, id = null) {
  if (id === 0) return { id: 0, content: upgrade(ORIGINAL[page]) };
  const row = await db.prepare(`SELECT * FROM page_versions WHERE page = ?1 ${id === null ? '' : 'AND id = ?2'} ORDER BY id DESC LIMIT 1`).bind(...(id === null ? [page] : [page, id])).first();
  return row ? { ...row, content: upgrade(JSON.parse(row.content)) } : id === null ? { id: 0, content: upgrade(ORIGINAL[page]) } : null;
}
export const savePage = (db, page, content, who) => db.prepare('INSERT INTO page_versions (page, content, at, who) VALUES (?, ?, ?, ?)').bind(page, JSON.stringify(content), new Date().toISOString(), who).run();
export const versions = (db, page) => all(db.prepare('SELECT id, at, who FROM page_versions WHERE page = ? ORDER BY id DESC LIMIT 200').bind(page));

// Only real photo files, judged by their first bytes rather than what they claim to be.
export function photoType(b) {
  const at = (i, s) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : at(0, 'RIFF') && at(8, 'WEBP') ? 'image/webp' : b[0] === 0x89 && at(1, 'PNG') ? 'image/png' : '';
}
export async function addPhoto(db, bytes, width, height, who) {
  const { results: [{ id }] } = await db.prepare('INSERT INTO site_photos (type, width, height, data, at, who) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').bind(photoType(bytes), width, height, bytes, new Date().toISOString(), who).all();
  return `u${id}`;
}
