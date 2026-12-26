import { titleBook } from './titles.js';
import { joinSingers, byTitle } from '../public/setlist-text.js';
import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { getCookie, getSignedCookie, setCookie, setSignedCookie, deleteCookie } from 'hono/cookie';
import { showSingers, singerParts, addressCode, singerCode, singerPath, splitSingers, isPerson, CHOICES } from './names.js';
import { addLine, ensurePerson, nameKey, personFor, saveLines, setApart, setMembers, songByKey, songFor } from './store.js';
import { songKey, chicagoToday, facebookText, rssFeed } from './text.js';
import { lastNthMonday } from '../public/setlist-text.js';
import { addressKey, limiter } from './throttle.js';
import { accountMail, mailOn, signupsOn, sendContact, contactPeople, addContact, removeContact, sendAgain, sendTest, looksLikeEmail, requestSignup, findSignup, confirmSignup, unsubscribe, setlistEmail, queueMailing, mailingStatus, deliverQueue } from './mail.js';
import { splitPage, readPost, assess, fingerprint, nearMiss, knownSingers, overlap } from './import.js';
import { alike, apart, changesMade, entries, groupList, singerPairsNow, rename, undo, corrections, fixer, singerBook, keyOf } from './tidy.js';
import { markBreaks } from './breaks.js';
import { PER_PAGE, arrange, isPlain, readChoices, sinceDate, usualTitles } from './browse.js';
import { ownWords, wordsFor } from './lyrics.js';
import { keep } from './keep.js';
import { songMatches, songPairsNow, pairOf } from './pairs.js';
import { moveNights, namesakes } from './samename.js';
import { addName, extraNames, openNames } from './aka.js';
import { moveLine, splitTitle, twinBook, twinNights } from './twins.js';
import { songStats } from './stats.js';
import { countsFirsts, historyCsv, isMonthDay, markFirsts, rested, sameWeek, weekFrom, yearReview } from './history.js';
import { viewer } from './viewer.js';
import { addPerson, checkPassword, findEmail, findReset, finishEmail, finishReset, startEmail, startReset, findInvite, invite, people, sessionFor, setPassword, setPerson, setShared, sharedOn, signIn, whoIs } from './accounts.js';
import { HISTORY_PAGE, changesBetween, historyRows, record, snapshot, extendLive, LIVE } from './audit.js';
import { answered, identify, leave, takeBack, unclear, unclearFor } from './who.js';
import { MAX_TEXT, missingNights, readList, send, settleList, waitingCount, waitingLists } from './submissions.js';
import { isShort } from './guess.js';
import { allWriters, enlist, linkCredits, localWriters, writersSaid, writtenBy } from './writers.js';
import { tidyName, writerKey, writerParts } from './authors.js';
import { joinNames, knownTitle, leadFamily, leadName, leadWith, leaveFamily, movedSong, otherNames, RELATIONS, relate, linked, mainKey, openIdeas, relatives, splitName } from './links.js';
import { FIELDS, approve, dismiss, listSuggestions, oneLine, openCount, reopen, scopes, suggest } from './suggest.js';
import { answerVideo, setVideosPublic, videoList, videosFor, videosPublic } from './videos.js';
import { askedRoud, otherListed, readRoud, roudIdeas, roudNumbers, roudRecent, setRoud } from './roud.js';
import * as v from './views.js';
import { sitePage, versionsPage, editorPage } from './pages.js';
import { PAGES, addPhoto, checkPage, loadPage, photoSize, photoType, savePage, versions, photoList, walk } from './site-content.js';

const app = new Hono();
// Mail apps unsubscribe people with a cross-site POST. The secret link is the permission there.
const checkOrigin = csrf();
app.use((c, next) => (c.req.path.startsWith('/unsubscribe/') ? next() : checkOrigin(c, next)));
app.use(async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'same-origin');
  c.header('X-Robots-Tag', 'noindex'); // Remove at launch.
  if (/^\/(login|invite|forgot|reset|recovery|herd\/account)/.test(c.req.path)) c.header('Cache-Control', 'no-store');
  if (/^\/(herd|login|invite|forgot|reset|recovery|confirm|unsubscribe|suggest|submit|contact)/.test(c.req.path) || c.get('me')) c.header('X-Frame-Options', 'DENY');
});
// Works out who's looking, for every page. A signed-in songherder can also look at the site as everyone else sees it.
app.use(async (c, next) => {
  const cookie = getCookie(c, 'herder') ? await getSignedCookie(c, secret(c.env), 'herder') : null;
  const me = cookie ? await whoIs(c.env.DB, cookie) : null;
  // Opening a songherder tool goes back to the songherder's own view.
  const tool = c.req.path.startsWith('/herd'), asPublic = Boolean(me) && !tool && getCookie(c, 'view') === 'public';
  if (me && tool && getCookie(c, 'view')) deleteCookie(c, 'view', { path: '/' });
  c.set('me', me); c.set('herder', Boolean(me) && !asPublic);
  const url = new URL(c.req.url);
  await viewer.run({ addresses: await newNames(c.env.DB), me, asPublic, path: url.pathname + url.search, fixes: me && c.req.method === 'GET' ? await openCount(c.env.DB) : 0, lists: me && c.req.method === 'GET' ? await waitingCount(c.env.DB) : 0, words: c.req.method === 'GET' ? await ownWords(c.env.DB) : null }, next);
  if (me) c.header('Cache-Control', 'no-store');
});

// People whose name has changed since they were first listed. Their page keeps its first address.
const newNames = async (db) => new Map((await all(db.prepare('SELECT key, address FROM people WHERE address <> key'))).map((p) => [p.key, p.address]));
const titleFor = (sing) => (sing.slug === 'online' ? sing.name : `${sing.name} at ${sing.venue}`);
const LIST = 'SELECT l.*, s.slug, s.name, s.venue, s.facebook_url FROM setlists l JOIN sings s ON s.id = l.sing_id';
const all = async (stmt) => (await stmt.all()).results;
const sings = (db) => all(db.prepare('SELECT * FROM sings ORDER BY past, nth_monday, id'));
const nameChoices = async (db) => new Map((await all(db.prepare('SELECT key, shown FROM people WHERE shown IS NOT NULL'))).map((p) => [p.key, p.shown]));
const rowsOf = (db, id) => all(db.prepare('SELECT singer, song, song_id, song_key, credit, comment, after_break FROM sung WHERE setlist_id = ? ORDER BY position').bind(id));
const named = (rows, choices, channel) => rows.map((r) => ({ ...r, singer: showSingers(r.singer, choices, channel) }));

// Songherders see full names on screen, unless they're viewing the site as everyone else. Emails, RSS and Facebook never use this.
const seenBy = (c) => (isHerder(c) ? 'herder' : 'site');
// The website's version of `named`, where each singer links to their own page.
const linkedNames = (c, rows, choices) => Promise.all(rows.map(async (r) => ({ ...r, singer: showSingers(r.singer, choices, seenBy(c)),
  who: await Promise.all(singerParts(r.singer, choices, seenBy(c)).map(async (p) => ({ text: p.text, href: p.page ? await singerPath(p.name, p.short, c.env.SESSION_SECRET) : '' }))) })));

// Public pages

// Lists show one year at a time. `where` picks which setlists count.
async function yearsOf(c, where, ...args) {
  const years = (await all(c.env.DB.prepare(`SELECT DISTINCT substr(l.date, 1, 4) y FROM setlists l JOIN sings s ON s.id = l.sing_id WHERE ${where} ORDER BY y DESC`).bind(...args))).map((r) => r.y);
  const asked = c.req.query('year');
  return { years, year: years.includes(asked) ? asked : years[0] ?? '' };
}

const newest = (db) => all(db.prepare(`SELECT l.title, l.date, s.slug, s.venue, (SELECT count(*) FROM performances p WHERE p.setlist_id = l.id) songs FROM setlists l JOIN sings s ON s.id = l.sing_id WHERE l.status = 'published' ORDER BY l.date DESC LIMIT 3`));
app.get('/', async (c) => {
  // This address used to be the list of setlists, so old links to a sing or a year still work.
  if (['sing', 'year', 'by'].some((k) => c.req.query(k))) return c.redirect(`/setlists${new URL(c.req.url).search}`, 301);
  return showPage(c, 'home');
});
const canEdit = (c) => Boolean(c.get('me')?.admin || c.get('me')?.pages);
async function showPage(c, page, { version = null, mode, form = null, code = 200 } = {}) {
  const db = c.env.DB, v = await loadPage(db, page, version);
  if (!v) return c.notFound();
  const used = new Set(v.content.hero ? [v.content.hero.photo.src] : []); walk(v.content.blocks, (b) => { if (b.photo) used.add(b.photo.src); }); const sizes = new Map(await Promise.all([...used].map(async (src) => [src, await photoSize(db, src)])));
  return c.html(sitePage(page, v, { mode: mode ?? (canEdit(c) && c.get('herder') ? 'can' : ''), sizes, latest: await newest(db), signup: signupsOn(c.env), form: form ?? (page === 'contact' && await contactOn(c.env) ? {} : null), saved: c.req.query('saved') === '1' }), code);
}
app.get('/photo/:id{[0-9]+}', async (c) => {
  const p = await c.env.DB.prepare('SELECT type, data FROM site_photos WHERE id = ?').bind(Number(c.req.param('id'))).first();
  return p ? c.body(p.data, 200, { 'Content-Type': p.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" }) : c.notFound();
});
app.get('/home', (c) => c.redirect('/', 301));
app.get('/about', (c) => showPage(c, 'about'));
const contactOn = async (env) => mailOn(env) && (await contactPeople(env.DB)).length > 0;
app.get('/contact', (c) => showPage(c, 'contact'));
app.post('/contact', async (c) => {
  if (!(await contactOn(c.env))) return c.redirect('/contact', 303);
  const b = await c.req.parseBody(), f = { name: oneLine(b.name, 100), email: String(b.email ?? '').trim(), message: String(b.message ?? '').trim().slice(0, 5000) };
  const again = (error, code) => showPage(c, 'contact', { form: { error, f }, code }), thanks = () => c.html(v.messagePage('Thanks for your message', 'We’ll reply by email.'));
  const instead = c.env.CONTACT_EMAIL ? `Email ${c.env.CONTACT_EMAIL} instead.` : 'Try again later, or ask in one of our Facebook groups.';
  if (b.website) return thanks();
  if (!f.name || !f.message) return again('Fill in your name and a message.', 400);
  if (!looksLikeEmail(f.email)) return again('That doesn’t look like an email address. Check it and try again.', 400);
  if (contacts.blocked(address(c))) return again(`Too many messages just now. ${instead}`, 429);
  contacts.record(address(c));
  return await sendContact(c.env, f) ? thanks() : again(`We couldn’t send that. ${instead}`, 503);
});
app.get('/setlists', async (c) => {
  const slug = c.req.query('sing') ?? '';
  // Songherders see drafts here too.
  const herder = isHerder(c), shown = herder ? '1' : "l.status = 'published'";
  const { years, year } = await yearsOf(c, `${shown} AND (?1 = '' OR s.slug = ?1)`, slug);
  const lists = await all(c.env.DB.prepare(`SELECT l.id, l.status, l.title, l.date, s.slug, s.venue, (SELECT count(*) FROM performances p WHERE p.setlist_id = l.id) songs
    FROM setlists l JOIN sings s ON s.id = l.sing_id WHERE ${shown} AND (?1 = '' OR s.slug = ?1) AND substr(l.date, 1, 4) = ?2 ORDER BY l.date DESC`).bind(slug, year));
  return c.html(v.homePage(lists, await all(c.env.DB.prepare(`SELECT * FROM sings s WHERE past = 0 OR EXISTS (SELECT 1 FROM setlists l WHERE l.sing_id = s.id AND l.status = 'published') ORDER BY past, nth_monday, id`)), slug, signupsOn(c.env), years, year, c.req.query('by') === 'venue' ? 'venue' : 'month', {
    // The newest few, until someone picks a sing or a year.
    latest: slug || c.req.query('year') ? [] : await newest(c.env.DB),
  }, herder && {
    // The sing that met last comes first, because that's usually the one to write up.
    sings: (await sings(c.env.DB)).filter((s) => !s.past).map((s) => ({ ...s, met: lastNthMonday(s.nth_monday, chicagoToday()) })).sort((a, b) => b.met.localeCompare(a.met)), backupAge: c.env.backupAge?.() ?? 0,
    drafts: (await c.env.DB.prepare("SELECT count(*) n FROM setlists WHERE status = 'draft'").first()).n, posts: !isArchivist(c) ? 0 : (await c.env.DB.prepare('SELECT count(*) n FROM import_posts WHERE setlist_id IS NULL AND skipped = 0').first()).n,
  }));
});

app.get('/setlists/:slug/:date', async (c) => {
  const herder = isHerder(c), l = await c.env.DB.prepare(`${LIST} WHERE s.slug = ? AND l.date = ? AND (l.status = 'published' OR ?)`).bind(c.req.param('slug'), c.req.param('date'), herder ? 1 : 0).first();
  if (!l) return c.notFound();
  const stored = await rowsOf(c.env.DB, l.id), choices = await nameChoices(c.env.DB);
  l.rows = await linkCredits(c.env, await linkedNames(c, stored, choices), choices);
  const start = await c.env.DB.prepare("SELECT min(date) d FROM setlists WHERE status = 'published'").first();
  if (start.d && countsFirsts(l.date.slice(0, 4), start.d.slice(0, 4))) {
    const earlier = await all(c.env.DB.prepare(`SELECT DISTINCT p.song_key FROM sung p JOIN setlists m ON m.id = p.setlist_id
      WHERE m.status = 'published' AND (m.date < ?1 OR (m.date = ?1 AND m.id < ?2)) AND p.song_key IN (SELECT song_key FROM sung WHERE setlist_id = ?2)`).bind(l.date, l.id));
    l.rows = markFirsts(l.rows, earlier.map((r) => r.song_key));
  }
  if (!herder) return c.html(v.layout(l.title, v.setlistPage(l, signupsOn(c.env))));
  // Everything a songherder can do with this night, on the page itself.
  const status = await mailingStatus(c.env, l.id), mail = status.mailing ?? setlistEmail(new URL(c.req.url).origin, { ...l, rows: named(stored, choices, 'site') });
  const last = await c.env.DB.prepare('SELECT at, who FROM history WHERE setlist_id = ? ORDER BY id DESC LIMIT 1').bind(l.id).first();
  return c.html(v.layout(l.title, await v.herderSetlistPage(l, {
    fb: facebookText({ intro: l.intro, rows: named(stored, choices, 'facebook') }), missing: missingFrom(stored), twins: await (async () => { const { bases } = await twinBook(c.env.DB); return [...new Set(stored.map((r) => bases.get(r.song_key)).filter(Boolean))]; })(), mail, last, done: c.req.query('done'),
    mailing: { ...status, changed: Boolean(c.req.query('changed')), test: c.req.query('test') ?? '' }, fixes: await fixesFor(c, 'g.setlist_id = ?', l.id), justPublished: c.req.query('published') === '1' && l.status === 'published', left: (await c.env.DB.prepare("SELECT count(*) n FROM setlists WHERE status = 'draft'").first()).n, unclear: new Set(stored.flatMap((r) => splitSingers(r.singer)).filter(isShort).map((n) => n.toLowerCase())).size,
    archivist: isArchivist(c), recent: l.status === 'draft' || Date.parse(chicagoToday()) - Date.parse(l.date) < 21 * 86_400_000,
  }), { herder: true, script: '/share.js' }));
});

const letterOf = (key) => (/^[a-z]/.test(key) ? key[0].toUpperCase() : 'Other');
app.get('/songs', async (c) => {
  const o = readChoices('songs', c.req.query()), number = askedRoud(o.q), like = number ? '%%' : `%${o.q.replace(/[\\%_]/g, '\\$&')}%`, roud = await roudNumbers(c.env.DB);
  // SQLite fills credit from the row holding max(date), so the newest one shows.
  // A search picks songs, then counts every time each was sung, however that night's list spelled or credited it.
  let songs = await all(c.env.DB.prepare(`SELECT p.song_key, p.lead song, p.credit, count(*) times, max(l.date) last FROM sung p
    JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND p.song_key <> '' AND l.date >= ?2
    AND (?1 = '%%' OR p.song_key IN (SELECT f.song_key FROM sung f JOIN setlists m ON m.id = f.setlist_id
      WHERE m.status = 'published' AND (f.song LIKE ?1 ESCAPE '\\' OR f.credit LIKE ?1 ESCAPE '\\')) OR p.song_id IN (SELECT t.song_id FROM titles t JOIN songs s ON s.id = t.song_id WHERE (t.id = s.lead_id OR t.key <> s.address) AND t.title LIKE ?1 ESCAPE '\\'))
    GROUP BY p.song_key ORDER BY p.song_key`).bind(like, sinceDate(o.years, chicagoToday())));
  songs = songs.map((s) => ({ ...s, roud: roud.get(s.song_key) }));
  if (number) songs = songs.filter((s) => s.roud === number);
  if (o.words) songs = songs.filter((s) => wordsFor(s.song_key));
  if (o.roud) songs = songs.filter((s) => s.roud);
  const { bases } = await twinBook(c.env.DB);
  songs = arrange(songs.map((s) => ({ ...s, either: bases.get(s.song_key)?.songs })), o);
  // Say why a song turned up when it was found by another of its names.
  if (o.q && !number) {
    const has = (t) => t.toLowerCase().includes(o.q.toLowerCase()), names = (await otherNames(c.env.DB)).filter((n) => has(n.title));
    songs = songs.map((s) => ({ ...s, also: has(s.song) ? undefined : names.find((n) => n.main_key === s.song_key)?.title }));
  }
  const total = songs.length;
  const credited = async (list) => linkCredits(c.env, list, await nameChoices(c.env.DB));
  // A long A to Z list goes letter by letter. Any other long list goes by page.
  if (o.sort === 'title' && !o.q && total > PER_PAGE) {
    const letters = [...new Set(songs.map((s) => letterOf(s.song_key)))].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b));
    const asked = c.req.query('letter'), letter = letters.includes(asked) ? asked : letters[0];
    return c.html(v.songsPage(await credited(songs.filter((s) => letterOf(s.song_key) === letter)), o, { total, letters, letter }));
  }
  const pages = Math.max(1, Math.ceil(total / PER_PAGE)), page = Math.min(pages, Math.max(1, Math.trunc(Number(c.req.query('page'))) || 1));
  return c.html(v.songsPage(await credited(songs.slice((page - 1) * PER_PAGE, page * PER_PAGE)), o, { total, page, pages }));
});

