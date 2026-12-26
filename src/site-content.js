// What Home, About and Contact say, and the checks on anything saved to them. Pages are lists of sections, edited on the page itself.
const all = async (stmt) => (await stmt.all()).results;
export const PAGES = { home: { title: 'Home', path: '/' }, about: { title: 'About', path: '/about' }, contact: { title: 'Contact', path: '/contact' } };
// How a photo can be cropped, how roomy a section is, and what can sit behind a block of text.
export const SHAPES = { square: '1 / 1', classic: '3 / 2', wide: '16 / 9', tall: '3 / 4' };
export const SPACES = { snug: 'Snug', roomy: 'Roomy' }, BOXES = { white: 'White box', gray: 'Gray box', black: 'Black box' };
export const COLUMNS = 24; // across a free section
export const TONES = { light: 'Gray', pale: 'Light gray', dark: 'Black' };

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
// A page as sent by the editor, checked and tidied. Returns a sentence when something's wrong.
export async function checkPage(db, page, given) {
  if (!PAGES[page] || !given || typeof given !== 'object' || !Array.isArray(given.sections)) return 'That page couldn’t be read.';
  if (!given.sections.length) return 'A page needs at least one section.';
  if (given.sections.length > 40) return 'That’s more than 40 sections.';
  const whole = (x, low, high) => (Number.isFinite(Number(x)) ? Math.min(high, Math.max(low, Math.round(Number(x)))) : low);
  const photo = async (p) => {
    const src = plain(p?.src, 20); if (!src || !await photoSize(db, src)) return null;
    const focus = Array.isArray(p.focus) && p.focus.length === 2 ? p.focus.map((x) => whole(x, 0, 100)) : null;
    return { src, alt: plain(p.alt, 300), ...(Object.hasOwn(SHAPES, p.shape ?? '') && { shape: p.shape }), ...(focus && focus.join() !== '50,50' && { focus }) };
  };
  const slugs = new Set((await all(db.prepare('SELECT slug FROM sings'))).map((s) => s.slug)), sections = [];
  for (const s of given.sections) {
    const tone = Object.hasOwn(TONES, s?.tone) ? s.tone : 'light', html = cleanHtml(s?.html), before = sections.length;
    if (s?.type === 'text') { const p = await photo(s.photo), video = /^[\w-]{11}$/.test(s.video ?? '') ? s.video : ''; if (html || p || video) sections.push({ type: 'text', tone, side: s.side === 'left' ? 'left' : 'right', html, ...(video ? { video } : p && { photo: p }), ...((video || p) && s.split && whole(s.split, 3, 9) !== 6 && { split: whole(s.split, 3, 9) }), ...(s.middle === true && { middle: true }) }); }
    else if (s?.type === 'where') sections.push({ type: 'where', tone, html, places: (Array.isArray(s.places) ? s.places : []).slice(0, 20).map((x) => ({ slug: slugs.has(x?.slug) ? x.slug : '', day: plain(x?.day, 80), what: plain(x?.what, 120), at: plain(x?.at, 120), address: plain(x?.address, 200) })).filter((x) => x.day || x.what || x.at || x.address) });
    else if (s?.type === 'setlists') sections.push({ type: 'setlists', tone, html, more: cleanHtml(s.more) });
    else if (s?.type === 'faq') sections.push({ type: 'faq', tone, html, items: (Array.isArray(s.items) ? s.items : []).slice(0, 60).map((x) => ({ q: plain(x?.q, 300), html: cleanHtml(x?.html) })).filter((x) => x.q || x.html) });
    else if (s?.type === 'tiles') {
      const items = [];
      for (const x of (Array.isArray(s.items) ? s.items : []).slice(0, 24)) { const p = await photo(x?.photo), words = cleanHtml(x?.html); if (words || p) items.push({ html: words, ...(p && { photo: p }), ...(x.w && { w: whole(x.w, 2, 12) }) }); }
      if (html || items.length) sections.push({ type: 'tiles', tone, html, items });
    }
    else if (s?.type === 'free') {
      const blocks = [];
      for (const b of (Array.isArray(s.blocks) ? s.blocks : []).slice(0, 60)) {
        const w = whole(b?.w, 1, COLUMNS), at = { x: whole(b?.x, 0, COLUMNS - w), y: whole(b?.y, 0, 300), w, h: whole(b?.h, 1, 120), z: whole(b?.z, 0, 99) }, words = cleanHtml(b?.html), p = await photo(b?.photo);
        if (/^[\w-]{11}$/.test(b?.video ?? '')) blocks.push({ ...at, video: b.video });
        else if (p) blocks.push({ ...at, photo: p });
        else if (words) blocks.push({ ...at, html: words, ...(Object.hasOwn(BOXES, b.box ?? '') && { box: b.box }), ...(['middle', 'bottom'].includes(b.sit) && { sit: b.sit }) });
      }
      // Top to bottom, then left to right: the order phones and screen readers use.
      const top = Math.min(...blocks.map((b) => b.y)); blocks.sort((a, b) => a.y - b.y || a.x - b.x);
      if (blocks.length) sections.push({ type: 'free', tone, blocks: blocks.map((b) => ({ ...b, y: b.y - top })) });
    }
    else return 'One of the sections couldn’t be read.';
    if (sections.length > before && Object.hasOwn(SPACES, s.space ?? '')) sections.at(-1).space = s.space;
  }
  if (!sections.length) return 'Every section is empty, so nothing was saved.';
  let hero = null;
  if (ORIGINAL[page].hero) { hero = { title: plain(given.hero?.title, 200), text: plain(given.hero?.text, 400), photo: await photo(given.hero?.photo) ?? ORIGINAL[page].hero.photo, ...(['short', 'tall'].includes(given.hero?.height) && { height: given.hero.height }), ...(['left', 'right'].includes(given.hero?.place) && { place: given.hero.place }) }; if (!hero.title) return 'The big title at the top is empty.'; }
  return { hero, sections };
}

// Version 0 is the original.
export async function loadPage(db, page, id = null) {
  if (id === 0) return { id: 0, content: ORIGINAL[page] };
  const row = await db.prepare(`SELECT * FROM page_versions WHERE page = ?1 ${id === null ? '' : 'AND id = ?2'} ORDER BY id DESC LIMIT 1`).bind(...(id === null ? [page] : [page, id])).first();
  return row ? { ...row, content: JSON.parse(row.content) } : id === null ? { id: 0, content: ORIGINAL[page] } : null;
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