// A handful of songs that used to come up a lot. Each visit deals a new hand.
app.get('/songs/rested', async (c) => {
  const years = ['1', '2', '3', '5'].includes(c.req.query('years')) ? c.req.query('years') : '2', db = c.env.DB, choices = await nameChoices(db);
  const rows = await all(db.prepare(`SELECT p.song_key, p.song, p.lead, p.singer, l.date, s.slug, s.venue FROM sung p JOIN setlists l ON l.id = p.setlist_id
    JOIN sings s ON s.id = l.sing_id WHERE l.status = 'published' AND p.song_key <> '' ORDER BY l.date DESC, p.position`));
  const songs = new Map(), titles = usualTitles(rows);
  for (const r of rows) { const e = songs.get(r.song_key) ?? { song_key: r.song_key, song: titles.get(r.song_key), last: r.date, rows: [] }; e.rows.push(r); songs.set(r.song_key, e); }
  const { total, picks } = rested([...songs.values()].map((s) => ({ ...s, times: s.rows.length })), sinceDate(years, chicagoToday()), 10);
  for (const p of picks) p.stats = songStats(await linkedNames(c, p.rows, choices));
  return c.html(v.restedPage(picks, total, years));
});

app.get('/songs/:key', async (c) => {
  const asked = c.req.param('key'), main = await mainKey(c.env.DB, asked);
  // Old addresses still lead to the song.
  const lead = main === asked && !(await c.env.DB.prepare('SELECT 1 FROM songs WHERE address = ?').bind(asked).first()) ? await movedSong(c.env.DB, asked) ?? asked : main;
  if (lead !== asked) return c.redirect(`/songs/${encodeURIComponent(lead)}`, 302);
  const rows = await all(c.env.DB.prepare(`SELECT p.song, p.song_id, p.song_key, p.lead, p.credit, p.comment, p.singer, l.date, s.slug, s.venue FROM sung p
    JOIN setlists l ON l.id = p.setlist_id JOIN sings s ON s.id = l.sing_id
    WHERE p.song_id = (SELECT id FROM songs WHERE address = ?) AND l.status = 'published' ORDER BY l.date DESC, p.position`).bind(asked));
  // Runs in the background worker while the rest of the page is put together here.
  const matching = rows.length && isHerder(c) && isArchivist(c) ? songMatches(c.env.DB, rows[0].song_key) : Promise.resolve([]); matching.catch(() => {});
  const twins = await twinBook(c.env.DB), base = twins.bases.get(asked);
  if (base) return c.html(v.sharedTitlePage(base, await Promise.all(base.songs.map(async (s) => ({ ...s, ...(await c.env.DB.prepare("SELECT count(*) times, max(l.date) last FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND p.song_key = ?").bind(s.song_key).first()) }))), await linkedNames(c, rows, await nameChoices(c.env.DB)), isHerder(c) && isArchivist(c)));
  if (!rows.length) return c.notFound();
  const mine = twins.songs.get(asked), others = mine ? twins.bases.get(mine.base_key).songs.filter((s) => s !== mine) : [];
  const title = usualTitles(rows).get(rows[0].song_key), family = await relatives(c.env.DB, rows[0].song_key);
  const herder = isHerder(c) && { fixes: await fixesFor(c, 'g.setlist_id IS NULL AND g.song_id = ?', rows[0].song_id), done: c.req.query('done'), archivist: isArchivist(c), matches: [], writers: wordsFor(rows[0].song_key)?.own || !wordsFor(rows[0].song_key) ? await localWriters(c.env.DB, rows[0].song_key) : [] };
  const choices = await nameChoices(c.env.DB), numbers = await roudNumbers(c.env.DB), number = numbers.get(rows[0].song_key);
  const same = number ? (await Promise.all([...numbers].filter(([k, n]) => n === number && k !== rows[0].song_key).map(async ([key]) => ({ key, text: await knownTitle(c.env.DB, key) })))).filter((s) => s.text) : [];
  const roud = { number, same, listed: number && isHerder(c) && isArchivist(c) ? (await otherListed(c.env.DB, rows[0].song_key, number)).names : [], ideas: herder && !number ? (await roudIdeas(c.env.DB, rows[0].song_key))[0]?.numbers ?? [] : [] };
  const credited = await linkCredits(c.env, await linkedNames(c, rows, choices), choices), said = await writersSaid(c.env, rows[0].song_key, choices);
  if (herder) herder.matches = await matching;
  return c.html(v.songPage(credited, herder, c.req.query('by') === 'singer' ? 'singer' : 'year', title, family, said, roud, { mine, others, names: await extraNames(c.env.DB, rows[0].song_key), ...(await recordings(c, rows[0].song_key)) }));
});

// Recordings show to everyone once they're turned on, and to archivists before that.
async function recordings(c, key) {
  const on = await videosPublic(c.env.DB);
  return on || (isHerder(c) && isArchivist(c)) ? { videos: await videosFor(c.env.DB, key), hidden: !on } : { videos: [] };
}
// Songwriters, and which of their songs have been sung. Writers who also sing here keep their singer page.
const lastName = (name) => name.replace(/^the /i, '').split(' ').at(-1);
app.get('/writers', async (c) => {
  const q = oneLine(c.req.query('q'), 100), sort = c.req.query('sort') === 'name' ? 'name' : 'songs', every = c.req.query('all') === '1', people = await allWriters(c.env, await nameChoices(c.env.DB));
  const fits = people.filter((p) => writerKey(p.name).includes(writerKey(q))), shown = q || every ? fits : fits.filter((p) => p.songs.length > 1);
  shown.sort((a, b) => (sort === 'songs' && b.songs.length - a.songs.length) || lastName(a.name).localeCompare(lastName(b.name)) || a.name.localeCompare(b.name));
  return c.html(v.writersPage(shown, { q, sort, every, total: people.length }));
});
app.get('/writers/:key', async (c) => {
  const key = c.req.param('key'), db = c.env.DB, people = await allWriters(c.env, await nameChoices(db)), one = people.find((p) => p.key === key);
  if (!one) {
    // A corrected spelling leads to the right page.
    const to = (await db.prepare('SELECT p.name FROM person_names n JOIN people p ON p.id = n.person_id WHERE n.key = ?').bind(key).first())?.name, there = to && people.find((p) => p.key === writerKey(to));
    return there ? c.redirect(there.href, 302) : c.notFound();
  }
  if (one.local) return c.redirect(one.href, 302);
  const rows = (await all(db.prepare(`SELECT p.song, p.song_key, p.lead, l.date, s.slug FROM sung p JOIN setlists l ON l.id = p.setlist_id JOIN sings s ON s.id = l.sing_id WHERE l.status = 'published' AND p.song_id IN (${byAddress}) ORDER BY l.date DESC`).bind(JSON.stringify(one.songs)))), titles = usualTitles(rows);
  const songs = one.songs.map((k) => { const times = rows.filter((r) => r.song_key === k); return times.length && { key: k, title: titles.get(k), times: times.length, last: times[0].date, href: `/setlists/${times[0].slug}/${times[0].date}` }; }).filter(Boolean).sort((a, b) => b.times - a.times || byTitle(a.title, b.title));
  return c.html(v.writerPage(one, songs, isHerder(c) && { archivist: isArchivist(c), others: people.filter((p) => p.key !== key).map((p) => p.name).sort(), titles: (await entries(db, 'song')).map((e) => e.text), done: c.req.query('done') }));
});

// Songs from a list of addresses, given as JSON.
const byAddress = 'SELECT id FROM songs WHERE address IN (SELECT value FROM json_each(?1))';
// Lines that everyone in a list sang on, given their names in small letters as JSON.
const sungBy = 'SELECT x.line_id FROM line_singers x JOIN people w ON w.id = x.person_id JOIN json_each(?1) n ON n.value = w.key GROUP BY x.line_id HAVING count(DISTINCT w.id) = json_array_length(?1)';
// Singers and groups, named the way each singer chose. Anyone set to "Not named" has no page, except for songherders.
async function publicSingers(c, since = '') {
  const env = c.env, choices = await nameChoices(env.DB);
  const rows = await all(env.DB.prepare(`SELECT w.id, w.name, count(*) times, max(l.date) last FROM line_singers x JOIN people w ON w.id = x.person_id JOIN performances p ON p.id = x.line_id
    JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND l.date >= ? GROUP BY w.id`).bind(since));
  const people = rows.map((r) => ({ ...singerParts(r.name, choices, seenBy(c))[0], id: r.id, times: r.times, last: r.last })).filter((p) => p.page);
  return { choices, people: people.sort((a, b) => a.text.localeCompare(b.text) || b.times - a.times) };
}
app.get('/singers', async (c) => {
  const o = readChoices('singers', c.req.query()), { people } = await publicSingers(c, sinceDate(o.years, chicagoToday()));
  const fits = (t) => t.toLowerCase().includes(o.q.toLowerCase());
  const link = async (x) => ({ ...x, href: await singerPath(x.name, x.short ?? x.text, c.env.SESSION_SECRET) });
  // Groups have no counts, so they only show on the ordinary list.
  const groups = isPlain('singers', o) ? (await groupList(c.env.DB)).map((g) => ({ name: `group:${g.name}`, text: g.name })) : [];
  return c.html(v.singersPage(await Promise.all(arrange(people.filter((p) => fits(p.text)), o).map(link)), await Promise.all(groups.filter((g) => fits(g.text)).map(link)), o, isHerder(c)));
});
app.get('/singers/:page', async (c) => {
  const code = c.req.param('page').split('-').at(-1), { choices, people } = await publicSingers(c), secret = c.env.SESSION_SECRET;
  let person, group;
  for (const p of people) if (await singerCode(p.name, secret) === code) person = p;
  for (const g of person ? [] : await groupList(c.env.DB)) if (await singerCode(`group:${g.name}`, secret) === code) group = g;
  if (!person && !group) {
    // Someone whose two names became one keeps their old links.
    for (const o of await all(c.env.DB.prepare("SELECT address, person_id FROM old_addresses WHERE kind = 'person'"))) if (await addressCode(o.address, secret) === code) { const now = people.find((p) => p.id === o.person_id); if (now) return c.redirect(await singerPath(now.name, now.short, secret), 302); }
    return c.notFound();
  }
  const wanted = (group ? group.members : [person.name]).map((n) => n.toLowerCase());
  const rows = (await all(c.env.DB.prepare(`SELECT p.song, p.song_key, p.lead, p.singer, p.comment, l.date, s.slug, s.venue FROM sung p
    JOIN setlists l ON l.id = p.setlist_id JOIN sings s ON s.id = l.sing_id WHERE l.status = 'published' AND p.id IN (${sungBy}) ORDER BY l.date DESC, p.position`).bind(JSON.stringify(wanted))))
    .map((r) => ({ ...r, singer: splitSingers(r.singer).filter((n) => !wanted.includes(n.toLowerCase())).join(', ') }));
  // Songs credited to this singer, sung most first.
  const keys = person ? new Set(await writtenBy(c.env.DB, person.name, choices)) : new Set();
  const sung = keys.size ? (await all(c.env.DB.prepare(`SELECT p.song_key, p.lead FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND p.song_id IN (${byAddress})`).bind(JSON.stringify([...keys])))) : [];
  const titles = usualTitles(sung), wrote = [...keys].map((key) => ({ key, title: titles.get(key), times: sung.filter((r) => r.song_key === key).length })).sort((a, b) => b.times - a.times || byTitle(a.title, b.title));
  const inGroups = person ? await Promise.all((await groupList(c.env.DB)).filter((g) => g.members.some((n) => n.toLowerCase() === wanted[0])).map(async (g) => ({ text: g.name, href: await singerPath(`group:${g.name}`, g.name, c.env.SESSION_SECRET) }))) : [];
  const stranger = person && isHerder(c) && Boolean(await c.env.DB.prepare('SELECT 1 FROM people WHERE id = ? AND other_writer = 1').bind(person.id).first());
  const maybe = isHerder(c) && isArchivist(c) && person ? await singerMatches(c.env.DB, person.name) : null;
  return c.html(v.publicSingerPage(group?.name ?? person.text, group && (await linkedNames(c, [{ singer: joinSingers(group.members) }], choices))[0], await linkedNames(c, rows, choices), c.req.query('by') === 'song' ? 'song' : 'year',
    isHerder(c) && { name: group?.name ?? person.name, short: person?.short, group: Boolean(group), choice: person && choices.get(person.name.toLowerCase()), stranger, maybe, archivist: isArchivist(c) }, wrote, inGroups));
});

// Sings from this week in other years.
app.get('/on-this-night', async (c) => {
  const today = chicagoToday(), asked = c.req.query('day'), day = isMonthDay(asked) ? asked : today.slice(5);
  const lists = await all(c.env.DB.prepare(`SELECT l.id, l.title, l.date, s.slug, s.venue, count(p.id) songs,
    (SELECT t.title FROM performances z JOIN titles t ON t.id = z.title_id WHERE z.setlist_id = l.id AND t.key <> '' ORDER BY z.position LIMIT 1) opener,
    (SELECT t.title FROM performances z JOIN titles t ON t.id = z.title_id WHERE z.setlist_id = l.id AND t.key <> '' ORDER BY z.position DESC LIMIT 1) closer
    FROM setlists l JOIN sings s ON s.id = l.sing_id LEFT JOIN performances p ON p.setlist_id = l.id WHERE l.status = 'published' GROUP BY l.id`));
  return c.html(v.onThisNightPage(sameWeek(lists, day, today), day, day === today.slice(5), weekFrom(day, -1), weekFrom(day, 1)));
});

// What one year added up to, from the lists on this site.
app.get('/years/:year{[0-9]{4}}', async (c) => {
  const year = c.req.param('year'), choices = await nameChoices(c.env.DB);
  const rows = (await all(c.env.DB.prepare(`SELECT p.setlist_id, p.song, p.song_key, p.lead, p.singer, l.date, s.venue FROM sung p JOIN setlists l ON l.id = p.setlist_id
    JOIN sings s ON s.id = l.sing_id WHERE l.status = 'published' ORDER BY l.date, l.id, p.position`)))
    .map((r) => ({ ...r, who: singerParts(r.singer, choices, seenBy(c)).filter((p) => p.page).map((p) => ({ key: p.name.toLowerCase(), name: p.name, text: p.text, short: p.short })) }));
  const years = [...new Set(rows.map((r) => r.date.slice(0, 4)))].reverse();
  if (!years.includes(year)) return c.notFound();
  const review = yearReview(rows, year), link = async (p) => ({ ...p, href: await singerPath(p.name, p.short, c.env.SESSION_SECRET) });
  review.topSingers = await Promise.all(review.topSingers.map(link));
  if (review.newSingers) review.newSingers = await Promise.all(review.newSingers.map(link));
  return c.html(v.yearPage(year, years, review, year === chicagoToday().slice(0, 4)));
});

// Suggested fixes. Anyone can send one, and nothing changes until a songherder approves it.
const fixes = limiter({ minutes: 60, perAddress: 10, overall: 60 });
// What the form is about: one night (?sing=&date=) or one song everywhere (?song=).
async function suggestAbout(c, f) {
  const db = c.env.DB;
  if (f.song) {
    const rows = await all(db.prepare(`SELECT p.song, p.song_id, p.song_key, p.lead, p.credit FROM sung p JOIN setlists l ON l.id = p.setlist_id
      WHERE p.song_key = ? AND l.status = 'published' ORDER BY l.date DESC, p.position`).bind(await mainKey(db, String(f.song))));
    return rows.length ? { key: rows[0].song_key, id: rows[0].song_id, title: usualTitles(rows).get(rows[0].song_key), credit: rows[0].credit } : null;
  }
  const l = await db.prepare(`${LIST} WHERE s.slug = ? AND l.date = ? AND l.status = 'published'`).bind(String(f.sing ?? ''), String(f.date ?? '')).first();
  if (!l) return null;
  l.stored = await all(db.prepare('SELECT position, singer, song, song_id, song_key, credit FROM sung WHERE setlist_id = ? ORDER BY position').bind(l.id));
  return { list: l, title: l.title, lines: named(l.stored, await nameChoices(db), 'site') };
}
app.get('/suggest', async (c) => {
  const about = await suggestAbout(c, c.req.query());
  return about ? c.html(v.suggestPage(about)) : c.notFound();
});
app.post('/suggest', async (c) => {
  const f = await c.req.parseBody(), about = await suggestAbout(c, f);
  if (!about) return c.notFound();
  const wanted = oneLine(f.wanted, 300), note = oneLine(f.note, 500), who = oneLine(f.who, 80), field = Object.hasOwn(FIELDS, f.field) ? f.field : '';
  const again = (error, status = 400) => c.html(v.suggestPage(about, { ...f, error }), status);
  const line = about.list?.stored.find((r) => String(r.position) === f.line);
  if (!field || (!about.list && field === 'singer')) return again('Choose what needs fixing.');
  if (about.list && !line && field !== 'other') return again('Choose which song it is.');
  if (!wanted) return again('Fill in what it should say.');
  const row = line ?? (about.list ? {} : { song: about.title, song_id: about.id, credit: about.credit });
  if ((field === 'song' || field === 'credit') && row[field] === wanted) return again('It says that already. Change it to what it should say.');
  if (fixes.blocked(address(c))) return again('Too many suggestions just now. Try again in an hour.', 429);
  fixes.record(address(c));
  // "website" is hidden from people, so anything that fills it in is a bot.
  const done = f.website ? 'ok' : await suggest(c.env.DB, { setlistId: about.list?.id, position: line?.position, field, row, wanted, note, who });
  if (done === 'full') return again('There are a lot of suggestions waiting. Try again another day.', 503);
  return c.html(v.messagePage('Thanks for the fix', 'A songherder will look at it. If they approve it, the change will show up on the site.'));
});

// Songlists for nights the site is missing. Anyone can send one, and a songherder makes it a setlist.
const sentIn = limiter({ minutes: 60, perAddress: 6, overall: 40 });
const submitForm = async (c, f, error) => v.submitPage({ sings: (await sings(c.env.DB)).filter((s) => !s.past || s.slug === 'merlins-special'), missing: await missingNights(c.env.DB, chicagoToday()), today: chicagoToday(), f, error });
app.get('/submit', async (c) => c.html(await submitForm(c, { sing: c.req.query('sing'), date: c.req.query('date') })));
app.post('/submit', async (c) => {
  const f = await c.req.parseBody(), db = c.env.DB, sing = (await sings(db)).find((s) => s.slug === f.sing), date = String(f.date ?? ''), text = String(f.text ?? '').replace(/\r/g, '').trim();
  const again = async (error, status = 400) => c.html(await submitForm(c, f, error), status);
  if (!sing) return again('Choose which sing it was.');
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(Date.parse(date)) || date < '2000-01-01' || date > chicagoToday()) return again('Choose the date of the sing. It can’t be in the future.');
  if (text.split('\n').filter((l) => l.trim()).length < 2) return again('Add the songs, one per line.');
  if (text.length > MAX_TEXT) return again('That’s too long for one night. Send only that night’s list.');
  const there = await db.prepare("SELECT s.slug, l.date FROM setlists l JOIN sings s ON s.id = l.sing_id WHERE s.id = ? AND l.date = ? AND l.status = 'published'").bind(sing.id, date).first();
  if (there) return again(v.alreadyThere(there));
  if (sentIn.blocked(address(c))) return again('Too many lists just now. Try again in an hour.', 429);
  sentIn.record(address(c));
  // "website" is hidden from people, so anything that fills it in is a bot.
  const done = f.website ? 'ok' : await send(db, { sing, date, text, note: String(f.note ?? '').trim().slice(0, 1000), who: oneLine(f.who, 80) });
  if (done === 'full') return again('There are a lot of lists waiting. Try again another day.', 503);
  return c.html(v.submittedPage(sing, date));
});

app.get('/feed.xml', async (c) => {
  const lists = await all(c.env.DB.prepare(`${LIST} WHERE l.status = 'published' ORDER BY l.published_at DESC LIMIT 20`));
  const choices = await nameChoices(c.env.DB);
  for (const l of lists) l.rows = named(await rowsOf(c.env.DB, l.id), choices, 'site');
  return c.body(rssFeed(new URL(c.req.url).origin, lists), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
});

// Email signup

const address = (c) => addressKey(c.req.header('cf-connecting-ip') ?? 'local');
// Each message goes to several people and counts against the day's email, so a busy or hostile day stops here.
const contacts = limiter({ minutes: 24 * 60, perAddress: 4, overall: 20 });
const signups = limiter({ minutes: 60, perAddress: 5, overall: 30 });
app.use('/subscribe', async (c, next) => (signupsOn(c.env) ? next() : c.notFound()));
app.get('/subscribe', (c) => c.html(v.subscribePage()));
app.post('/subscribe', async (c) => {
  const f = await c.req.parseBody(), email = String(f.email ?? '').trim();
  if (!looksLikeEmail(email)) return c.html(v.subscribePage('That doesn’t look like an email address. Check it and try again.', email), 400);
  if (signups.blocked(address(c))) return c.html(v.subscribePage('Too many signups just now. Try again in an hour.', email), 429);
  signups.record(address(c));
  // "website" is hidden from people. Anything that fills it in is a bot, so pretend it worked.
  const ok = f.website ? true : await requestSignup(c.env, new URL(c.req.url).origin, email);
  if (!ok) return c.html(v.subscribePage('We couldn’t send the confirmation email. Try again tomorrow.', email), 503);
  return c.html(v.messagePage('Check your email', `If ${email} isn’t already on the list, we’ve sent it a link to confirm. Look in spam if it doesn’t show up.`));
});

// Opening these links only shows a button, because mail scanners open every link they see.
app.get('/confirm/:token', async (c) => {
  const s = await findSignup(c.env.DB, c.req.param('token'));
  if (!s) return c.html(v.messagePage('This link has expired', 'Sign up again to get a new one.'), 404);
  return c.html(s.status === 'active' ? v.messagePage('You’re signed up', 'You’ll get each setlist by email.') : v.confirmPage(s.email));
});
app.post('/confirm/:token', async (c) => {
  await confirmSignup(c.env.DB, c.req.param('token'));
  return c.redirect(c.req.path, 303);
});
app.get('/unsubscribe/test', (c) => c.html(v.messagePage('This was a test email', 'There’s nothing to unsubscribe from. In a real one, this link takes someone off the list.')));
app.get('/unsubscribe/:token', async (c) => {
  const s = await c.env.DB.prepare('SELECT email FROM subscribers WHERE unsubscribe_token = ?').bind(c.req.param('token')).first();
  return c.html(s ? v.unsubscribePage(s.email) : v.messagePage('You’re unsubscribed', 'Your address has been removed from the list.'));
});
app.post('/unsubscribe/:token', async (c) => {
  await unsubscribe(c.env.DB, c.req.param('token'));
  return c.html(v.messagePage('You’re unsubscribed', 'Your address has been removed from the list.'));
});

// Sign in. Changing the passcode signs everyone out.

const secret = (env) => {
  if (!env.SESSION_SECRET || !env.HERDER_PASSCODE) throw new Error('Set HERDER_PASSCODE and SESSION_SECRET in .dev.vars');
  return `${env.SESSION_SECRET}:${env.HERDER_PASSCODE}`;
};
app.get('/login', async (c) => (c.get('me') ? c.redirect('/setlists', 303) : c.html(v.loginPage(await sharedOn(c.env.DB), '', '', mailOn(c.env)))));
const wrongPasscodes = limiter({ minutes: 15, perAddress: 10, overall: 300 });
const startSession = (c, value) => setSignedCookie(c, 'herder', value, secret(c.env), { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 60 * 60 * 24 * 90, secure: new URL(c.req.url).protocol === 'https:' });
app.post('/login', async (c) => {
  const db = c.env.DB, shared = await sharedOn(db);
  if (wrongPasscodes.blocked(address(c))) return c.html(v.loginPage(shared, 'Too many wrong tries. Wait 15 minutes, then try again.', '', mailOn(c.env)), 429);
  // Counted before anything else, so tries sent all at once can't slip past the limit. A right answer takes its own count back.
  wrongPasscodes.record(address(c));
  const f = await c.req.parseBody(), login = oneLine(f.login, 100), typed = String(f.password ?? f.passcode ?? '').slice(0, 300);
  const person = login ? await signIn(db, login, typed) : null;
  if (!person && !(shared && !login && typed.trim() === c.env.HERDER_PASSCODE)) {
    await new Promise((r) => setTimeout(r, 500));
    return c.html(v.loginPage(shared, login ? 'That name and password don’t match.' : shared ? 'That passcode isn’t right.' : 'Fill in your sign-in name.', login, mailOn(c.env)), 401);
  }
  wrongPasscodes.forgive(address(c));
  await startSession(c, person ? sessionFor(person) : 'yes');
  deleteCookie(c, 'view', { path: '/' });
  return c.redirect('/setlists', 303);
});
app.post('/logout', (c) => { deleteCookie(c, 'herder', { path: '/' }); deleteCookie(c, 'view', { path: '/' }); return c.redirect('/setlists', 303); });

// Opening an invite link only shows a form, because chat apps open links to preview them.
app.get('/invite/:token', async (c) => {
  const h = await findInvite(c.env.DB, c.req.param('token'));
  return h ? c.html(v.invitePage(h, '', mailOn(c.env))) : c.html(v.messagePage('This link has expired', 'Ask whoever invited you for a new one.'), 404);
});
app.post('/invite/:token', async (c) => {
  if (wrongPasscodes.blocked(address(c))) return c.html(v.messagePage('Too many tries', 'Wait 15 minutes, then try again.'), 429);
  const db = c.env.DB, h = await findInvite(db, c.req.param('token')), f = await c.req.parseBody(), login = oneLine(f.login, 100);
  if (!h) { wrongPasscodes.record(address(c)); return c.html(v.messagePage('This link has expired', 'Ask whoever invited you for a new one.'), 404); }
  const email = mailOn(c.env) && !h.email ? String(f.email ?? '').trim() : '', again = (error) => c.html(v.invitePage({ ...h, login, typed: email }, error, mailOn(c.env)), 400);
  if (email && !looksLikeEmail(email)) return again('That doesn’t look like an email address. Check it, or leave it empty.');
  const made = await setPassword(db, h.id, login, String(f.password ?? ''));
  if (typeof made === 'string') return again(made);
  await record(db, made, h.login ? 'Set a new password' : 'Joined as a songherder');
  await startSession(c, sessionFor(made));
  if (h.login) tellThem(c, 'password', made.email, made);
  if (email) return c.redirect(`/herd/account?email=${await sendConfirm(c, made, email)}#recovery`, 303);
  return c.redirect('/setlists', 303);
});

// Forgotten passwords. Every answer looks the same and comes back before anything is looked up, so nobody can find out who has a sign-in here.
// Each person gets at most 8 links a day, and everyone together 40, so this can't use up the month's emails.
const resetMail = limiter({ minutes: 24 * 60, perAddress: 8, overall: 40 });
const mayWrite = (h) => { if (resetMail.blocked(String(h.id))) return false; resetMail.record(String(h.id)); return true; };
const resets = limiter({ minutes: 60, perAddress: 5, overall: 40 }), originOf = (c) => new URL(c.req.url).origin;
const tellThem = (c, kind, to, h) => { if (to) accountMail(c.env, originOf(c), kind, to, h).catch((e) => console.error(e)); };
const sendConfirm = async (c, h, email) => (await accountMail(c.env, originOf(c), 'confirm', email, { ...h, token: await startEmail(c.env.DB, h.id, email) }) ? 'sent' : 'failed');
app.get('/forgot', (c) => (mailOn(c.env) ? c.html(v.forgotPage()) : c.redirect('/login', 303)));
app.post('/forgot', async (c) => {
  if (!mailOn(c.env)) return c.redirect('/login', 303);
  const who = oneLine((await c.req.parseBody()).who, 254);
  if (!who) return c.html(v.forgotPage('Fill in your sign-in name or email.'), 400);
  if (resets.blocked(address(c))) return c.html(v.forgotPage('Too many tries. Wait an hour, or ask an admin for a new sign-in link.', who), 429);
  resets.record(address(c));
  startReset(c.env.DB, who, mayWrite).then((h) => h && tellThem(c, 'reset', h.email, h)).catch((e) => console.error(e));
  return c.html(v.forgotSentPage());
});
const oldLink = (c) => c.html(v.messagePage('This link has expired', 'Links work once, for an hour. You can ask for a new one from the sign-in page.'), 404);
// Opening the link only shows a form, because mail apps open links to check them.
app.get('/reset/:token', async (c) => { const h = await findReset(c.env.DB, c.req.param('token')); return h ? c.html(v.resetPage(h)) : oldLink(c); });
app.post('/reset/:token', async (c) => {
  if (wrongPasscodes.blocked(address(c))) return c.html(v.messagePage('Too many tries', 'Wait 15 minutes, then try again.'), 429);
  const db = c.env.DB, token = c.req.param('token'), made = await finishReset(db, token, String((await c.req.parseBody()).password ?? ''));
  if (!made) { wrongPasscodes.record(address(c)); return oldLink(c); }
  if (typeof made === 'string') return c.html(v.resetPage(await findReset(db, token), made), 400);
  await record(db, made, 'Reset their password by email'); tellThem(c, 'password', made.email, made);
  await startSession(c, sessionFor(made)); deleteCookie(c, 'view', { path: '/' });
  return c.redirect('/setlists', 303);
});
app.get('/recovery/:token', async (c) => { const h = await findEmail(c.env.DB, c.req.param('token')); return h ? c.html(v.recoveryPage(h)) : c.html(v.messagePage('This link has expired', 'Sign in and add your recovery email again.'), 404); });
app.post('/recovery/:token', async (c) => {
  const h = await finishEmail(c.env.DB, c.req.param('token'));
  if (!h) return c.html(v.messagePage('This link has expired', 'Sign in and add your recovery email again.'), 404);
  if (typeof h === 'string') return c.html(v.messagePage('That address is taken', h), 400);
  await record(c.env.DB, h, 'Set their recovery email'); if (h.email.toLowerCase() !== h.email_new.toLowerCase()) tellThem(c, 'moved', h.email, h);
  return c.html(v.messagePage('Address confirmed', 'If you forget your password, use “Forgot your password?” on the sign-in page.'));
});

// True when the page should show songherder controls.
const isHerder = (c) => c.get('herder');
const herdersOnly = async (c, next) => {
  if (!c.get('me')) return c.req.path === '/herd/save' ? c.json({ error: 'You’ve been signed out. Sign in again in another tab, then save.' }, 401) : c.redirect('/login', 303);
  await next();
};
const adminsOnly = async (c, next) => (c.get('me').admin ? next() : c.html(v.messagePage('Admins only', 'Sign in with your own admin account to manage songherders.'), 403));
// Archivists can use the tools that change many setlists at once. Everything else in /herd is for any songherder.
const isArchivist = (c) => Boolean(c.get('me')?.archivist);
const notArchivist = (c) => c.html(v.messagePage('Archivists only', 'This tool can change many setlists at once, so it’s for archivists. To fix one night, edit its setlist. An admin can make you an archivist.'), 403);
const archivistsOnly = async (c, next) => (isArchivist(c) ? next() : notArchivist(c));
const audit = (c, about, more) => record(c.env.DB, c.get('me'), about, more);
// Only ever sends people to a page on this site.
const safePath = (x, other = '/') => (/^\/(?![\/\\])[^\s\\]*$/.test(String(x ?? '')) ? String(x) : other);
const pageOf = (l) => `/setlists/${l.slug}/${l.date}`;
app.post('/view', async (c) => {
  const f = await c.req.parseBody();
  if (c.get('me') && f.as === 'public') setCookie(c, 'view', 'public', { httpOnly: true, sameSite: 'Lax', path: '/', secure: new URL(c.req.url).protocol === 'https:' });
  else deleteCookie(c, 'view', { path: '/' });
  return c.redirect(safePath(f.back), 303);
});
app.use('/herd', herdersOnly);
app.use('/herd/*', herdersOnly);
for (const tool of ['import', 'clean', 'tidy', 'links', 'link', 'match', 'who', 'twins', 'namesakes', 'aka', 'writers/name']) { app.use(`/herd/${tool}`, archivistsOnly); app.use(`/herd/${tool}/*`, archivistsOnly); }

// Songherder pages

app.get('/herd', (c) => c.redirect('/setlists', 303));

// Every title someone could pick, with its usual credit, and what the other names lead to.
const titlesFor = (c) => keep(c.env.DB, 'titles', () => readTitles(c.env.DB));
async function readTitles(db) {
  const songs = await all(db.prepare(`SELECT p.song, p.title_key, p.song_key, p.lead, p.credit, max(l.date) last FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE p.title_key <> '' GROUP BY p.title_key ORDER BY p.song`));
  // The song's own name is offered the way it leads. Its other names keep the spelling they're sung under.
  for (const r of songs) if (r.title_key === r.song_key) r.song = r.lead;
  const twins = await twinBook(db), pick = songs.filter((s) => !twins.bases.has(s.title_key)), have = new Set(pick.map((s) => s.title_key)), names = await otherNames(db);
  for (const t of twins.songs.values()) if (!have.has(t.song_key)) { have.add(t.song_key); pick.push({ song: t.title, credit: t.writer }); }
  for (const n of names) if (!have.has(n.main_key) && !twins.bases.has(n.main_key)) { have.add(n.main_key); pick.push({ song: n.main, credit: '' }); }
  for (const n of names.filter((x) => !x.times).sort((a, b) => byTitle(a.title, b.title))) pick.push({ song: n.title, credit: songs.find((s) => s.title_key === n.main_key)?.credit ?? '' });
  // Other names lead somewhere, so the editor can say where.
  const aliases = names.map((n) => ({ key: n.song_key, lead: n.main }));
  return { aliases, twins, songs: pick.sort((a, b) => byTitle(a.song, b.song)).map(({ song, credit }) => ({ song, credit })) };
}
async function editor(c, sing, setlist, rows, original) {
  const people = (await entries(c.env.DB, 'singer')).map((e) => e.text), groups = (await groupList(c.env.DB)).map(({ name, members }) => ({ name, members })), { aliases, twins, songs } = await titlesFor(c);
  return c.html(v.editorPage({ sing, setlist, rows, aliases, twins: [...twins.bases.values()].map((b) => ({ key: b.key, title: b.title, songs: b.songs.map((s) => ({ title: s.title, writer: s.writer })) })), singers: ['Everyone', ...people], groups, songs, sings: await sings(c.env.DB) }, original));
}
// The quick form for use during a sing. Singers come with the songs they usually sing, regulars at this sing first.
const lateNight = () => { const hour = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' })), today = chicagoToday(); if (hour >= 4) return today; const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
app.get('/herd/live', async (c) => {
  const db = c.env.DB, asked = c.req.query('date') ?? '', given = /^\d{4}-\d\d-\d\d$/.test(asked) && !isNaN(new Date(`${asked}T00:00:00Z`)) ? asked : '', now = lateNight();
  const open = (await sings(db)).filter((s) => !s.past).map((s) => ({ ...s, met: lastNthMonday(s.nth_monday || 1, given || now) })).sort((a, b) => b.met.localeCompare(a.met)), sing = open.find((s) => s.slug === c.req.query('sing')) ?? open[0];
  if (!sing) return c.notFound();
  // Opened in the day or two after a sing, it's for that sing.
  const date = given || (Date.parse(now) - Date.parse(sing.met) <= 2 * 86400_000 ? sing.met : now);
  const l = await db.prepare(`${LIST} WHERE l.sing_id = ? AND l.date = ?`).bind(sing.id, date).first();
  if (l?.status === 'published') return c.redirect(`/herd/edit/${l.id}`, 303);
  const rows = await keep(db, 'every line', () => all(db.prepare('SELECT p.singer, p.song, p.song_key, p.lead, l.date, l.sing_id FROM sung p JOIN setlists l ON l.id = p.setlist_id ORDER BY l.date DESC'))), titles = usualTitles(rows.filter((r) => r.song_key)), recent = new Date(Date.parse(date) - 2 * 365 * 86400_000).toISOString().slice(0, 10), people = new Map();
  for (const r of rows) for (const name of splitSingers(r.singer)) {
    if (!name || /^unknown$/i.test(name)) continue;
    const p = people.get(name) ?? { name, score: 0, songs: new Map() }; if (r.date >= recent) p.score += r.sing_id === sing.id ? 2 : 1;
    if (r.song_key) p.songs.set(r.song_key, (p.songs.get(r.song_key) ?? 0) + 1); people.set(name, p);
  }
  const singers = [...people.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).map((p) => [p.name, ...[...p.songs].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => titles.get(k))]);
  const { songs, aliases } = await titlesFor(c), counts = new Map(); for (const r of rows) counts.set(r.song_key, (counts.get(r.song_key) ?? 0) + 1);
  return c.html(v.livePage({ sing: { id: sing.id, slug: sing.slug, name: sing.name, venue: sing.venue }, setlist: l ? { id: l.id, title: l.title, date, intro: l.intro, version: l.version } : { title: titleFor(sing), date, intro: '' }, rows: l ? await rowsOf(db, l.id) : [],
    singers, groups: (await groupList(db)).map(({ name, members }) => ({ name, members })), songs: songs.map((s) => [s.song, s.credit ?? '', counts.get(songKey(s.song)) ?? 0]), aliases }, open));
});
app.get('/herd/new', async (c) => {
  const sing = await c.env.DB.prepare('SELECT * FROM sings WHERE slug = ?').bind(c.req.query('sing') ?? '').first();
  if (!sing) return c.notFound();
  return editor(c, sing, { title: titleFor(sing), date: lastNthMonday(sing.nth_monday || 1, chicagoToday()), intro: '', status: 'draft' }, []);
});
app.get('/herd/edit/:id', async (c) => {
  const l = await c.env.DB.prepare(`${LIST} WHERE l.id = ?`).bind(c.req.param('id')).first();
  if (!l) return c.notFound();
  const { id, title, date, intro, status, version } = l;
  return editor(c, { id: l.sing_id, name: l.name, venue: l.venue, slug: l.slug }, { id, title, date, intro, status, version }, await rowsOf(c.env.DB, l.id), (await c.env.DB.prepare('SELECT text FROM import_posts WHERE setlist_id = ?').bind(l.id).first())?.text);
});

app.post('/herd/save', async (c) => {
  // Requiring JSON makes cross-site requests need a CORS preflight, which is never granted.
  if (!c.req.header('content-type')?.startsWith('application/json')) return c.json({ error: 'Expected JSON.' }, 415);
  const b = await c.req.json().catch(() => null);
  const str = (x, max) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  const title = str(b?.title, 200), intro = str(b?.intro, 5000), date = str(b?.date, 10);
  if (!title) return c.json({ error: 'Add a title.' }, 400);
  const day = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(day) || day.toISOString().slice(0, 10) !== date) return c.json({ error: 'Pick a date.' }, 400);
  if (!Array.isArray(b.rows) || b.rows.length > 200) return c.json({ error: 'A setlist can have up to 200 songs.' }, 400);
  const rows = b.rows.map((r, at) => ({ at, as_typed: str(r?.as_typed, 200), singer: str(r?.singer, 200), song: str(r?.song, 200), credit: str(r?.credit, 300), comment: str(r?.comment, 500), after_break: [1, 2].includes(Number(r?.after_break)) ? Number(r.after_break) : 0 })).filter((r) => r.singer || r.song || r.credit || r.comment);
  const book = await singerBook(c.env.DB);
  for (const r of rows) r.singer = book.read(r.singer);

  const db = c.env.DB;
  const current = b.id ? await db.prepare('SELECT * FROM setlists WHERE id = ?').bind(b.id).first() : null;
  if (b.id && !current) return c.json({ error: 'This setlist was deleted. Copy anything you need before leaving.' }, 404);
  if (current?.status === 'published' && (!rows.length || rows.some((r) => !r.song))) return c.json({ error: 'This setlist is live, so every row needs a song.' }, 400);
  const singId = b.singId ?? current?.sing_id;
  if (!(await db.prepare('SELECT 1 FROM sings WHERE id = ?').bind(singId ?? 0).first())) return c.json({ error: 'Unknown sing.' }, 400);
  const clash = await db.prepare('SELECT id FROM setlists WHERE sing_id = ? AND date = ? AND id <> ?').bind(singId, date, b.id ?? 0).first();
  if (clash) return c.json({ error: 'There’s already a setlist for this sing on that date.', existing: clash.id }, 409);

  // A title or name that was corrected before is corrected again, unless it's already on this list or they've said to keep it.
  const right = await corrections(db), listed = current ? await rowsOf(db, current.id) : [], onList = { song: new Set(listed.map((r) => songKey(r.song))), singer: new Set(listed.flatMap((r) => splitSingers(r.singer).map(nameKey))) }, fixed = [];
  const correct = (r, field, was) => {
    const now = right[field](was);
    if (now === was || r.as_typed === was || onList[field].has(field === 'song' ? songKey(was) : nameKey(was))) return was;
    fixed.push({ at: r.at, field, was, now }); return now;
  };
  for (const r of rows) { if (r.song) r.song = correct(r, 'song', r.song); if (r.singer) r.singer = joinSingers(splitSingers(r.singer).flatMap((n) => splitSingers(correct(r, 'singer', n)))); }
  // New titles get the site's capitals. Changing the capitals of a title already on this list, when no other list has it, is left as typed.
  const written = await titleBook(db, current?.id ?? 0), had = new Set(listed.map((r) => r.song.toLowerCase()));
  for (const r of rows) if (!had.has(r.song.toLowerCase()) || written.known(r.song)) r.song = written(r.song);
  // One title can be two songs. The credit says which.
  const twins = await twinBook(db);
  for (const r of rows) Object.assign(r, twins.settle(r));

  const before = current && await snapshot(db, current.id);
  // All or nothing, and a stale save changes nothing.
  const saved = db.tx((q) => {
    const l = current ? q.get('UPDATE setlists SET title = ?, date = ?, intro = ?, sing_id = ?, version = version + 1 WHERE id = ? AND version = ? RETURNING id, version', title, date, intro, singId, b.id, b.version ?? 0)
      : q.get('INSERT INTO setlists (title, date, intro, save_token, sing_id) VALUES (?, ?, ?, ?, ?) RETURNING id, version', title, date, intro, crypto.randomUUID(), singId);
    if (l) saveLines(q, l.id, rows);
    return l;
  });
  if (!saved) return c.json({ error: 'Someone else changed this setlist since you opened it. Open it in a new tab to compare.', existing: b.id }, 409);
  await enlist(db, rows.map((r) => r.credit));
  const after = await snapshot(db, saved.id);
  if (!(b.live && current && await extendLive(db, c.get('me'), saved.id, after))) await audit(c, !current ? 'Started a setlist' : b.live ? LIVE : 'Edited', { setlist: saved.id, before, after });
  return c.json({ ...saved, ...(fixed.length && { fixed }) });
});

const missingFrom = (rows) => !rows.length ? 'Add at least one song before publishing.'
  : rows.some((r) => !r.song) ? 'Some rows have no song yet. Fill them in or remove them before publishing.' : '';

app.get('/herd/preview/:id', async (c) => {
  const l = await c.env.DB.prepare(`${LIST} WHERE l.id = ?`).bind(c.req.param('id')).first();
  const test = c.req.query('test');
  return l ? c.redirect(`${pageOf(l)}${test ? `?test=${encodeURIComponent(test)}#email` : c.req.query('changed') ? '?changed=1' : ''}`, 303) : c.notFound();
});
app.post('/herd/email/:id', async (c) => {
  const id = c.req.param('id'), origin = new URL(c.req.url).origin;
  const l = await c.env.DB.prepare(`${LIST} WHERE l.id = ? AND l.status = 'published'`).bind(id).first();
  if (!l || !mailOn(c.env)) return c.redirect(`/herd/preview/${id}`, 303);
  // If the setlist or a name choice changed since the preview, show the new version instead of sending it unseen.
  l.rows = named(await rowsOf(c.env.DB, l.id), await nameChoices(c.env.DB), 'site');
  const mail = setlistEmail(origin, l);
  if ((await c.req.parseBody()).seen !== await v.fingerprint(mail)) return c.redirect(`/herd/preview/${id}?changed=1#email`, 303);
  // Half a list is worse than waiting, so it goes only if everyone fits in what's left of the month.
  const { active, budget, mailing } = await mailingStatus(c.env, l.id);
  if (!mailing && active > budget.lists) return c.redirect(`/herd/preview/${id}?changed=1#email`, 303);
  await queueMailing(c.env, l.id, mail);
  await audit(c, 'Emailed the setlist', { setlist: l.id });
  deliverQueue(c.env, origin).catch((e) => console.error(e));
  return c.redirect(`/herd/preview/${id}#email`, 303);
});
app.post('/herd/email/:id/again', async (c) => {
  const id = c.req.param('id');
  if (mailOn(c.env)) { await sendAgain(c.env.DB, id); await audit(c, 'Sent the email again to people it may have missed', { setlist: Number(id) }); deliverQueue(c.env, new URL(c.req.url).origin).catch((e) => console.error(e)); }
  return c.redirect(`/herd/preview/${id}?test=again`, 303);
});
const tests = limiter({ minutes: 60, perAddress: 10, overall: 20 });
app.post('/herd/email/:id/test', async (c) => {
  const id = c.req.param('id'), db = c.env.DB, to = oneLine((await c.req.parseBody()).to, 254), back = (test) => c.redirect(`/herd/preview/${id}?test=${test}`, 303);
  const l = await db.prepare(`${LIST} WHERE l.id = ?`).bind(id).first();
  if (!l || !mailOn(c.env)) return c.redirect(`/herd/preview/${id}`, 303);
  if (!looksLikeEmail(to)) return back('address');
  if (tests.blocked(address(c))) return back('limit');
  tests.record(address(c));
  l.rows = named(await rowsOf(db, l.id), await nameChoices(db), 'site');
  const origin = new URL(c.req.url).origin, result = await sendTest(c.env, origin, setlistEmail(origin, l), to);
  if (result === 'sent') await audit(c, 'Sent a test email', { setlist: l.id });
  return back(result);
});
app.post('/herd/publish/:id', async (c) => {
  const id = c.req.param('id');
  if (!missingFrom(await rowsOf(c.env.DB, id))) {
    const { status } = await snapshot(c.env.DB, id) ?? {};
    if (status === 'draft') await audit(c, 'Published', { setlist: Number(id) });
    await c.env.DB.prepare(`UPDATE setlists SET status = 'published', published_at = coalesce(published_at, ?), version = version + 1 WHERE id = ? AND status = 'draft'`).bind(new Date().toISOString(), id).run();
    const l = await c.env.DB.prepare(`${LIST} WHERE l.id = ?`).bind(id).first();
    if (status === 'draft') return c.redirect(`${pageOf(l)}?published=1`, 303);
  }
  return c.redirect(`/herd/preview/${id}`, 303);
});
app.post('/herd/unpublish/:id', async (c) => {
  if ((await snapshot(c.env.DB, c.req.param('id')))?.status === 'published') await audit(c, 'Unpublished', { setlist: Number(c.req.param('id')) });
  await c.env.DB.prepare(`UPDATE setlists SET status = 'draft', version = version + 1 WHERE id = ? AND status = 'published'`).bind(c.req.param('id')).run();
  return c.redirect(`/herd/preview/${c.req.param('id')}`, 303);
});
app.post('/herd/delete/:id', async (c) => {
  const id = c.req.param('id'), draft = `SELECT id FROM setlists WHERE id = ? AND status = 'draft'`;
  const before = await snapshot(c.env.DB, id);
  if (before?.status === 'draft') await audit(c, `Deleted the draft “${before.title}”, ${before.date}`, { setlist: Number(id), before });
  c.env.DB.tx((q) => { const l = q.get(draft, id); if (l) { saveLines(q, l.id, []); q.run('DELETE FROM setlists WHERE id = ?', l.id); } });
  return c.redirect('/herd', 303);
});

// Importing old Facebook posts

const savedSingers = async (db) => (await all(db.prepare('SELECT name FROM people WHERE id IN (SELECT person_id FROM line_singers) ORDER BY id'))).map((p) => p.name);
async function waiting(db, where = 'setlist_id IS NULL AND skipped = 0') {
  const posts = await all(db.prepare(`SELECT * FROM import_posts WHERE ${where} ORDER BY posted DESC, id`));
  return assess(posts, {
    sings: await sings(db), setlists: await all(db.prepare('SELECT id, sing_id, date FROM setlists')),
    singers: await savedSingers(db), today: chicagoToday(),
  }).sort((a, b) => b.date.localeCompare(a.date));
}
const allDrafts = async (db) => (await all(db.prepare(`SELECT l.id, l.title, l.date, s.slug, s.venue, coalesce((SELECT group_concat(nullif(i.note, ''), ' ') FROM import_posts i WHERE i.setlist_id = l.id), '') note, count(p.id) songs
  FROM setlists l JOIN sings s ON s.id = l.sing_id LEFT JOIN performances p ON p.setlist_id = l.id WHERE l.status = 'draft' GROUP BY l.id ORDER BY l.date DESC`)));
// Every draft and unread post in one place.
app.get('/herd/drafts', async (c) => {
  const db = c.env.DB, drafts = await allDrafts(db);
  for (const l of drafts) l.missing = missingFrom(await rowsOf(db, l.id));
  return c.html(v.draftsPage({ drafts, posts: isArchivist(c) ? await waiting(db) : [], lists: await waitingCount(db), done: c.req.query('done'), archivist: isArchivist(c) }));
});
async function importPage(c, result) {
  const db = c.env.DB, skipped = await all(db.prepare('SELECT id, text FROM import_posts WHERE skipped = 1 AND setlist_id IS NULL ORDER BY id DESC'));
  return c.html(v.importPage((await waiting(db)).length, skipped, result));
}
const cut = (r) => ({ ...r, singer: r.singer.slice(0, 200), song: r.song.slice(0, 200), credit: r.credit.slice(0, 300) });
// The old post date stands as the publish date, so old setlists don't flood the RSS feed.
function draftFrom(q, post, sing, date, read, fix) {
  const rows = markBreaks(read.map(fix), post.text);
  const published = `${post.posted.slice(0, 10) || date}T12:00:00.000Z`;
  const { id } = q.get('INSERT INTO setlists (title, date, intro, save_token, sing_id, published_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', titleFor(sing), date, post.intro.slice(0, 5000), crypto.randomUUID(), sing.id, published);
  rows.forEach((r, i) => addLine(q, id, i, cut(r)));
  q.run('UPDATE import_posts SET setlist_id = ? WHERE id = ?', id, post.id);
}

app.get('/herd/import', (c) => importPage(c));
app.post('/herd/import', async (c) => {
  const db = c.env.DB, today = chicagoToday();
  const text = String((await c.req.parseBody()).page ?? '').slice(0, 3_000_000), result = { added: 0, had: 0, dated: 0, skipped: 0, missed: [], ignored: 0 };
  const found = splitPage(text, today), old = await all(db.prepare('SELECT * FROM import_posts'));
  const known = knownSingers(await savedSingers(db), [...old, ...found]);
  const read = (p) => { const r = readPost(p.text, known); return r && { ...p, rows: r.build(r.looksSwapped), cutOff: r.cutOff || r.clipped.length > 0, night: assess([p], { sings: [], setlists: [], singers: [], today })[0].date }; };
  const have = old.map(read).filter(Boolean);
  for (const post of found) {
    const p = read(post);
    if (!p) { if (nearMiss(post.text)) result.missed.push(post.text); else result.ignored++; continue; }
    // The same night can arrive twice: pasted, in a PDF, or shared again. The same list on another night is a new setlist.
    const twin = have.find((h) => (!h.posted || !p.posted || h.night === p.night) && overlap(h.rows, p.rows) >= 0.7);
    if (twin) {
      if (twin.skipped && !twin.setlist_id && !twin.counted) { twin.counted = true; result.skipped++; }
      if (!twin.posted && p.posted) { result.dated++; twin.posted = p.posted; twin.night = p.night; } else result.had++;
      if (twin.cutOff && !p.cutOff && !twin.setlist_id) Object.assign(twin, { text: p.text, rows: p.rows, cutOff: false });
      await db.prepare('UPDATE import_posts SET posted = ?, text = ? WHERE id = ?').bind(twin.posted, twin.text, twin.id).run();
      continue;
    }
    const made = await db.prepare('INSERT INTO import_posts (fingerprint, text, posted) VALUES (?, ?, ?) ON CONFLICT (fingerprint) DO NOTHING RETURNING id').bind(`${await fingerprint(p.rows)}-${p.night}`, p.text.slice(0, 20_000), p.posted).first();
    if (!made) { result.had++; continue; }
    have.push({ ...p, id: made.id });
    result.added++;
  }
  return importPage(c, result);
});
app.post('/herd/import/ready', async (c) => {
  const ready = (await waiting(c.env.DB)).filter((p) => !p.problems.length);
  const fix = await fixer(c.env.DB);
  if (ready.length) c.env.DB.tx((q) => { for (const p of ready) draftFrom(q, p, p.sing, p.date, p.rows, fix); });
  if (ready.length) await audit(c, `Made ${ready.length} ${ready.length === 1 ? 'draft' : 'drafts'} from Facebook posts`);
  return c.redirect(`/herd/drafts?done=made${ready.length}`, 303);
});
app.post('/herd/drafts', archivistsOnly, async (c) => {
  const picked = new Set((await c.req.formData()).getAll('id').map(Number)), ok = [];
  for (const l of await allDrafts(c.env.DB)) if (picked.has(l.id) && !missingFrom(await rowsOf(c.env.DB, l.id))) ok.push(l);
  if (ok.length) await c.env.DB.batch(ok.map((l) => c.env.DB.prepare(`UPDATE setlists SET status = 'published', published_at = coalesce(published_at, ?), version = version + 1 WHERE id = ? AND status = 'draft'`).bind(new Date().toISOString(), l.id)));
  for (const l of ok) await audit(c, 'Published', { setlist: l.id });
  return c.redirect(`/herd/drafts?done=published${ok.length}`, 303);
});
app.get('/herd/import/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id')), post = (await waiting(c.env.DB)).find((p) => p.id === id);
  if (!post) return c.redirect('/herd/drafts', 303);
  if (post.existing) {
    const have = new Set((await rowsOf(c.env.DB, post.existing.id)).map((r) => r.song_key)), here = await Promise.all(post.rows.map((r) => mainKey(c.env.DB, songKey(r.song))));
    post.extra = post.rows.filter((r, i) => !have.has(here[i]));
    post.haveCount = have.size;
  }
  return c.html(v.importPostPage({ ...post, rows: markBreaks(post.rows, post.text) }, await sings(c.env.DB), c.req.query('error')));
});
app.post('/herd/import/:id{[0-9]+}/draft', async (c) => {
  const db = c.env.DB, id = Number(c.req.param('id')), f = await c.req.parseBody();
  const post = (await waiting(db)).find((p) => p.id === id), sing = (await sings(db)).find((s) => s.slug === f.sing), date = String(f.date ?? '');
  if (!post) return c.redirect('/herd/drafts', 303);
  if (!sing || !/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(Date.parse(date))) return c.redirect(`/herd/import/${id}?error=missing`, 303);
  if (await db.prepare('SELECT 1 FROM setlists WHERE sing_id = ? AND date = ?').bind(sing.id, date).first()) return c.redirect(`/herd/import/${id}?error=taken`, 303);
  const fix = await fixer(db); db.tx((q) => draftFrom(q, post, sing, date, post.build(f.swap === 'yes'), fix));
  const made = await db.prepare('SELECT setlist_id FROM import_posts WHERE id = ?').bind(id).first();
  await audit(c, 'Made a draft from a Facebook post', { setlist: made.setlist_id });
  return c.redirect(`/herd/edit/${made.setlist_id}`, 303);
});
// Swaps an existing setlist's songs for the ones in the post. Its title, intro and comments stay.
app.post('/herd/import/:id{[0-9]+}/replace', async (c) => {
  const db = c.env.DB, id = Number(c.req.param('id')), post = (await waiting(db)).find((p) => p.id === id);
  if (!post?.existing) return c.redirect('/herd/drafts', 303);
  const target = post.existing.id, rows = markBreaks(post.rows.map(await fixer(db)), post.text), before = await snapshot(db, target);
  const kept = new Map((await rowsOf(db, target)).filter((r) => r.comment && r.song_key).map((r) => [r.song_key, r.comment]));
  db.tx((q) => {
    saveLines(q, target, rows.map((r) => ({ ...cut(r), comment: kept.get(songByKey(q, songKey(r.song))?.address ?? songKey(r.song)) ?? r.comment ?? '' })));
    q.run('UPDATE setlists SET version = version + 1 WHERE id = ?', target);
    q.run('UPDATE import_posts SET setlist_id = ? WHERE id = ?', target, id);
  });
  await audit(c, 'Updated from a Facebook post', { setlist: target, before, after: await snapshot(db, target) });
  return c.redirect(`/herd/preview/${target}`, 303);
});
app.post('/herd/import/restore', async (c) => {
  await c.env.DB.prepare('UPDATE import_posts SET skipped = 0 WHERE skipped = 1 AND setlist_id IS NULL').run();
  return c.redirect('/herd/import', 303);
});
app.post('/herd/import/:id{[0-9]+}/:what{skip|restore}', async (c) => {
  await c.env.DB.prepare('UPDATE import_posts SET skipped = ? WHERE id = ? AND setlist_id IS NULL').bind(c.req.param('what') === 'skip' ? 1 : 0, c.req.param('id')).run();
  return c.redirect(c.req.param('what') === 'skip' ? '/herd/drafts?done=skipped' : '/herd/drafts', 303);
});

// Merging duplicates and renaming everywhere

const kindOf = (x) => (x === 'singer' ? 'singer' : 'song');
// Pairs used most come first: the highest average use of the two titles, once they've been sung 5 times between them.
// The rest follow in order of how likely they are.
const byUse = (pairs) => { const used = ({ pair: [a, b] }) => a.count + b.count, often = pairs.filter((m) => used(m) >= 5); return [...often.sort((x, y) => used(y) - used(x)), ...pairs.filter((m) => used(m) < 5)]; };
const openPairs = async (db, kind, fresh = false) => byUse(await (kind === 'song' ? songPairsNow : singerPairsNow)(db, fresh));
async function recentChanges(db, kind, list) {
  const recent = await changesMade(db, kind);
  // Each change links to where the song or singer is now, following any later renames.
  const here = new Set(list.map((e) => (kind === 'song' ? songKey(e.text) : e.text.toLowerCase()))), same = (t) => (kind === 'song' ? songKey(t) : t.toLowerCase());
  // A title two songs share has a page listing both.
  if (kind === 'song') for (const k of (await twinBook(db)).bases.keys()) here.add(k);
  // The list runs newest first, so by the time a change comes up, where its new name ended up is already known.
  const ended = new Map();
  for (const r of recent) {
    const now = ended.get(same(r.new)) ?? r.new; ended.set(same(r.old), now);
    if (here.has(same(now))) r.href = kind === 'song' ? `/songs/${encodeURIComponent(songKey(now))}` : `/herd/singers/${encodeURIComponent(now)}`;
  }
  return recent;
}
// Titles that different songs share, with how many nights don't say which song it was.
const unsorted = async (db, book) => Promise.all([...book.bases.values()].map(async (b) => ({ ...b, nights: (await twinNights(db, b.key)).rows.filter((r) => r.song_key === b.key).length })));
// Everything waiting to be cleaned up, with how many of each.
app.get('/herd/clean', async (c) => {
  const db = c.env.DB, [pairs, people, who, roud, aka, videos, book] = await Promise.all([openPairs(db, 'song'), openPairs(db, 'singer'), unclear(db), roudIdeas(db), openNames(db), videoList(db), twinBook(db)]);
  const twins = (await unsorted(db, book)).reduce((n, b) => n + b.nights, 0);
  return c.html(v.cleanPage({ pairs: pairs.length, people: people.length, who: who.length, sure: who.filter((x) => x.level === 'very').length, roud: roud.length, aka: aka.length, videos: videos.filter((x) => !x.answer).length, twins }));
});
app.get('/herd/tidy', async (c) => {
  const db = c.env.DB, kind = kindOf(c.req.query('kind')), list = await entries(db, kind), recent = await recentChanges(db, kind, list), pairs = await openPairs(db, kind), page = Math.max(1, Math.min(9999, parseInt(c.req.query('page'), 10) || 1));
  if (kind === 'singer') return c.html(v.tidyPage({ kind, list, recent, pairs, page, from: c.req.query('from'), done: c.req.query('done') }));
  return c.html(v.tidyPage({ kind, list, recent, pairs, page, show: c.req.query('show') === 'roud' ? 'roud' : '', ...(await linked(db)), from: c.req.query('from'), openNames: Boolean(c.req.query('names')), done: c.req.query('done') }));
});
// After an answer, or for the next page: which cards are still open, more cards if wanted, and the sections that changed.
app.post('/herd/tidy/pairs', async (c) => {
  const db = c.env.DB, f = await c.req.formData(), kind = kindOf(String(f.get('kind') ?? '')), show = kind === 'song' && f.get('show') === 'roud' ? 'roud' : '', have = new Set(f.getAll('have').map(String)), list = await entries(db, kind), every = await openPairs(db, kind, Boolean(f.get('again')));
  const sharing = every.filter((m) => m.shared?.length), pairs = show ? sharing : every, rest = pairs.filter((m) => !have.has(v.pairId(m))), next = f.get('more') ? rest.slice(0, v.PAIR_PAGE) : [], again = pairs.filter((m) => v.pairId(m) === f.get('again'));
  const { names = [], families = [] } = kind === 'song' ? await linked(db) : {};
  return c.json({ open: pairs.map(v.pairId).filter((x) => have.has(x)), left: rest.length - next.length, total: pairs.length, every: every.length, sharing: sharing.length, cards: String(await v.pairCards(kind, show, next)), again: again.length ? String(await v.pairCards(kind, show, again)) : '',
    sections: { linked: String(await v.linkedPart(names, families)), recent: String(await v.recentPart(kind, await recentChanges(db, kind, list))) } });
});
// Remembers that two songs or singers are different, so they aren't offered again.
const sayApart = (db, kind, a, b) => db.tx((q) => { const [x, y] = [a, b].map((t) => (kind === 'song' ? songFor(q, t) : personFor(q, t))); setApart(q, kind, x?.id, y?.id); return Boolean(x && y); });
app.post('/herd/tidy', async (c) => {
  const db = c.env.DB, f = await c.req.parseBody(), kind = kindOf(f.kind), back = `/herd/tidy?kind=${kind}`;
  const text = (x) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), from = text(f.from), to = text(f.to);
  if (f.what === 'different') {
    if (sayApart(db, kind, from, to)) await audit(c, `Marked “${from}” and “${to}” as different ${kind}s`);
    return c.redirect(`${back}#same`, 303);
  }
  if (!keyOf(kind, from) || !keyOf(kind, to)) return c.redirect(`${back}&done=missing`, 303);
  const n = await rename(db, kind, from, to);
  if (n) await audit(c, `Changed the ${kind} “${from}” to “${to}” everywhere (${n} ${n === 1 ? 'line' : 'lines'})`);
  return c.redirect(`${back}&done=${n}${f.what === 'merge' ? '#same' : ''}`, 303);
});
async function singerMatches(db, name) {
  const key = keyOf('singer', name), no = await apart(db, 'singer');
  const people = await entries(db, 'singer'), me = people.find((e) => e.key === key);
  const names = me ? people.filter((e) => e !== me && alike('singer', me.text, e.text) !== null && !no.has([e.key, key].sort().join('\n'))).slice(0, 6).map((e) => ({ pair: [me, e], why: [] })) : [];
  return { names, short: isShort(name), nights: await unclearFor(db, name) };
}
// The page's script asks for JSON, and gets the message in place of the redirect.
app.use('/herd/match', async (c, next) => {
  await next();
  if (!/application\/json/.test(c.req.header('accept') ?? '') || c.res.status !== 303) return;
  const to = new URL(c.res.headers.get('location'), 'http://x').searchParams, done = to.get('done') ?? '';
  c.res = c.json({ ok: Boolean(done) && !['0', 'missing', 'two', 'unread', 'nowriter', 'how'].includes(done), stays: ['writer', 'details'].includes(done), undo: /^[1-9]\d*$/.test(done), message: done === '0' ? 'Nothing was changed. One of these may have been renamed already.' : done ? v.tidySaid(done, to.get('kind')) : 'Nothing was changed.' });
});
// Settles two titles or names from wherever they were suggested, then goes back there.
app.post('/herd/match', async (c) => {
  const db = c.env.DB, f = await c.req.parseBody(), kind = kindOf(f.kind), a = oneLine(f.a, 200), b = oneLine(f.b, 200), [x, y] = [keyOf(kind, a), keyOf(kind, b)];
  // Stay in the view the answer came from.
  const list = f.from === 'link' && kind === 'song' ? `/herd/link?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}` : `/herd/tidy?kind=${kind}${f.from === 'roud' ? '&show=roud' : ''}`;
  if (!x || !y || x === y) return c.redirect(list, 303);
  // The card's answer, and what it went on to ask, as one of the changes below.
  if (!f.what && !f.keep && !f.tie && !f.pick && !f.fix) {
    const title = String(f.title ?? 'a'), named = title === 'other' ? oneLine(f.other, 200) : title.startsWith('=') ? oneLine(title.slice(1), 200) : '';
    if (f.answer === 'same' && (f.old === 'fix' || kind === 'singer')) { if (title === 'a' || title === 'b') f.keep = title; else { f.keep = 'fix'; f.to = named; } }
    else if (f.answer === 'same') { f.tie = title === 'a' || title === 'b' ? `names:${title}` : 'names:other'; f.lead = named; }
    else if (f.answer === 'related' && kind === 'song') { if (!RELATIONS.includes(f.how)) return c.redirect(`${list}&done=how`, 303); f.tie = `related:${/^[ab]$/.test(f.first) ? f.first : 'none'}`; }
    else f.what = 'writers';
  }
  if (f.rab) { f.ra = f.rab; f.rb = f.rab; }
  // Writers typed on the card are saved with whichever button was pressed.
  const wrote = kind === 'song' ? [['a', a], ['b', b]].map(([k, title]) => ({ title, by: oneLine(f[`w${k}`], 300), was: oneLine(f[`was${k}`], 300) })).filter((w) => w.by !== w.was) : [];
  if (wrote.some((w) => w.by && !writerParts(w.by).length)) return c.redirect(f.from === 'page' ? `/songs/${encodeURIComponent(await mainKey(db, x))}?done=unread#matches` : `${list}&done=unread#same`, 303);
  // A Roud number picked for either song is saved the same way.
  const picked = kind === 'song' ? [['a', a], ['b', b]].map(([k, title]) => ({ title, n: readRoud(f[`r${k}`]) })).filter((r) => r.n) : [];
  const number = async (title, n) => { await setRoud(db, await mainKey(db, songKey(title)), n, c.get('me')?.name || 'A songherder'); await audit(c, `Said “${title}” is Roud ${n}`); };
  // A name from the Roud listing: another title to lead with, or a better way to write this one.
  if (kind === 'song' && f.pick) { f.tie = 'names:other'; f.lead = f.pick; } else if (kind === 'song' && f.fix) { f.keep = 'fix'; f.to = f.fix; }
  // "names:a" is one song with different names, led by the first. "related:none" is two songs, neither the main one.
  const [, tie = '', first = ''] = String(f.tie ?? '').match(/^(names|related):(a|b|none|other)$/) ?? [], other = tie === 'names' && first === 'other', lead = first === 'a' ? a : first === 'b' ? b : other ? oneLine(f.lead, 200) : '';
  if (other && !songKey(lead)) return c.redirect(`${list}&done=missing`, 303);
  if (tie) f.what = tie;
  let stay = a, done = f.what === 'different' ? 'apart' : f.what === 'names' || f.what === 'related' ? 'linked' : f.what === 'writers' ? 'writer' : '';
  const together = f.keep || f.what === 'names';
  if (!together) { for (const w of wrote) await setWriters(c, w.title, w.by); for (const r of picked) await number(r.title, r.n); }
  if (f.keep === 'fix') {
    const to = oneLine(f.to, 200);
    if (!keyOf(kind, to) || (kind === 'singer' && splitSingers(to).length !== 1)) return c.redirect(`${list}&done=${keyOf(kind, to) ? 'two' : 'missing'}#same`, 303);
    let n = 0;
    for (const from of [a, b]) {
      const some = await rename(db, kind, from, to); n += some;
      if (some) await audit(c, `Changed the ${kind} “${from}” to “${to}” everywhere (${some} ${some === 1 ? 'line' : 'lines'})`);
    }
    stay = to; done = String(n);
  } else if (f.keep === 'a' || f.keep === 'b') {
    const [to, from] = f.keep === 'a' ? [a, b] : [b, a], n = await rename(db, kind, from, to); stay = to; done = String(n);
    if (n) await audit(c, `Changed the ${kind} “${from}” to “${to}” everywhere (${n} ${n === 1 ? 'line' : 'lines'})`);
  } else if (f.what === 'names' && kind === 'song') { if (other ? [await joinNames(db, a, b), await leadWith(db, a, lead)].some(Boolean) : await joinNames(db, a, b, lead)) await audit(c, `Joined “${a}” and “${b}” as names for one song${lead && `, led by “${lead}”`}`); }
  else if (f.what === 'related' && kind === 'song') { await relate(db, a, b, lead, oneLine(f.family, 100), f.how); await audit(c, `Linked “${a}” and “${b}” as related songs${lead && `, led by “${lead}”`}`); }
  else if (f.what === 'writers' && kind === 'song') { if (picked.length) done = 'details'; else if (!wrote.length) done = 'nowriter'; }
  else if (f.what === 'different') { sayApart(db, kind, a, b); await audit(c, `Marked “${a}” and “${b}” as different ${kind}s`); }
  else return c.redirect(list, 303);
  // One song now, so one writer: the one typed for the title that stayed, or else the other.
  if (together && wrote.length) { const w = wrote.find((q) => songKey(q.title) === songKey(stay)) ?? wrote[0]; await setWriters(c, stay, w.by); }
  // One number too. The one picked for the title that stayed wins, and the other's only fills a gap.
  if (together && picked.length) { const own = picked.find((r) => songKey(r.title) === songKey(stay)); if (own || !(await roudNumbers(db)).has(await mainKey(db, songKey(stay)))) await number(stay, (own ?? picked[0]).n); }
  // The same pair may be waiting on the list of ideas.
  if (kind === 'song' && f.what !== 'writers') for (const i of await openIdeas(db)) if ([songKey(i.a), songKey(i.b)].sort().join() === [x, y].sort().join()) await db.prepare('UPDATE link_ideas SET answer = ? WHERE id = ?').bind(f.what === 'related' ? 'related' : f.what === 'different' ? 'neither' : 'same', i.id).run();
  if (f.from === 'link' && kind === 'song') return f.what === 'writers' ? c.redirect(`${list}&done=${done}`, 303) : c.redirect(`/songs/${encodeURIComponent(await mainKey(db, songKey(stay)))}?done=${/^\d+$/.test(done) ? `ren-${done}` : done}`, 303);
  if (f.from !== 'page') return c.redirect(`${list}${done && `&done=${done}`}#${f.what === 'writers' ? `p-${x}-${y}` : 'same'}`, 303);
  if (kind === 'song') return c.redirect(`/songs/${encodeURIComponent(await mainKey(db, songKey(stay)))}#matches`, 303);
  const [p] = singerParts(stay, await nameChoices(db), 'site');
  return c.redirect(p?.page ? `${await singerPath(p.name, p.text, c.env.SESSION_SECRET)}#matches` : `/herd/singers/${encodeURIComponent(stay)}`, 303);
});

// Words for songs by people who sing here
const wordsAbout = async (c) => {
  const db = c.env.DB, key = await mainKey(db, c.req.param('key')), rows = await all(db.prepare('SELECT song_id, song_key, lead FROM sung WHERE song_key = ?').bind(key));
  const own = (await ownWords(db)).get(key);
  return rows.length ? { key, id: rows[0].song_id, title: rows[0].lead, writers: await localWriters(db, key), now: own ? (own.words ? own : undefined) : wordsFor(key) } : null;
};
app.get('/herd/words/:key', async (c) => { const s = await wordsAbout(c); return s ? c.html(v.wordsPage(s)) : c.notFound(); });
app.post('/herd/words/:key', async (c) => {
  const s = await wordsAbout(c), f = await c.req.parseBody(); if (!s) return c.notFound();
  const words = String(f.words ?? '').replace(/\r/g, '').replace(/[ \t]+$/gm, '').trim(), about = oneLine(f.about, 300), page = `/songs/${encodeURIComponent(s.key)}#words`;
  const save = (text) => c.env.DB.prepare('INSERT INTO song_words (song_id, words, about, who, at) VALUES (?, ?, ?, ?, ?)').bind(s.id, text, about, c.get('me')?.name ?? '', new Date().toISOString()).run();
  if (f.what === 'remove') { if (s.now) { await save(''); await audit(c, `Took down the words to “${s.title}”`); } return c.redirect(page, 303); }
  const again = (error) => c.html(v.wordsPage(s, { ...f, error }), 400);
  if (!s.writers.length && !s.now) return again('The credit needs to name someone who sings here first.');
  if (!words) return again('Add the words.');
  if (words.length > 20_000) return again('That’s too long.');
  if (s.writers.length && f.ok !== '1') return again('Check with the writer first, then tick the box.');
  await save(words); await audit(c, `${s.now ? 'Changed' : 'Added'} the words to “${s.title}”`);
  return c.redirect(page, 303);
});

// Roud numbers: suggestions to confirm, and one song at a time from its page
const ROUD_PAGE = 100;
// Which song each recording is of.
app.get('/herd/videos', archivistsOnly, async (c) => {
  const db = c.env.DB, list = await videoList(db), titles = new Map((await entries(db, 'song')).map((e) => [e.key, e.text])); for (const n of await otherNames(db)) titles.set(n.main_key, n.main);
  return c.html(v.videosPage({ list: list.map((x) => ({ ...x, song: titles.get(x.key) ?? '' })), titles: [...titles.values()].sort(byTitle), on: await videosPublic(db), admin: Boolean(c.get('me')?.admin), done: c.req.query('done') }));
});
app.post('/herd/videos', archivistsOnly, async (c) => {
  const db = c.env.DB, f = await c.req.formData(), get = (k) => oneLine(f.get(k), 200), who = c.get('me')?.name || 'A songherder', back = (done) => c.redirect(`/herd/videos?done=${done}`, 303);
  if (get('show')) { if (!c.get('me')?.admin) return back('admin'); const on = get('show') === 'on'; await setVideosPublic(db, on); await audit(c, on ? 'Turned on recordings for everyone' : 'Hid recordings from the public'); return back(on ? 'on' : 'off'); }
  const known = new Map((await videoList(db)).map((x) => [x.id, x]));
  if (get('undo')) { const x = known.get(get('undo')); if (x) await db.prepare("UPDATE videos SET answer = NULL, who = '', at = '' WHERE id = ?").bind(x.id).run(); return back('undone'); }
  const no = get('what') === 'no'; let n = 0, lost = 0;
  for (const id of new Set(f.getAll('s').map(String))) {
    const x = known.get(id); if (!x) continue;
    const key = no ? '' : await mainKey(db, songKey(get(`t-${id}`))); if (!no && (!key || !(await knownTitle(db, key)))) { lost++; continue; }
    await answerVideo(db, id, no ? 'no' : 'yes', key, who); n++;
  }
  if (n) await audit(c, no ? `Left out ${n} ${n === 1 ? 'recording' : 'recordings'}` : `Matched ${n} ${n === 1 ? 'recording' : 'recordings'} to songs`);
  return back(`${no ? 'no' : 'yes'}-${n}-${lost}`);
});
app.get('/herd/roud', archivistsOnly, async (c) => {
  const ideas = await roudIdeas(c.env.DB), pages = Math.max(1, Math.ceil(ideas.length / ROUD_PAGE)), page = Math.min(pages, Math.max(1, Math.trunc(Number(c.req.query('page'))) || 1));
  return c.html(v.roudPage({ ideas: ideas.slice((page - 1) * ROUD_PAGE, page * ROUD_PAGE), total: ideas.length, page, pages, recent: await roudRecent(c.env.DB), done: c.req.query('done') }));
});
app.post('/herd/roud', async (c) => {
  const db = c.env.DB, f = await c.req.formData(), who = c.get('me')?.name || 'A songherder', get = (k) => oneLine(f.get(k), 200);
  const title = (key) => knownTitle(db, key);
  const back = (done) => c.redirect(`/herd/roud?${new URLSearchParams([...(readRoud(get('page')) ? [['page', get('page')]] : []), ['done', done]])}`, 303);
  // From a song's own page. An empty box takes the number away.
  if (get('song')) {
    const key = await mainKey(db, get('song')), name = await title(key), typed = get('number'), n = readRoud(typed), page = `/songs/${encodeURIComponent(key)}`;
    if (!name) return c.notFound();
    if (typed && !n) return c.redirect(`${page}?done=notroud`, 303);
    await setRoud(db, key, n, who); await audit(c, n ? `Said “${name}” is Roud ${n}` : `Took the Roud number off “${name}”`);
    return c.redirect(`${page}?done=roud`, 303);
  }
  if (!isArchivist(c)) return notArchivist(c);
  if (get('undo')) { const key = get('undo'), name = await title(key); if (name) { await setRoud(db, key, null); await audit(c, `Took back the Roud answer for “${name}”`); } return back('undone'); }
  const none = get('what') === 'none'; let done = 0;
  for (const key of new Set(f.getAll('s').map((s) => String(s).slice(0, 200)))) {
    const name = await title(key), n = none ? 0 : readRoud(get(`n-${key}`)); if (!name || n === null) continue;
    const main = await mainKey(db, key);
    await setRoud(db, main, n, who); await audit(c, n ? `Said “${name}” is Roud ${n}` : `Said the suggested Roud number is wrong for “${name}”`); done++;
    if (!n) continue;
    // Names from the same listing, if they were left checked, and the title picked to lead.
    const listed = await otherListed(db, main, n), kept = new Set(f.getAll(`a-${key}-${n}`).map(String)), lead = get(`l-${key}`);
    for (const x of listed.names) if (kept.has(x.key) && x.name !== lead && await addName(db, name, x.name) === 'added') await audit(c, `Added “${x.name}” as another name for “${name}”`);
    if (lead && lead !== name && listed.spelled.includes(lead)) { const lines = await rename(db, 'song', name, lead); if (lines) await audit(c, `Changed the song “${name}” to “${lead}” everywhere (${lines} ${lines === 1 ? 'line' : 'lines'})`); }
    else if (listed.names.some((x) => x.name === lead) && await leadWith(db, name, lead)) await audit(c, `Made “${lead}” the lead title for “${name}”`);
  }
  return back(`${none ? 'none' : 'yes'}-${done}`);
});

// Corrects a writer's name wherever it's credited, or says it isn't a writer.
app.post('/herd/writers/name', async (c) => {
  const f = await c.req.parseBody(), key = writerKey(String(f.name ?? '')), from = oneLine(f.name, 100), to = f.what === 'not' ? '' : tidyName(oneLine(f.to, 100));
  if (!key || (f.what !== 'not' && !writerKey(to))) return c.redirect(`/writers/${encodeURIComponent(key)}`, 303);
  c.env.DB.tx((q) => {
    const add = 'INSERT INTO person_names (key, name, person_id) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET name = ?2, person_id = ?3', who = to ? ensurePerson(q, to) : null;
    q.run(add, key, from, who);
    // The name it's changed to may once have been corrected to something else.
    if (to && writerKey(to) !== key) q.run(add, writerKey(to), to, who);
  });
  await audit(c, to ? `Changed the writer “${from}” to “${to}”` : `Said “${from}” isn’t a writer`);
  return c.redirect(to ? `/writers/${encodeURIComponent(writerKey(to))}?done=name` : '/writers', 303);
});
// Says who wrote a song, for every night it was sung. Empty goes back to the credits.
async function setWriters(c, title, writers) {
  const db = c.env.DB, key = await mainKey(db, songKey(title));
  await db.prepare('UPDATE songs SET writers = ?, writers_who = ?, writers_at = ? WHERE address = ?').bind(writers, writers ? c.get('me')?.name ?? '' : '', writers ? new Date().toISOString() : '', key).run();
  await enlist(db, [], [writers]);
  await audit(c, writers ? `Said “${title}” was written by ${writers}` : `Went back to the credits for who wrote “${title}”`);
}
app.post('/herd/writers/song', async (c) => {
  const db = c.env.DB, f = await c.req.parseBody(), title = oneLine(f.song, 200), key = await mainKey(db, songKey(title)), writers = oneLine(f.writers, 300), to = f.from === 'writer' ? `/writers/${encodeURIComponent(writerKey(writers))}` : `/songs/${encodeURIComponent(key)}`;
  if (!key || !(await knownTitle(db, title)) || (f.from === 'writer' && !writerKey(writers))) return c.redirect(`${to}?done=unknown`, 303);
  if (writers && !writerParts(writers).length) return c.redirect(`${to}?done=unknown`, 303);
  await setWriters(c, title, writers);
  return c.redirect(`${to}?done=writer`, 303);
});

app.post('/herd/tidy/undo/:id{[0-9]+}', async (c) => {
  const was = await c.env.DB.prepare('SELECT * FROM renames WHERE id = ? AND undone = 0').bind(c.req.param('id')).first();
  const n = was ? await undo(c.env.DB, was.id) : 0;
  if (n) await audit(c, `Undid changing the ${was.kind} “${was.old}” to “${was.new}”`);
  return c.redirect(`/herd/tidy?kind=${kindOf((await c.req.parseBody()).kind)}&done=${n ? 'back' : 'stuck'}#recent`, 303);
});

// Every night and song in one file, drafts and full names included, so it stays behind the sign-in.
app.get('/herd/download', async (c) => {
  const rows = await all(c.env.DB.prepare(`SELECT l.id, l.date, l.title, l.status, l.intro, s.name, s.venue, p.position, p.song, p.singer, p.credit, p.comment,
    max(p.after_break) OVER (PARTITION BY l.id ORDER BY p.position) break_done
    FROM setlists l JOIN sings s ON s.id = l.sing_id LEFT JOIN sung p ON p.setlist_id = l.id ORDER BY l.date, l.id, p.position`));
  return c.body(historyCsv(rows), 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="pub-sings-${chicagoToday()}.csv"` });
});

// Changing a title or a singer on every night takes an archivist. A song's writer is one fact about one song, so any songherder can approve that.
const mayReach = (c, g) => scopes(g).filter((s) => s === 'here' || g.field === 'credit' || isArchivist(c));
const withScopes = (c) => (g) => ({ ...g, scopes: mayReach(c, g), blocked: g.field !== 'other' && !mayReach(c, g).length });
async function fixesFor(c, where, value) { return (await all(c.env.DB.prepare(`SELECT g.*, coalesce((SELECT address FROM songs WHERE id = g.song_id), '') song_key FROM suggestions g WHERE g.status = 'open' AND ${where} ORDER BY g.id`).bind(value))).map(withScopes(c)); }
// Songlists sent in
app.get('/herd/submissions', async (c) => {
  const db = c.env.DB, known = await savedSingers(db);
  const read = (m) => ({ ...m, rows: readList(m.text, known).rows });
  return c.html(v.submissionsPage((await waitingLists(db)).map(read), await waitingLists(db, 'dismissed'), c.req.query('done')));
});
app.post('/herd/submissions/:id{[0-9]+}', async (c) => {
  const db = c.env.DB, id = Number(c.req.param('id')), f = await c.req.parseBody(), m = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first();
  const from = m?.who ? ` (from ${m.who})` : '';
  if (f.what === 'restore' && m?.status === 'dismissed') { await settleList(db, id, 'open'); await audit(c, `Brought back a songlist sent in for ${m.date}${from}`); return c.redirect('/herd/submissions', 303); }
  if (m?.status !== 'open') return c.redirect('/herd/submissions?done=gone', 303);
  if (f.what !== 'draft') { await settleList(db, id, 'dismissed'); await audit(c, `Dismissed a songlist sent in for ${m.date}${from}`); return c.redirect('/herd/submissions?done=dismissed', 303); }
  if (await db.prepare('SELECT 1 FROM setlists WHERE sing_id = ? AND date = ?').bind(m.sing_id, m.date).first()) return c.redirect('/herd/submissions?done=taken', 303);
  const { rows } = readList(m.text, await savedSingers(db));
  if (!rows.length) return c.redirect('/herd/submissions?done=unread', 303);
  const sing = (await sings(db)).find((s) => s.id === m.sing_id);
  // What the sender wrote around the songs stays off the page. It's still on this list for the songherder to read.
  const fix = await fixer(db); db.tx((q) => draftFrom(q, { id: null, text: m.text, posted: '', intro: '' }, sing, m.date, rows, fix));
  const made = await db.prepare('SELECT id FROM setlists WHERE sing_id = ? AND date = ?').bind(m.sing_id, m.date).first();
  await settleList(db, id, 'used'); await audit(c, `Made a draft from a songlist sent in${from}`, { setlist: made.id });
  return c.redirect(`/herd/edit/${made.id}`, 303);
});

// Working out who a first name is
// How many to show at once under "Your call". The choice is remembered on that device.
const WHO_SHOW = ['50', '100', '200', 'all'];
app.get('/herd/who', async (c) => {
  const db = c.env.DB, q = c.req.query(), full = oneLine(q.full, 100), every = await unclear(db), list = Number(q.list) || null, name = oneLine(q.name, 100).toLowerCase();
  const those = every.filter((x) => (!list || x.list === list) && (!name || x.short.toLowerCase() === name) && (!full || x.offers[0]?.name.toLowerCase() === full.toLowerCase())), look = those.filter((x) => x.level === 'likely' || x.level === 'maybe');
  const asked = q.show ?? getCookie(c, 'who_show'), show = WHO_SHOW.includes(asked) ? asked : WHO_SHOW[0], size = show === 'all' ? Math.max(1, look.length) : Number(show);
  if (q.show && show === q.show) setCookie(c, 'who_show', show, { path: '/herd/who', maxAge: 60 * 60 * 24 * 365, httpOnly: true, sameSite: 'Lax', secure: new URL(c.req.url).protocol === 'https:' });
  const pages = Math.max(1, Math.ceil(look.length / size)), page = Math.min(pages, Math.max(1, Math.trunc(Number(q.page)) || 1));
  return c.html(v.whoPage({ very: those.filter((x) => x.level === 'very'), look: look.slice((page - 1) * size, page * size), show, sizes: WHO_SHOW.filter((s, i) => !i || s === 'all' || look.length > Number(s)), looking: look.length, none: those.filter((x) => x.level === 'none'), page, pages, list: list && those[0], listId: list, name, full, every,
    people: (await entries(db, 'singer')).map((e) => e.text).filter((n) => !isShort(n)), recent: await answered(db, 300), done: q.done }));
});
app.post('/herd/who', async (c) => {
  const db = c.env.DB, f = await c.req.formData(), get = (k) => oneLine(f.get(k), 200), back = (done) => {
    const to = new URLSearchParams([['list', get('onlist')], ['name', get('onname')], ['full', get('onfull')], ['page', get('page')], ['done', done]].filter(([, x]) => x)); return c.redirect(`/herd/who?${to}`, 303);
  };
  if (get('undo')) { const a = await takeBack(db, Number(get('undo'))); if (a) await audit(c, a.name ? `Took back “${a.short}” being ${a.name}` : `Started asking about “${a.short}” again`, { setlist: a.setlist_id }); return back('undone'); }
  if (get('always')) { await leave(db, null, get('always')); await audit(c, `Said “${get('always')}” is the whole name`); return back('left'); }
  const typed = async (text) => { if (!text) return ''; const book = await singerBook(db); return joinSingers(splitSingers(book.read(text)).map((n) => book.known.get(n.toLowerCase()) ?? n)); };
  const say = async (list, short, name) => {
    const before = await snapshot(db, list), n = before ? await identify(db, list, short, name) : 0;
    if (n) await audit(c, `Said “${short}” is ${name}`, { setlist: list, before, after: await snapshot(db, list) });
    return n;
  };
  // Each checked row carries its own answer. Under "Very likely", `only` keeps to one group.
  if (get('calls')) {
    let changed = 0, left = 0, blank = 0;
    const checked = f.getAll('u').map((u) => String(u).match(/^(\d+)\|(\d+)\|(.+)$/s)).filter(Boolean)
      .filter(([, i, , short]) => !get('only') || `${short.toLowerCase()}|${get(`as${i}`).slice(3)}` === get('only'));
    if (!checked.length) return back('none');
    for (const [, i, list, name] of checked) {
      const short = name.slice(0, 200), as = get(`as${i}`), full = as === 'other' ? await typed(get(`other${i}`)) : as.startsWith('is ') ? as.slice(3) : '';
      if (as === 'leave') { await leave(db, Number(list), short); await audit(c, `Left “${short}” as it is`, { setlist: Number(list) }); left++; } else if (full) changed += await say(Number(list), short, full); else blank++;
    }
    return back(`${changed}-${left}-${blank}`);
  }
  const picked = f.getAll('u').map(String).map((u) => { const at = u.indexOf('|'); return { list: Number(u.slice(0, at)), short: u.slice(at + 1).slice(0, 200) }; }).filter((u) => u.list && u.short);
  if (get('leave')) { for (const u of picked) { await leave(db, u.list, u.short); await audit(c, `Left “${u.short}” as it is`, { setlist: u.list }); } return back('left'); }
  // A typed name wins over a button. Known names keep their usual spelling.
  const name = get('other') ? await typed(get('other')) : get('name');
  if (!name) return back('empty');
  let changed = 0;
  for (const u of picked) changed += await say(u.list, u.short, name);
  return back(String(changed));
});

// Other names for a song, such as its first line. Suggested ones wait here to be checked.
app.get('/herd/aka', async (c) => c.html(v.akaPage({ ideas: await openNames(c.env.DB), have: await Promise.all((await extraNames(c.env.DB)).map(async (n) => ({ ...n, main: await knownTitle(c.env.DB, n.main_key) }))), list: await entries(c.env.DB, 'song'), done: c.req.query('done') })));
app.post('/herd/aka', async (c) => {
  const db = c.env.DB, f = await c.req.formData(), get = (k) => oneLine(f.get(k), 200), who = c.get('me')?.name ?? '';
  const add = async (song, name) => { const said = await addName(db, song, name); if (said === 'added') await audit(c, `Added “${name}” as another name for “${await knownTitle(db, await mainKey(db, songKey(song)))}”`); return said; };
  const page = async (done) => c.redirect(f.get('from') === 'page' ? `/songs/${encodeURIComponent(await mainKey(db, songKey(get('song'))))}?done=name-${done}` : `/herd/aka?done=${done}`, 303);
  if (get('remove')) {
    const key = get('remove'), n = (await extraNames(db)).find((x) => x.song_key === key);
    if (n) { await splitName(db, key); await audit(c, `Took “${n.title}” off “${await knownTitle(db, n.main_key)}”`); }
    return page('removed');
  }
  if (get('name')) return page(await add(get('song'), get('name')));
  const no = f.get('what') === 'no', open = new Map((await openNames(db)).map((x) => [String(x.id), x])); let n = 0;
  for (const id of new Set(f.getAll('s').map(String))) {
    const x = open.get(id); if (!x || (!no && await add(x.title, x.name) !== 'added')) continue;
    await db.prepare('UPDATE name_ideas SET answer = ?, who = ?, at = ? WHERE id = ?').bind(no ? 'no' : 'yes', who, new Date().toISOString(), x.id).run(); n++;
  }
  return page(n ? `${no ? 'hid' : 'added'}${n}` : 'none');
});
// Different songs with one title: say who wrote each, then sort the nights that don't say which.
app.get('/herd/twins', async (c) => {
  const db = c.env.DB, asked = oneLine(c.req.query('song'), 200), book = await twinBook(db), key = songKey(asked), at = book.songs.get(key)?.base_key ?? await mainKey(db, key);
  if (!at) return c.html(v.twinsIndexPage((await unsorted(db, book)).sort((a, b) => b.nights - a.nights || byTitle(a.title, b.title))));
  const { base, rows } = await twinNights(db, at);
  if (!base && !rows.length) return c.redirect('/herd/twins', 303);
  const title = base?.title ?? await knownTitle(db, at) ?? rows[0].song, credits = new Map();
  for (const r of rows) if (r.credit && !/^trad/i.test(r.credit)) credits.set(r.credit, (credits.get(r.credit) ?? 0) + 1);
  return c.html(v.twinsPage({ title, base, rows, credits: [...credits].sort((a, b) => b[1] - a[1]).slice(0, 12), done: c.req.query('done') }));
});
app.post('/herd/twins', async (c) => {
  const db = c.env.DB, f = await c.req.formData(), title = oneLine(f.get('song'), 150), key = songKey(title), back = (done) => c.redirect(`/herd/twins?${new URLSearchParams({ song: title, done })}`, 303);
  if (!key) return c.redirect('/herd/twins', 303);
  if (f.get('what') === 'split') {
    const writers = f.getAll('writer').map((w) => oneLine(w, 40).replace(/[()]/g, '').trim()).filter(Boolean), made = await splitTitle(db, title, writers);
    if (made === 'unknown') return back('writers');
    await audit(c, `Said “${title}” is more than one song: ${(await twinBook(db)).bases.get(key).songs.map((s) => s.writer).join(', ')}`);
  }
  const { base, rows } = await twinNights(db, key), book = await twinBook(db), moved = new Map();
  if (!base) return back('writers');
  for (const r of rows) {
    const said = f.get(`n-${r.id}`), to = f.get('what') === 'split' ? (r.song_key === key ? book.byCredit(base, r.credit)?.song_key : null) : said === null ? null : String(said);
    if (to === null || to === undefined || (to || key) === r.song_key || (to && !base.songs.some((s) => s.song_key === to))) continue;
    const before = await snapshot(db, r.setlist_id);
    db.tx((q) => moveLine(q, r, base, to));
    const writer = base.songs.find((s) => s.song_key === to)?.writer;
    await audit(c, writer ? `Said “${title}” is the one by ${writer}` : `Said it’s unclear which “${title}” this is`, { setlist: r.setlist_id, before, after: await snapshot(db, r.setlist_id) });
    moved.set(to, (moved.get(to) ?? 0) + 1);
  }
  return back(`moved${[...moved.values()].reduce((a, b) => a + b, 0)}`);
});

// Two people with the same name.
app.get('/herd/namesakes', async (c) => {
  const found = await namesakes(c.env.DB, oneLine(c.req.query('name'), 100));
  return found.people.length ? c.html(v.namesakesPage({ ...found, done: c.req.query('done') })) : c.redirect('/herd/names', 303);
});
app.post('/herd/namesakes', async (c) => {
  const db = c.env.DB, f = await c.req.formData(), from = oneLine(f.get('from'), 100), to = oneLine(f.get('to'), 100), nights = [...new Set(f.getAll('night').map(Number).filter(Number.isInteger))];
  const back = (done) => c.redirect(`/herd/namesakes?${new URLSearchParams({ name: from, done })}`, 303);
  if (!nights.length) return back('none');
  const before = new Map(await Promise.all(nights.map(async (id) => [id, await snapshot(db, id)]))), moved = moveNights(db, from, to, nights);
  if (moved === 'name') return back('name');
  for (const id of moved) await audit(c, `Said “${from}” was “${to}”`, { setlist: id, before: before.get(id), after: await snapshot(db, id) });
  return back(`moved${moved.length}`);
});

// Alternate titles and song families. These once had a page of their own.
app.get('/herd/links', (c) => { const song = oneLine(c.req.query('song'), 200); return c.redirect(song ? `/herd/link?a=${encodeURIComponent(song)}` : '/herd/tidy', 302); });
app.get('/herd/link', async (c) => {
  const db = c.env.DB, a = oneLine(c.req.query('a'), 200), b = oneLine(c.req.query('b'), 200), done = c.req.query('done'), [x, y] = await Promise.all([a, b].map(async (t) => (songKey(t) ? knownTitle(db, await mainKey(db, songKey(t))) : '')));
  if (x && y && x !== y) return c.html(v.linkPage({ m: await pairOf(db, x, y), families: (await linked(db)).families, said: done ? v.tidySaid(done, 'song') : '' }));
  const said = a && !x ? `“${a}” isn’t on any setlist. Pick one from the list.` : b && !y ? `“${b}” isn’t on any setlist. Pick one from the list.` : x && y ? `“${a}” and “${b}” are already one song.` : '';
  return c.html(v.linkPage({ a, b, said, list: await entries(db, 'song') }));
});
app.post('/herd/links', async (c) => {
  const db = c.env.DB, f = await c.req.parseBody(), a = oneLine(f.a, 200), b = oneLine(f.b, 200), family = oneLine(f.family, 100);
  const back = (done) => c.redirect(`/herd/tidy?kind=song&done=${done}${f.from === 'names' ? '&names=1#linked' : ''}`, 303);
  if (!(await knownTitle(db, a)) || !(await knownTitle(db, b))) return back('unknown');
  const lead = f.lead === 'a' ? a : f.lead === 'b' ? b : '', other = f.lead === 'other' && f.kind !== 'related' ? oneLine(f.title, 200) : '';
  if (songKey(a) === songKey(b)) return back('already');
  if (!lead && !songKey(other) && !(f.kind === 'related' && f.lead === 'none')) return back('lead');
  if (f.kind === 'related') { const name = await relate(db, a, b, lead, family, f.how); await audit(c, `Linked “${a}” and “${b}” as related songs (${name})`); return back('linked'); }
  const joined = await joinNames(db, a, b, lead), led = other && await leadWith(db, a, other);
  if (!joined && !led) return back('already');
  await audit(c, `Joined “${a}” and “${b}” as names for one song${led ? `, led by “${other}”` : ''}`);
  return back('linked');
});
// Puts another title in the lead, for one song's names or for a family.
app.post('/herd/links/lead', async (c) => {
  const db = c.env.DB, f = await c.req.parseBody(), key = String(f.key ?? ''), title = oneLine(f.title, 200);
  // From a song's own page: any title can lead.
  if (f.to !== undefined) {
    if (f.old === 'fix' && songKey(oneLine(f.to, 200))) {
      const to = oneLine(f.to, 200), n = await rename(db, 'song', title, to); if (n) await audit(c, `Changed the song “${title}” to “${to}” everywhere (${n} ${n === 1 ? 'line' : 'lines'})`);
      return c.redirect(`/songs/${encodeURIComponent(await mainKey(db, songKey(n ? to : title)))}?done=ren-${n}`, 303);
    }
    const to = oneLine(f.to, 200), done = await leadWith(db, key, to);
    if (done) await audit(c, `Made “${to}” the lead title for “${title}”`);
    return c.redirect(`/songs/${encodeURIComponent(await mainKey(db, key))}${done ? '' : '?done=notlead'}`, 303);
  }
  if (f.family) await leadFamily(db, Number(f.family), key); else await leadName(db, key);
  await audit(c, `Made “${title}” the lead title`);
  return c.redirect(`/herd/tidy?kind=song&done=lead-set${f.family ? '' : '&names=1'}#linked`, 303);
});
app.post('/herd/links/undo', async (c) => {
  const f = await c.req.parseBody(), key = String(f.key ?? ''), title = oneLine(f.title, 200);
  if (f.family) await leaveFamily(c.env.DB, Number(f.family), key); else await splitName(c.env.DB, key);
  await audit(c, `Unlinked “${title}”`);
  return c.redirect(`/herd/tidy?kind=song&done=unlinked${f.family ? '' : '&names=1'}#linked`, 303);
});

// Suggested fixes, waiting and settled.
app.get('/herd/suggestions', async (c) => {
  const db = c.env.DB;
  return c.html(v.suggestionsPage((await listSuggestions(db, "g.status = 'open' ORDER BY g.id")).map(withScopes(c)), (await listSuggestions(db, "g.status <> 'open' ORDER BY g.settled_at DESC LIMIT 30")).map((g) => ({ ...g, blocked: Boolean(g.rename_id) && !isArchivist(c) })), c.req.query('done')));
});
app.post('/herd/suggestions/:id{[0-9]+}', async (c) => {
  const f = await c.req.parseBody(), id = Number(c.req.param('id')), db = c.env.DB, g = await db.prepare('SELECT * FROM suggestions WHERE id = ?').bind(id).first();
  if (!g) return c.redirect('/herd/suggestions?done=gone', 303);
  const reach = mayReach(c, g);
  if ((f.what === 'approve' && g.field !== 'other' && !reach.length) || (f.what === 'reopen' && g.rename_id && !isArchivist(c))) return notArchivist(c);
  const what = `${FIELDS[g.field].toLowerCase()}: “${oneLine(f.what === 'approve' && f.to ? f.to : g.wanted, 300)}”`, before = g.setlist_id ? await snapshot(db, g.setlist_id) : null;
  let done = 'dismissed';
  if (f.what === 'approve') done = await approve(db, id, f.to, reach.includes(f.scope) ? f.scope : reach[0]);
  else if (f.what === 'reopen') { await reopen(db, id); done = 'reopened'; }
  else await dismiss(db, id);
  if (typeof done === 'number' || done === 'dismissed' || done === 'reopened') await audit(c, `${typeof done === 'number' ? 'Approved' : done === 'dismissed' ? 'Dismissed' : 'Reopened'} a suggested fix. ${what[0].toUpperCase()}${what.slice(1)}${g.who ? ` (from ${g.who})` : ''}`,
    { setlist: g.setlist_id, ...(before && done !== 'dismissed' && { before, after: await snapshot(db, g.setlist_id) }) });
  // From a night's or song's own page, go back there. A song's address changes with its title.
  if (f.from === 'page') {
    const l = g.setlist_id && await db.prepare(`${LIST} WHERE l.id = ?`).bind(g.setlist_id).first();
    const key = g.field === 'song' && typeof done === 'number' ? songKey(oneLine(f.to, 300)) : g.song_key;
    return c.redirect(l ? `${pageOf(l)}?done=${done}#fixes` : `/songs/${encodeURIComponent(key)}?done=${done}`, 303);
  }
  return c.redirect(`/herd/suggestions?done=${done}`, 303);
});

app.get('/herd/names', async (c) => {
  const choices = await nameChoices(c.env.DB);
  const people = (await entries(c.env.DB, 'singer')).map((e) => ({ name: e.text, count: e.count, choice: choices.get(e.key) }));
  return c.html(v.namesPage(people, (await groupList(c.env.DB)).map((g) => ({ ...g, members: joinSingers(g.members) })), c.req.query('error'), isArchivist(c)));
});
// Everything one singer has sung, alone or with others. A group's page has what all its members sang together.
app.get('/herd/singers/:name', async (c) => {
  const db = c.env.DB, asked = c.req.param('name').trim();
  const found = (await groupList(db)).find((g) => g.name.toLowerCase() === asked.toLowerCase()), group = found && { ...found, members: joinSingers(found.members) };
  const wanted = (found ? found.members : [asked]).map((n) => n.toLowerCase());
  const rows = (await all(db.prepare(`SELECT p.song, p.song_key, p.singer, p.comment, l.id, l.date, l.status, s.venue FROM sung p
    JOIN setlists l ON l.id = p.setlist_id JOIN sings s ON s.id = l.sing_id WHERE p.id IN (${sungBy}) ORDER BY l.date DESC, p.position`).bind(JSON.stringify(wanted)))).map((r) => ({ ...r, names: splitSingers(r.singer) }));
  if (!rows.length && !group) return c.notFound();
  const name = group?.name ?? rows[0].names.find((n) => n.toLowerCase() === wanted[0]);
  return c.html(v.singerPage(name, group, rows.map((r) => ({ ...r, others: r.names.filter((n) => !wanted.includes(n.toLowerCase())) })), isArchivist(c)));
});
app.post('/herd/groups', async (c) => {
  const f = await c.req.parseBody(), name = String(f.name ?? '').trim().slice(0, 100), db = c.env.DB;
  if (f.what === 'delete') { await db.prepare('DELETE FROM groups WHERE name = ?').bind(name).run(); await audit(c, `Removed the group “${name}”`); return c.redirect('/herd/names', 303); }
  const members = (await singerBook(db)).read(String(f.members ?? '').slice(0, 500));
  // A group's name is read as one singer, so it can't contain "and" or a comma, or be someone's own name.
  const taken = (await entries(db, 'singer')).some((e) => e.key === name.toLowerCase());
  if (splitSingers(name).length !== 1 || splitSingers(members).length < 2 || !isPerson(name) || taken) return c.redirect(`/herd/names?error=${taken ? 'taken' : 'group'}`, 303);
  db.tx((q) => {
    q.run('INSERT INTO groups (name) VALUES (?) ON CONFLICT (name) DO NOTHING', name);
    setMembers(q, q.get('SELECT id FROM groups WHERE name = ?', name).id, splitSingers(members).map((n) => ensurePerson(q, n)));
  });
  await audit(c, `Saved the group “${name}”: ${members}`);
  return c.redirect('/herd/names', 303);
});
// Someone else wrote songs under this singer's name, or it turns out to be the singer after all.
app.post('/herd/credits', async (c) => {
  const f = await c.req.parseBody(), db = c.env.DB, name = oneLine(f.name, 200), other = f.other === '1', [p] = singerParts(name, await nameChoices(db), 'site');
  if (!p) return c.redirect('/singers', 303);
  await db.prepare('UPDATE people SET other_writer = ? WHERE key = ?').bind(other ? 1 : 0, nameKey(name)).run();
  await audit(c, other ? `Said song credits naming ${name} mean someone else` : `Linked song credits naming ${name} to the singer`);
  return c.redirect(p.page ? await singerPath(p.name, p.text, c.env.SESSION_SECRET) : `/herd/singers/${encodeURIComponent(name)}`, 303);
});
app.post('/herd/names', async (c) => {
  const f = await c.req.formData(), names = f.getAll('name').map(String), picked = f.getAll('choice').map(String), db = c.env.DB, now = await nameChoices(db);
  // Only what's different, so the history says what someone really changed.
  const changed = names.map((name, i) => ({ name, choice: Object.hasOwn(CHOICES, picked[i]) ? picked[i] : '' })).filter((x) => (now.get(x.name.toLowerCase()) ?? '') !== x.choice);
  if (changed.length) {
    db.tx((q) => { for (const x of changed) q.run('UPDATE people SET shown = ? WHERE id = ?', x.choice || null, ensurePerson(q, x.name)); });
    const said = changed.slice(0, 5).map((x) => `${x.name}: ${x.choice ? CHOICES[x.choice].toLowerCase() : 'no choice'}`).join('; ');
    await audit(c, `Changed how ${changed.length === 1 ? 'a singer is' : `${changed.length} singers are`} named. ${said}${changed.length > 5 ? '; and more' : ''}`);
  }
  // From a singer's own page, go back to it. Someone who's now "Not named" has no public page.
  if (f.get('from') === 'singer' && names[0]) {
    const [p] = singerParts(names[0], await nameChoices(db), 'site');
    return c.redirect(p?.page ? await singerPath(p.name, p.text, c.env.SESSION_SECRET) : `/herd/singers/${encodeURIComponent(names[0])}`, 303);
  }
  return c.redirect('/herd/names', 303);
});

// Who changed what
app.get('/herd/history', async (c) => {
  const page = Math.max(1, Math.trunc(Number(c.req.query('page'))) || 1), setlist = Number(c.req.query('setlist')) || null;
  const rows = await historyRows(c.env.DB, { setlist, page });
  const entries = rows.slice(0, HISTORY_PAGE).map((h) => ({ ...h, changes: h.before && h.after ? changesBetween(JSON.parse(h.before), JSON.parse(h.after)) : [], lost: h.before && !h.after ? JSON.parse(h.before) : null }));
  return c.html(v.historyPage(entries, { page, more: rows.length > HISTORY_PAGE, setlist }));
});

// Songherders and their sign-ins
const peoplePage = async (c, extra = {}, status = 200) => c.html(v.peoplePage(await people(c.env.DB), { shared: await sharedOn(c.env.DB), me: c.get('me'), ...extra }), status);
// Home, About and Contact
const pagesOnly = async (c, next) => (canEdit(c) ? next() : c.req.header('content-type')?.includes('json') ? c.json({ error: 'You can’t edit web pages. Ask an admin.' }, 403) : c.html(v.messagePage('You can’t edit web pages', 'An admin can turn that on for you, on the Songherders page.'), 403));
app.use('/herd/pages', pagesOnly);
app.use('/herd/pages/*', pagesOnly);
app.get('/herd/pages', (c) => c.html(v.layout('Edit web pages', v.pagesList(PAGES), { herder: true })));
app.post('/herd/pages/photo', async (c) => {
  const MAX = 4_000_000, w = Number(c.req.query('w')), h = Number(c.req.query('h'));
  if (Number(c.req.header('content-length') ?? 0) > MAX) return c.json({ error: 'That photo is too big.' }, 413);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length > MAX) return c.json({ error: 'That photo is too big.' }, 413);
  if (!photoType(bytes) || ![w, h].every((x) => Number.isInteger(x) && x > 0 && x <= 5000)) return c.json({ error: 'That isn’t a photo we can use. Try a JPG or PNG.' }, 400);
  return c.json({ src: await addPhoto(c.env.DB, bytes, w, h, c.get('me').name) });
});
const pageName = '/herd/pages/:page{home|about|contact}';
app.get(`${pageName}/edit`, async (c) => {
  const db = c.env.DB, page = c.req.param('page');
  return c.html(editorPage(page, await loadPage(db, page), { photos: await photoList(db), latest: await newest(db), signup: signupsOn(c.env), sings: await all(db.prepare('SELECT slug, name, venue FROM sings ORDER BY past, nth_monday, id')) }));
});
app.get(pageName, async (c) => c.html(versionsPage(c.req.param('page'), await versions(c.env.DB, c.req.param('page')), v.when)));
app.get(`${pageName}/:id{[0-9]+}`, async (c) => {
  const page = c.req.param('page'), id = Number(c.req.param('id')), old = await loadPage(c.env.DB, page, id);
  return old ? showPage(c, page, { version: id, mode: { version: { id, when: id ? v.when(old.at) : '' } } }) : c.notFound();
});
app.post(pageName, async (c) => {
  const db = c.env.DB, page = c.req.param('page'), f = await c.req.json().catch(() => null), now = await loadPage(db, page);
  if (f?.base !== now.id) return c.json({ error: `${now.who ?? 'Someone'} saved this page while you were editing. Copy anything you want to keep, then open the page again.` }, 409);
  const content = await checkPage(db, page, f.content);
  if (typeof content === 'string') return c.json({ error: content }, 400);
  await savePage(db, page, content, c.get('me').name);
  await audit(c, `Edited the ${PAGES[page].title} page`);
  return c.json({ ok: true });
});
app.post(`${pageName}/restore`, async (c) => {
  const db = c.env.DB, page = c.req.param('page'), old = await loadPage(db, page, Number((await c.req.parseBody()).id));
  if (old) { await savePage(db, page, old.content, c.get('me').name); await audit(c, `Brought back an earlier ${PAGES[page].title} page`); }
  return c.redirect(`${PAGES[page].path}?saved=1`, 303);
});
// Who gets messages from the Contact page
app.use('/herd/messages', adminsOnly);
app.use('/herd/messages/*', adminsOnly);
const messagesPage = async (c, more = {}, code = 200) => c.html(v.contactListPage(await contactPeople(c.env.DB), { on: mailOn(c.env), ...more }), code);
app.get('/herd/messages', (c) => messagesPage(c));
app.post('/herd/messages', async (c) => {
  const b = await c.req.parseBody(), name = oneLine(b.name, 80), email = String(b.email ?? '').trim(), error = await addContact(c.env.DB, name, email);
  if (error) return messagesPage(c, { error, f: { name, email } }, 400);
  await audit(c, `Added ${name} to the people who get Contact messages`);
  return c.redirect('/herd/messages', 303);
});
app.post('/herd/messages/:id{[0-9]+}/remove', async (c) => {
  const gone = await removeContact(c.env.DB, Number(c.req.param('id')));
  if (gone) await audit(c, `Removed ${gone.name} from the people who get Contact messages`);
  return c.redirect('/herd/messages', 303);
});
app.use('/herd/people', adminsOnly);
app.use('/herd/people/*', adminsOnly);
app.get('/herd/people', (c) => peoplePage(c));
const linkFor = (c, token) => `${new URL(c.req.url).origin}/invite/${token}`;
app.post('/herd/people', async (c) => {
  const f = await c.req.parseBody(), name = oneLine(f.name, 80);
  if (!name) return peoplePage(c, { error: 'Fill in a name.' }, 400);
  if ((await people(c.env.DB)).some((p) => p.name.toLowerCase() === name.toLowerCase())) return peoplePage(c, { error: `${name} is already on the list. Use “New link” if they need one.` }, 400);
  const { id, token } = await addPerson(c.env.DB, name, f.admin === '1');
  if (f.pages === '1') await setPerson(c.env.DB, id, { pages: 1 });
  if (f.archivist === '1') await setPerson(c.env.DB, id, { archivist: 1 });
  await audit(c, `Invited ${name}${f.admin === '1' ? ' as an admin' : f.archivist === '1' ? ' as an archivist' : ''}`);
  return peoplePage(c, { link: linkFor(c, token), forName: name });
});
app.post('/herd/people/shared', async (c) => {
  const on = (await c.req.parseBody()).on === '1';
  await setShared(c.env.DB, on);
  await audit(c, on ? 'Turned the shared passcode back on' : 'Turned off the shared passcode');
  return c.redirect('/herd/people', 303);
});
app.post('/herd/people/:id{[0-9]+}', async (c) => {
  const db = c.env.DB, id = Number(c.req.param('id')), { what } = await c.req.parseBody(), p = (await people(db)).find((x) => x.id === id);
  if (!p) return peoplePage(c, { error: 'That person isn’t on the list any more.' }, 404);
  if (what === 'link') {
    if (!p.active) return peoplePage(c, { error: `Turn ${p.name}’s sign-in back on first.` }, 400);
    const token = await invite(db, id);
    await audit(c, `Made a new sign-in link for ${p.name}`);
    return peoplePage(c, { link: linkFor(c, token), forName: p.name });
  }
  const change = { off: { active: 0 }, on: { active: 1 }, admin: { admin: 1 }, herder: { admin: 0 }, archivist: { archivist: 1 }, noarchivist: { archivist: 0 }, pages: { pages: 1 }, nopages: { pages: 0 } }[what];
  if (!change) return c.redirect('/herd/people', 303);
  const done = await setPerson(db, id, change);
  if (typeof done === 'string') return peoplePage(c, { error: done }, 400);
  await audit(c, { off: `Turned off ${p.name}’s sign-in`, on: `Turned ${p.name}’s sign-in back on`, admin: `Made ${p.name} an admin`, herder: `Removed ${p.name} as an admin`, archivist: `Made ${p.name} an archivist`, noarchivist: `Removed ${p.name} as an archivist`, pages: `Let ${p.name} edit web pages`, nopages: `Stopped ${p.name} from editing web pages` }[what]);
  return c.redirect('/herd/people', 303);
});
app.get('/herd/account', (c) => (c.get('me').shared ? c.redirect('/setlists', 303) : c.html(v.accountPage(c.get('me'), '', false, mailOn(c.env) && { sent: ['sent', 'failed', 'off'].find((x) => x === c.req.query('email')) }))));
app.post('/herd/account', async (c) => {
  const me = c.get('me'), db = c.env.DB;
  if (me.shared) return c.redirect('/setlists', 303);
  const f = await c.req.parseBody(), again = (error, status = 400) => c.html(v.accountPage({ ...me, login: oneLine(f.login, 100) }, error, false, mailOn(c.env) && {}), status);
  if (wrongPasscodes.blocked(address(c))) return again('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  wrongPasscodes.record(address(c));
  const { password } = await db.prepare('SELECT password FROM herders WHERE id = ?').bind(me.id).first();
  if (!(await checkPassword(String(f.current ?? '').slice(0, 300), password))) return again('Your current password isn’t right.', 401);
  wrongPasscodes.forgive(address(c));
  const made = await setPassword(db, me.id, oneLine(f.login, 100), String(f.password ?? ''));
  if (typeof made === 'string') return again(made);
  await audit(c, 'Changed their own sign-in'); tellThem(c, 'password', made.email, made);
  await startSession(c, sessionFor(made));
  return c.html(v.accountPage(made, '', true, mailOn(c.env) && {}));
});
app.post('/herd/account/email', async (c) => {
  const me = c.get('me'), db = c.env.DB; if (me.shared || !mailOn(c.env)) return c.redirect('/setlists', 303);
  const f = await c.req.parseBody(), email = String(f.email ?? '').trim(), again = (error, status = 400) => c.html(v.accountPage({ ...me, typed: email }, '', false, { error }), status);
  if (email && !looksLikeEmail(email)) return again('That doesn’t look like an email address. Check it and try again.');
  if (wrongPasscodes.blocked(address(c)) || resets.blocked(address(c))) return again('Too many tries. Wait a while, then try again.', 429);
  wrongPasscodes.record(address(c));
  const { password } = await db.prepare('SELECT password FROM herders WHERE id = ?').bind(me.id).first();
  if (!(await checkPassword(String(f.current ?? '').slice(0, 300), password))) return again('Your current password isn’t right.', 401);
  wrongPasscodes.forgive(address(c));
  if (!email) { await startEmail(db, me.id, ''); await audit(c, 'Took off their recovery email'); tellThem(c, 'moved', me.email, me); return c.redirect('/herd/account?email=off#recovery', 303); }
  resets.record(address(c));
  return c.redirect(`/herd/account?email=${await sendConfirm(c, me, email)}#recovery`, 303);
});

app.notFound((c) => c.html(v.messagePage('Page not found', 'That setlist or page isn’t here. It may have been unpublished.'), 404));
app.onError((err, c) => {
  if (err.getResponse) return err.getResponse();
  console.error(err);
  return c.req.path === '/herd/save' ? c.json({ error: 'The server couldn’t save that. Try again.' }, 500) : c.html(v.messagePage('Something broke', 'Try again in a moment.'), 500);
});

export default app;
