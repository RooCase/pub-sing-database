import { byTitle, PAUSE_NAMES } from '../public/setlist-text.js';
import { html, raw } from 'hono/html';
import { asset } from './assets.js';
import { CHOICES } from './names.js';
import { dateFormat, longDate, paragraphs, place, findWords, lookups, songKey, shownCredit } from './text.js';
import { wordsFor } from './lyrics.js';
import { SORTS, TIMES, YEARS, browseUrl, isPlain } from './browse.js';
import { roudUrl, ROUD_SEARCH } from './roud.js';
import { tidyTitle, videoUrl } from './videos.js';
import { FIELDS } from './suggest.js';
import { songStats, singerStats } from './stats.js';
import { RESTED_FROM } from './history.js';
import { viewer } from './viewer.js';
import { MIN_PASSWORD, INVITE_DAYS } from './accounts.js';
import { fbHelper } from './fb-helper.js';

const json = (v) => raw(JSON.stringify(v).replace(/</g, '\\u003c'));

const postButton = (action, fields, text, label) => html`<form method="post" action="${action}">${Object.entries(fields).map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}">`)}<button class="link" ${label ? html`aria-label="${label}"` : ''}>${text}</button></form>`;
// Everything songherders do with setlists. It sits under The Music in the menu, and starts open in that part of the site.
const toolsMenu = ({ me, fixes, lists }, open) => html`<details class="tools-menu" ${open ? raw('open') : ''}><summary>Tools${fixes + lists ? html` (${fixes + lists})` : ''}</summary><nav aria-label="Songherder tools"><a href="/herd/drafts">Drafts</a><a href="/herd/suggestions">Suggested fixes${fixes ? html` (${fixes})` : ''}</a><a href="/herd/submissions">Setlists sent in${lists ? html` (${lists})` : ''}</a><a href="/herd/names">Names and groups</a><a href="/herd/history">Edit history</a><a href="/herd/download">Download spreadsheet</a>${me.archivist ? html`<span class="for">For archivists</span><a href="/herd/clean">Clean up</a><a href="/herd/import">Import from Facebook</a>` : ''}</nav></details>`;
// The strip under the header for anyone signed in. On Home, About and Contact it's where editing starts. The rest of the site looks the same for everyone.
const herderStrip = ({ me, asPublic, path }, editable) => (asPublic
  ? html`<div class="strip" role="region" aria-label="Songherder"><span>You’re seeing what everyone else sees.</span>${postButton('/view', { as: 'herder', back: path }, 'Back to songherder view')}</div>`
  : html`<div class="strip" role="region" aria-label="Songherder"><span>${me.shared ? 'Songherder' : me.name}</span>
${editable ? html`<a class="button primary" href="/herd/pages/${editable}/edit">Edit this page</a><a href="/herd/pages/${editable}">Earlier versions</a>${editable === 'contact' && me.admin ? html`<a href="/herd/messages">Who gets messages</a>` : ''}` : me.admin || me.pages ? html`<a href="/herd/pages">Edit web pages</a>` : ''}${me.admin ? html`<a href="/herd/people">Songherders</a>` : ''}${me.shared ? '' : html`<a href="/herd/account">Your sign-in</a>`}
${postButton('/view', { as: 'public', back: path }, 'View as everyone else')}${postButton('/logout', {}, 'Sign out')}</div>`);

// Setlists, songs, singers and writers live under The Music: a drop-down on the other pages, and a row that's always open in that part of the site.
const OTHER_PART = /^\/(home|about|contact|login|logout|invite|subscribe|confirm|unsubscribe|herd\/(pages|people|account|messages))?(\/|\?|$)/;
const PARTS = [['/setlists', 'Setlists'], ['/songs', 'Songs'], ['/singers', 'Singers'], ['/writers', 'Writers']];
const under = (path, href) => path === href || path.startsWith(`${href}/`) || path.startsWith(`${href}?`);
const menuLink = (path, href, text) => html`<a href="${href}" ${under(path, href) ? raw('aria-current="page"') : ''}>${text}</a>`;
const siteMenu = (seen, editing) => {
  const path = seen?.path ?? '/', here = !OTHER_PART.test(path), tools = seen?.me && !seen.asPublic && !editing ? toolsMenu(seen, here) : '', parts = PARTS.map(([href, text]) => menuLink(path, href, text));
  return html`<nav aria-label="Main">${menuLink(path, '/', 'Home')}${here ? html`<a href="/setlists" class="here">The Music</a>` : html`<details class="menu"><summary>The Music</summary><div>${parts}${tools}</div></details>`}${menuLink(path, '/about', 'About')}${menuLink(path, '/contact', 'Contact')}</nav></div>
${here ? html`<nav class="parts" aria-label="The Music">${parts}${tools}</nav>` : ''}`;
};

export const layout = (title, body, { herder = false, script, hero, wide = false, editing = false, editable = '' } = {}) => { const seen = viewer.getStore(); return html`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Twin Cities Pub Sings</title>
<link rel="stylesheet" href="${asset('/style.css')}">
<link rel="icon" href="${asset('/photos/logo-180.png')}">
<link rel="alternate" type="application/rss+xml" title="Setlists" href="/feed.xml">
</head><body>
<header class="site${hero?.photo ? ` over${hero.height ? ` ${hero.height}` : ''}${hero.place ? ` at-${hero.place}` : ''}` : ''}">${hero?.photo ?? ''}<div class="top"><a class="brand" href="/">Twin Cities Pub Sings</a>
${siteMenu(seen, editing)}
${hero ? html`<div class="hero"><h1>${hero.title}</h1><p>${hero.text}</p></div>` : ''}</header>
${seen?.me && !editing ? herderStrip(seen, editable) : ''}
<main ${wide ? raw('class="wide"') : ''}>${body}</main>
<footer class="site"><div><p class="brand">Twin Cities Pub Sings</p><p>Made possible by the power of song.</p></div><nav aria-label="More"><a href="/#where">When and where we sing</a><a href="/contact">Contact</a><a href="/submit">Send in a setlist</a><a href="/feed.xml">RSS</a>${herder || seen?.me ? '' : html`<a href="/login">Songherders</a>`}</nav></footer>
${script ? html`<script type="module" src="${asset(script)}"></script>` : ''}
</body></html>`; };

export const signupForm = (email = '', error = '') => html`<form method="post" action="/subscribe" class="signup">
<label for="email">Get each setlist by email</label>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<div class="inline"><input id="email" name="email" type="email" autocomplete="email" maxlength="254" required value="${email}"><button class="primary">Sign up</button></div>
<div hidden><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
<p class="help">We’ll send a link to confirm. You can unsubscribe from any email.</p></form>`;
export const subscribePage = (error, email) => layout('Email signup', html`<h1>Setlists by email</h1>${signupForm(email, error)}`);
export const confirmPage = (email) => layout('Confirm signup', html`<h1>Confirm your signup</h1><p>Send Twin Cities Pub Sings setlists to ${email}?</p><form method="post"><button class="primary">Yes, sign me up</button></form>`);
export const unsubscribePage = (email) => layout('Unsubscribe', html`<h1>Unsubscribe</h1><p>Stop sending setlists to ${email}? We’ll delete the address.</p><form method="post"><button class="primary">Unsubscribe</button></form>`);
export const setlistPage = (l, signup) => html`${setlistBody(l)}${html`<p><a href="/suggest?sing=${l.slug}&date=${l.date}">Suggest a fix</a></p>`}${signup ? signupForm() : ''}`;

// Names joined as "A, B and C", each linked to its page where there is one.
const names = (r) => (r.who ?? [{ text: r.singer }]).map((p, i, list) => html`${i ? (i === list.length - 1 ? ' and ' : ', ') : ''}${p.href ? html`<a href="${p.href}">${p.text}</a>` : p.text}`);

// Comments can hold a web address, which becomes a link.
const linked = (text) => text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:)])/).map((part, i) => (i % 2 ? html`<a href="${part}" rel="noopener noreferrer">${part}</a>` : part));

// A credit, with writers who sing here linked to their page.
const credit = (r) => (r.by ? r.by.map((p) => (p.href ? html`<a href="${p.href}">${p.text}</a>` : p.text)) : r.credit);

export const setlistBody = (l) => html`<article>
<p class="when">${longDate(l.date)} ${place(l.venue)}</p>
<h1>${l.title}</h1>
${paragraphs(l.intro).map((p) => html`<p class="intro">${p}</p>`)}
<ol class="setlist">${l.rows.map((r) => html`${r.after_break ? html`<li class="pause">${PAUSE_NAMES[r.after_break]}</li>` : ''}<li>
<span class="song">${r.song_key ? html`<a href="/songs/${encodeURIComponent(r.song_key)}">${r.song}</a>` : r.song || 'Song not filled in'}</span>
<span class="singer">${names(r)}</span>
${r.first ? html`<span class="first">First on record</span>` : ''}
${shownCredit(r) ? html`<span class="credit">${credit(r)}</span>` : ''}
${r.comment ? html`<span class="comment">${linked(r.comment)}</span>` : ''}</li>`)}</ol></article>`;

const yearNav = (years, year, base) => (years.length > 1 ? html`<nav class="filter" aria-label="Year">${years.map((y) => html`<a href="${base}year=${y}" ${y === year ? raw('aria-current="page"') : ''}>${y}</a>`)}</nav>` : '');
// What songherders get above the list: warnings, a way to start tonight's setlist, and every draft.
const herderHome = (h) => html`${h.backupAge > 2 ? html`<div class="bar" role="alert"><p><strong>Backups have stopped.</strong> ${h.backupAge < 9999 ? `The last good one was ${Math.floor(h.backupAge)} days ago.` : 'There isn’t a good one yet.'} You can keep adding setlists, but let whoever runs this site know.</p></div>` : ''}
<section class="desk"><form action="/herd/new"><label for="start">Start a setlist</label><div class="inline"><select id="start" name="sing" autocomplete="off">${h.sings.map((s) => html`<option value="${s.slug}">${s.venue}, ${s.name}</option>`)}</select><button class="primary">Start</button><button formaction="/herd/live">At the sing now</button></div></form>
${h.drafts || h.posts ? html`<p><a href="/herd/drafts">${h.drafts ? `${plural(h.drafts, 'draft')} to finish` : ''}${h.drafts && h.posts ? ', and ' : ''}${h.posts ? `${plural(h.posts, 'old post')} to check` : ''}</a></p>` : ''}</section>`;
export const homePage = (lists, sings, current, signup, years, year, by = 'month', { latest = [] } = {}, herder = null) => layout('The Music', html`${herder ? herderHome(herder) : ''}
${latest.length ? html`<h2>Latest</h2><ul class="cards">${latest.map((l) => html`<li><a href="/setlists/${l.slug}/${l.date}">${longDate(l.date)}</a><span>${l.venue}</span><span>${plural(l.songs, 'song')}</span></li>`)}</ul>` : ''}
<h2>${latest.length ? 'Every setlist' : 'Setlists'}</h2>
<form class="search home-filter" action="/setlists"><div class="choices">${pickList('sing', 'Sing', [['', 'All sings'], ...sings.map((s) => [s.slug, s.label ?? s.venue])], current)}${pickList('by', 'Group by', LIST_GROUPS, by)}<div class="go"><button>Show</button></div></div>${year ? html`<input type="hidden" name="year" value="${year}">` : ''}</form>
${yearNav(years, year, `/setlists?${current ? `sing=${current}&` : ''}${by === 'venue' ? 'by=venue&' : ''}`)}
${lists.length ? grouped(lists, by === 'venue' ? byVenue(lists) : byMonth(lists), LIST_GROUPS, by, 'setlist', (l) => html`<li><a href="/setlists/${l.slug}/${l.date}">${l.title}</a>
<span>${longDate(l.date)} ${place(l.venue)}</span><span>${plural(l.songs, 'song')}${herder ? html`${l.status === 'draft' ? ', draft' : ''}. <a href="/herd/edit/${l.id}" aria-label="Edit ${l.title}, ${longDate(l.date)}">Edit</a>` : ''}</span></li>`, { closed: true, chooser: false })
    : html`<p>No setlists posted here yet.</p>`}
<h2>Look around</h2><ul class="plain">${year ? html`<li><a href="/years/${year}">${year} in review</a></li>` : ''}<li><a href="/on-this-night">On this night in past years</a></li><li><a href="/songs/rested">Songs we haven’t heard in a while</a></li><li><a href="/submit">Send in a setlist we’re missing</a></li></ul>
${signup ? signupForm() : ''}`, { script: '/group.js', hero: { title: 'Who sang what', text: 'Setlists from pub sings in Minneapolis and St. Paul, going back to 2012.' } });

const pickList = (name, label, choices, value) => html`<div><label for="${name}">${label}</label><select id="${name}" name="${name}" autocomplete="off">${choices.map(([key, text]) => html`<option value="${key}" ${String(key) === String(value) ? raw('selected') : ''}>${text}</option>`)}</select></div>`;
const browseForm = (kind, o, label, timesLabel) => html`<form class="search" action="/${kind}"><label for="q">${label}</label><div class="inline"><input id="q" name="q" type="search" value="${o.q}"><button>Search</button></div>
<div class="choices">${pickList('sort', 'Sort by', SORTS[kind], o.sort)}
${pickList('min', timesLabel, TIMES.map((n) => [n, n === 1 ? 'Any number' : `${n}+ times`]), o.min)}
${pickList('years', 'When', YEARS, o.years)}
${kind === 'songs' ? html`<label class="check"><input type="checkbox" name="words" value="1" autocomplete="off" ${o.words ? raw('checked') : ''}> Has words</label><label class="check"><input type="checkbox" name="roud" value="1" autocomplete="off" ${o.roud ? raw('checked') : ''}> Has a Roud number</label>` : ''}</div></form>`;
const inYears = (o) => (o.years ? ` in the ${YEARS.find(([key]) => key === o.years)[1].toLowerCase()}` : '');
const clearLink = (kind, o) => (o.q || !isPlain(kind, o) ? html` <a href="/${kind}">Clear all</a>` : '');
const letterNav = (letters, letter, o) => html`<nav class="filter letters" aria-label="First letter">${letters.map((l) => html`<a href="${browseUrl('songs', o, { letter: l })}" ${l === letter ? raw('aria-current="page"') : ''}>${l}</a>`)}</nav>`;
const pageNav = (o, page, pages) => html`<nav class="filter pages" aria-label="Pages">${page > 1 ? html`<a href="${browseUrl('songs', o, { page: page > 2 && page - 1 })}">Previous</a>` : ''}<span>Page ${page} of ${pages}</span>${page < pages ? html`<a href="${browseUrl('songs', o, { page: page + 1 })}">Next</a>` : ''}</nav>`;
const roudLink = (n) => html`<a href="${roudUrl(n)}" target="_blank" rel="noopener noreferrer">Roud ${n}</a>`;
export const songsPage = (songs, o, { total = songs.length, letters, letter, page = 1, pages = 1 } = {}) => layout('Songs', html`<h1>Songs</h1>
${browseForm('songs', o, 'Find a song or writer', 'Sung')}
<p>Stuck for something to sing? <a href="/songs/rested">Haven’t heard in a while</a></p>
${total ? html`<p class="when">${plural(total, 'song')}${clearLink('songs', o)}</p>` : ''}
${letters ? letterNav(letters, letter, o) : ''}
${songs.length ? html`<ul class="entries">${songs.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.song_key)}">${s.song}</a>${s.also ? html`<span>Also known as “${s.also}”</span>` : ''}
<span>${s.either ? `By ${orList(s.either.map((x) => x.writer))}. These nights don’t say which.` : shownCredit(s) ? credit(s) : ''}</span><span>${s.roud ? html`${roudLink(s.roud)}. ` : ''}${wordsFor(s.song_key) ? 'Has words. ' : ''}Sung ${s.times === 1 ? 'once' : `${s.times} times`}${inYears(o)}, last on ${longDate(s.last)}</span></li>`)}</ul>`
    : html`<p>No songs match those choices.${clearLink('songs', o)}</p>`}
${pages > 1 ? pageNav(o, page, pages) : ''}`, { script: '/group.js' });

// Places to check a title, in a new tab. A number we know or suspect goes straight to it. There's no known link for searching Roud by title, so otherwise its search page opens.
const away = (url, text, label) => html`<a href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${label}">${text}</a>`;
const quickLinks = (e) => html`<p class="look">${lookups(e.text).map(([site, url]) => away(url, site, `${e.text} on ${site}`))}${e.roud.number ? away(roudUrl(e.roud.number), `Roud ${e.roud.number}`, `Roud ${e.roud.number}, ${e.text}`)
  : e.roud.numbers.length ? e.roud.numbers.slice(0, 3).map((x) => away(roudUrl(x.number), `Roud ${x.number}?`, `Roud ${x.number}, possibly ${e.text}`)) : away(ROUD_SEARCH, 'Search Roud', `Roud’s search page, to look for ${e.text}`)}</p>`;
// Two titles or names that may belong together. The card asks one question, and then only what that answer needs.
const pairId = ({ pair: [a, b] }) => [a.key, b.key].sort().join('|');
const matchHidden = ({ pair: [a, b], family = '' }, kind, from) => html`<input type="hidden" name="kind" value="${kind}"><input type="hidden" name="a" value="${a.text}"><input type="hidden" name="b" value="${b.text}"><input type="hidden" name="from" value="${from}">${family ? html`<input type="hidden" name="family" value="${family}">` : ''}`;
const option = (name, value, text, on = false) => html`<label class="option"><input type="radio" name="${name}" value="${value}" ${on ? raw('checked') : ''} autocomplete="off"> <span>${text}</span></label>`;
const tile = (value, title, text) => html`<label class="tile"><input type="radio" name="answer" value="${value}" autocomplete="off"><span><strong>${title}</strong><span>${text}</span></span></label>`;
const apartTile = (title, text) => html`<button class="tile" name="what" value="different"><span><strong>${title}</strong><span>${text}</span></span></button>`;
const otherOne = (label) => html`${option('title', 'other', 'Something else')}<input class="other" name="other" maxlength="200" autocomplete="off" aria-label="${label}">`;
const reasons = (list) => (list.length ? html`<ul class="reasons">${list.map((x) => html`<li>${x}</li>`)}</ul>` : '');
// Numbers a title is listed under, until one is confirmed. When both titles have just the same one, it's asked once.
const roudAsk = ({ pair }) => {
  const ask = pair.map((e, i) => ({ ...e, k: 'ab'[i] })).filter((e) => !e.roud.number && e.roud.numbers.length); if (!ask.length) return '';
  const check = (n) => html`<a href="${roudUrl(n)}" target="_blank" rel="noopener noreferrer" aria-label="Look up Roud ${n}">Look it up</a>`, rows = (name, list, yes) => html`${list.map((x) => html`<div>${option(name, x.number, html`${yes || `Roud ${x.number}`}, listed as ${x.listed}`)} ${check(x.number)}</div>`)}${option(name, '', 'Not sure', true)}`;
  const [x, y] = ask, both = y && x.roud.numbers.length === 1 && y.roud.numbers.length === 1 && x.roud.numbers[0].number === y.roud.numbers[0].number;
  return html`<div class="roud-ask">${both ? html`<fieldset><legend>Are both of these Roud ${x.roud.numbers[0].number}?</legend>${rows('rab', x.roud.numbers, 'Yes')}</fieldset>`
    : ask.map((e) => html`<fieldset><legend>${e.roud.numbers.length === 1 ? `Is “${e.text}” Roud ${e.roud.numbers[0].number}?` : `Which Roud number is “${e.text}”?`}</legend>${rows(`r${e.k}`, e.roud.numbers, e.roud.numbers.length === 1 ? 'Yes' : '')}</fieldset>`)}
<p class="help">Your answer below saves this too. <button name="what" value="writers">Save only the number</button></p></div>`;
};
export const HOW = [['parody', 'One is a parody of the other'], ['tune', 'Same tune, different words'], ['answer', 'One answers the other, or carries on from it'], ['story', 'The same old story, told as different songs'], ['other', 'Some other way']];
// The unseen first button is what Enter presses: it saves whatever has been chosen so far.
const pairForm = (m, kind, from, body) => html`<form method="post" action="/herd/match" class="pairing">${matchHidden(m, kind, from)}<button hidden tabindex="-1">Save</button>${body}${from === 'page' || from === 'link' ? '' : html`<button type="button" class="link skip" hidden>Skip for now</button>`}</form>`;
// Says which song will lead, as the answers are picked. leads.js fills it in.
const LEADS = html`<p class="leads" role="status"></p>`;
const songCard = (m, from) => {
  const [a, b] = m.pair, id = `${a.key}-${b.key}`, listed = [...new Set([...m.spellings, ...m.leads])].filter((t) => t !== a.text && t !== b.text).slice(0, 8);
  const about = (e) => html`<div><h3><a href="/songs/${encodeURIComponent(e.key)}">${e.text}</a></h3><p>${e.count ? `Sung ${times(e.count)}` : ''}${/^trad(itional|\.)?$/i.test(e.by) ? html`<br>Traditional` : e.by ? html`<br>Written by ${e.by}` : ''}</p>${quickLinks(e)}</div>`;
  const wrote = (e, k) => html`<div><label for="w${k}-${id}">Who wrote “${e.text}”?</label><input id="w${k}-${id}" name="w${k}" value="${e.by}" maxlength="300" autocomplete="off"><input type="hidden" name="was${k}" value="${e.by}"></div>`;
  return html`<li id="p-${id}" data-pair="${pairId(m)}"><div class="two about">${about(a)}${about(b)}</div>${reasons([...(m.sure ? ['Probably the same.'] : []), ...(m.why ?? [])])}
${pairForm(m, 'song', from, html`${roudAsk(m)}
<fieldset class="tiles"><legend>Are these the same song?</legend>${tile('same', 'Same song', 'The words are much the same, even if the title isn’t.')}${tile('related', 'Related songs', 'A parody, a shared tune or an answer song. Each keeps its own page.')}${apartTile('Different songs', 'They only look alike. This saves right away.')}</fieldset>
<div class="step one"><fieldset><legend>Which title should lead?</legend>${option('title', 'a', a.text, true)}${option('title', 'b', b.text)}${listed.length ? html`<details><summary>Titles from the Roud index</summary>${listed.map((t) => option('title', `=${t}`, t))}</details>` : ''}${otherOne('The right title')}</fieldset>
<fieldset><legend>What about the other title?</legend>${option('old', 'keep', 'It’s another name for the song. Leave it where it’s used.', !m.slip)}${option('old', 'fix', 'It’s a mistake. Correct it on every setlist, and whenever it’s typed again.', m.slip)}</fieldset>${LEADS}<button class="primary">Save as one song</button></div>
<div class="step related"><fieldset><legend>How are they related?</legend>${HOW.map(([k, text]) => option('how', k, text))}</fieldset>
<fieldset><legend>Which song leads?</legend><p class="help">Usually the original. The others are listed under it.</p>${option('first', 'a', a.text)}${option('first', 'b', b.text)}${option('first', 'none', 'Neither, or not sure', true)}</fieldset>${from === 'link' ? html`<label for="family">Name for the group (optional)</label><input id="family" name="family" list="families" maxlength="100" autocomplete="off" value="${m.group}"><p class="help">For example, Two Sisters ballads. Using a group’s name adds both songs to it.${m.groupLead ? ` “${m.groupLead}” already leads “${m.group}”, and stays its main song.` : ''}</p>` : ''}${LEADS}<button class="primary">Save as related</button></div>
<details class="more"><summary>Add or correct a writer</summary><div class="two">${wrote(a, 'a')}${wrote(b, 'b')}</div><p class="help">If the words and tune differ, write “words: Rudyard Kipling; tune: Peter Bellamy”, or “tune: trad.”</p><button name="what" value="writers">Save writers</button></details>`)}</li>`;
};
const singerCard = (m, from) => { const [a, b] = m.pair, about = (e) => html`<div><h3>${e.text}</h3><p>${plural(e.count, 'line')}</p></div>`; return html`<li data-pair="${pairId(m)}"><div class="two about">${about(a)}${about(b)}</div>${reasons(m.why ?? [])}
${pairForm(m, 'singer', from, html`<fieldset class="tiles"><legend>Are these the same person?</legend>${tile('same', 'Same person', 'One of the names is misspelled or cut short.')}${apartTile('Different people', 'This saves right away.')}</fieldset>
<div class="step one"><fieldset><legend>Which name is right?</legend>${option('title', 'a', a.text, true)}${option('title', 'b', b.text)}${otherOne('The right name')}</fieldset><p class="help">It’s used on every setlist. A full name that’s wrong is also corrected if it’s typed again.</p><button class="primary">Save as one person</button></div>`)}</li>`; };
const matchCard = (m, kind, from) => (kind === 'song' ? songCard(m, from) : singerCard(m, from));
const songMatchList = (matches) => (matches?.length ? html`<details class="group" id="matches"><summary>Possible matches <span>${matches.length}, only archivists see this</span></summary><ul class="entries">${matches.map((m) => matchCard(m, 'song', 'page'))}</ul></details>` : '');
const singerMatchList = (name, m) => {
  if (!m || !(m.names.length || m.nights.length)) return '';
  const by = [...collect(m.nights.filter((n) => n.offers.length).map((n) => (m.short ? [n.offers[0].name, n.offers[0].name, n] : [n.short.toLowerCase(), n.short.replace(/(?<!\p{L})\p{Ll}/gu, (x) => x.toUpperCase()), n])))].sort((a, b) => b.rows.length - a.rows.length);
  const strong = (rows) => rows.filter((n) => n.level === 'very' || n.level === 'likely').length;
  return html`<details class="group" id="matches"><summary>Possible matches <span>Only archivists see this</span></summary>
${by.length ? html`<ul class="entries">${by.slice(0, 8).map((g) => html`<li><strong>${m.short ? `Could be ${g.label}` : `Listed as “${g.label}”`}</strong><span>On ${plural(g.rows.length, 'night')}${strong(g.rows) ? `, ${strong(g.rows) === g.rows.length ? 'all' : strong(g.rows)} likely` : ', none of them sure'}. ${g.rows[0].why[0] ?? ''}</span></li>`)}</ul><p><a class="button" href="/herd/who?${m.short ? 'name' : 'full'}=${encodeURIComponent(m.short ? name.toLowerCase() : name)}">Go through these nights</a></p>` : ''}
${m.names.length ? html`<h3>Names like this one</h3><ul class="entries">${m.names.map((x) => matchCard(x, 'singer', 'page'))}</ul>` : ''}</details>`;
};
// A web address in the note becomes a link.
const sourced = (text) => text.split(/(https:\/\/\S+)/).map((x, i) => (i % 2 ? html`<a href="${x}" rel="noopener noreferrer">See the source</a>` : x));
const wordsSection = (key) => { const w = wordsFor(key); return w ? html`<details class="words"><summary>Show the words</summary><pre>${w.words}</pre><p class="help">${sourced(w.about)}</p></details>` : ''; };
// Long lists are split into groups that open and close, by whichever choice is picked in the dropdown.
const SONG_GROUPS = [['year', 'Year'], ['singer', 'Singer']], SINGER_GROUPS = [['year', 'Year'], ['song', 'Song']];
const collect = (pairs) => {
  const groups = new Map();
  for (const [key, label, row] of pairs) {
    if (!groups.has(key)) groups.set(key, { label, rows: [] });
    const g = groups.get(key);
    if (!g.rows.includes(row)) g.rows.push(row);
  }
  return [...groups.values()];
};
const mostFirst = (groups, compare = byTitle) => groups.sort((a, b) => b.rows.length - a.rows.length || compare(a.label, b.label));
export const byYear = (rows) => collect(rows.map((r) => [r.date.slice(0, 4), r.date.slice(0, 4), r]));
// People who share a short name stay apart, because their pages differ.
export const bySinger = (rows) => mostFirst(collect(rows.flatMap((r) => (r.who ?? [{ text: r.singer }]).map((p) => [p.href || p.text, p.text || 'No singer listed', r]))), (a, b) => a.localeCompare(b));
export const bySong = (rows) => mostFirst(collect(rows.map((r) => [r.song_key || r.song, r.song, r])));
const LIST_GROUPS = [['month', 'Month'], ['venue', 'Venue']];
const monthName = dateFormat({ month: 'long' });
export const byMonth = (rows) => collect(rows.map((r) => [r.date.slice(0, 7), monthName(r.date), r]));
export const byVenue = (rows) => mostFirst(collect(rows.map((r) => [r.venue, r.venue, r])));
// `keep` holds other choices in the address, such as the year.
const grouped = (rows, groups, choices, by, unit, item, { keep = {}, closed = false, chooser = true } = {}) => (rows.length < 4 ? html`<ul class="entries">${rows.map(item)}</ul>` : html`${chooser ? html`<form class="group-by">${Object.entries(keep).filter(([, value]) => value).map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}">`)}<label for="by">Group by</label>
<select id="by" name="by" autocomplete="off">${choices.map(([value, text]) => html`<option value="${value}" ${value === by ? raw('selected') : ''}>${text}</option>`)}</select><button>Show</button></form>` : ''}
${groups.map((g, i) => html`<details class="group" ${groups.length === 1 || (!closed && (rows.length <= 10 || i === 0)) ? raw('open') : ''}><summary>${g.label} <span>${plural(g.rows.length, unit)}</span></summary><ul class="entries">${g.rows.map(item)}</ul></details>`)}`);
const listed = (items) => items.map((x, i) => html`${i ? (i === items.length - 1 ? ' and ' : ', ') : ''}${x}`);
// Names a tie of up to three, and counts a bigger one.
const winner = (t, unit, show = (x) => x) => html`${t.items.length > 3 ? `${t.items.length} ${unit}` : listed(t.items.map(show))}, ${t.times} times${t.items.length > 1 ? ' each' : ''}`;
const statsList = (s) => { if (!s) return ''; const night = (r) => html`<a href="/setlists/${r.slug}/${r.date}">${longDate(r.date)}</a>`;
  return html`<dl class="stats"><div><dt>Times sung</dt><dd>${s.times}</dd></div>
${s.singers ? html`<div><dt>Different singers</dt><dd>${s.singers}</dd></div>` : ''}
${s.by ? html`<div><dt>Sung most by</dt><dd>${winner(s.by, 'singers', (p) => html`<a href="${p.href}">${p.text}</a>`)}</dd></div>` : ''}
${s.year ? html`<div><dt>Busiest year</dt><dd>${winner(s.year, 'years')}</dd></div>` : ''}
${s.venue ? html`<div><dt>Sung most at</dt><dd>${winner(s.venue, 'places')}</dd></div>` : ''}
<div><dt>First on record</dt><dd>${night(s.first)}</dd></div><div><dt>Last sung</dt><dd>${night(s.last)}</dd></div></dl>`; };
const singerStatsList = (s) => { if (!s) return ''; const night = (r) => html`<a href="/setlists/${r.slug}/${r.date}">${longDate(r.date)}</a>`;
  return html`<dl class="stats">
${s.song ? html`<div><dt>Sings most</dt><dd>${winner(s.song, 'songs', (x) => html`<a href="/songs/${encodeURIComponent(x.key)}">${x.text}</a>`)}</dd></div>` : ''}
${s.partner ? html`<div><dt>Most often with</dt><dd>${winner(s.partner, 'singers', (p) => html`<a href="${p.href}">${p.text}</a>`)}</dd></div>` : ''}
${s.year ? html`<div><dt>Busiest year</dt><dd>${winner(s.year, 'years')}</dd></div>` : ''}
${s.venue ? html`<div><dt>Sings most at</dt><dd>${winner(s.venue, 'places')}</dd></div>` : ''}
<div><dt>First on record</dt><dd>${night(s.first)}</dd></div><div><dt>Last heard</dt><dd>${night(s.last)}</dd></div></dl>`; };
// Other names in this song's history, by how often each was used.
const otherNames = (rows, title) => { const seen = new Map(); for (const r of rows) if (songKey(r.song) !== songKey(title)) { const k = songKey(r.song), e = seen.get(k) ?? { spelled: new Map(), times: 0 }, t = r.song.replace(/^[“"](.*)[”"]$/, '$1'); e.times++; e.spelled.set(t, (e.spelled.get(t) ?? 0) + 1); seen.set(k, e); } return [...seen.values()].map((e) => ({ times: e.times, text: [...e.spelled].sort((a, b) => b[1] - a[1])[0][0] })).sort((a, b) => b.times - a.times); };
const KIN = { parody: { this: 'A parody of this song', that: 'This song is a parody of it', '': 'One is a parody of the other' }, tune: { '': 'Same tune, different words' }, answer: { this: 'Follows on from this song', that: 'This song follows on from it', '': 'One follows on from the other' }, story: { '': 'The same old story, told as a different song' } };
const kinHow = (s) => { const said = KIN[s.how]; return said ? `${said[s.came_first] ?? said['']}, ` : ''; };
const kinSection = (families) => families.map((f) => html`<h2>Related songs</h2><p>${f.leads ? 'This is the main song in a family' : 'Different songs from one family'}: ${f.name}.</p><ul class="people">${f.songs.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.song_key)}">${s.title}</a> <span>${kinHow(s) || (s.leads ? 'main song, ' : '')}${kinHow(s) ? 'sung ' : ''}${plural(s.times, 'time')}</span></li>`)}</ul>`);
// "Written by A and B", or "Words: A. Tune: trad."
const writtenBy = (parts) => {
  const list = (people) => people.map((p, i) => html`${i ? (i === people.length - 1 ? ' and ' : ', ') : ''}${p.href ? html`<a href="${p.href}">${p.text}</a>` : p.text}`);
  return parts.map((p, i) => html`${i ? ' ' : ''}${p.label ? `${p.label}: ` : p.people.every((x) => !x.href) ? 'Written by: ' : 'Written by '}${list(p.people)}${parts.length > 1 && p.people.at(-1).href ? '.' : ''}`);
};
// Everything a songherder can change about one song: pick what, and only that part opens.
const SONG_SAID = { linked: html`Linked. You can unlink them under <a href="/herd/tidy#linked">Already linked</a>.`, apart: 'Marked as different songs.', writer: 'Writer saved.', details: 'Saved.', 'ren-0': 'Nothing needed changing.' };
const songSaid = (done = '') => { const [, n] = String(done).match(/^ren-(\d+)$/) ?? []; return SONG_SAID[done] ?? (n ? html`Changed ${plural(Number(n), 'line')}. You can undo it under <a href="/herd/tidy#recent">Recent changes</a>.` : ''); };
const editSong = (s) => {
  const start = s.done === 'notlead' ? 'title' : s.done.startsWith('name-') ? 'names' : s.done === 'notroud' ? 'roud' : s.done === 'unknown' || !s.by ? 'writer' : '';
  const what = (value, title, text) => html`<label class="tile"><input type="radio" name="edit" value="${value}" ${value === start ? raw('checked') : ''} autocomplete="off"><span><strong>${title}</strong><span>${text}</span></span></label>`;
  const go = (href, title, text) => html`<a class="tile" href="${href}"><span><strong>${title}</strong><span>${text}</span></span></a>`, panel = (value, body) => html`<div class="step" data-for="${value}">${body}</div>`, wrong = (text) => html`<p class="error" role="alert">${text}</p>`;
  const page = html`<input type="hidden" name="from" value="page"><input type="hidden" name="song" value="${s.title}">`, said = s.done.startsWith('name-') ? akaSaid(s.done.slice(5)) : '';
  return html`<details class="edit" id="edit" ${start ? raw('open') : ''}><summary>Edit this song</summary><div class="tiles" role="group" aria-label="What do you want to change?">
${s.archivist ? what('title', 'The title', 'Fix it, or let another one lead.') : ''}${what('writer', 'Who wrote it', s.by || 'Nobody listed yet.')}${what('roud', 'Roud number', s.roud.number ? `Roud ${s.roud.number}` : s.roud.ideas.length ? 'There’s a suggestion.' : 'None yet.')}
${s.archivist ? html`${what('names', 'Other names', 'First lines and titles people search for.')}${what('link', 'Link to another song', 'The same song, a parody or a shared tune.')}` : ''}${s.words || s.canWrite ? what('words', 'The words', s.words ? 'Edit them or take them down.' : 'None yet.') : ''}
${s.archivist ? go(`/herd/twins?song=${encodeURIComponent(s.title)}`, s.split ? 'Sort the nights' : 'It’s really two songs', s.split ? 'Say which song each night was.' : 'Different songs share this title.') : ''}</div>
${s.archivist ? html`${panel('title', html`${s.done === 'notlead' ? wrong('That title can’t lead here. It’s either the lead already, or a title that another song has.') : ''}<form method="post" action="/herd/links/lead"><input type="hidden" name="key" value="${s.key}"><input type="hidden" name="title" value="${s.title}"><label for="lead">What should the title be?</label><input id="lead" name="to" required maxlength="200" autocomplete="off" value="${s.title}"><fieldset><legend>What about “${s.title}”?</legend>${option('old', 'fix', 'It’s a mistake. Correct it on every setlist, and whenever it’s typed again.', true)}${option('old', 'keep', 'It’s another name for the song. Leave it where it’s used.')}</fieldset><p class="help">If you correct it to a title another song already has, the two become one.</p><button class="primary">Save the title</button></form>`)}
${panel('names', html`${said ? html`<p role="status">${said}</p>` : ''}${s.names.length ? html`<ul class="entries">${s.names.map((n) => html`<li>${n.title}<form method="post" action="/herd/aka">${page}<button class="link" name="remove" value="${n.song_key}" aria-label="Remove ${n.title}">Remove</button></form></li>`)}</ul>` : ''}${s.roud.listed?.length ? html`<p>Roud ${s.roud.number} is also listed under these names. Press any that belong here.</p><form method="post" action="/herd/aka" class="offers">${page}${s.roud.listed.map((x) => html`<button name="name" value="${x.name}">Add “${x.name}”</button>`)}</form>` : ''}<form method="post" action="/herd/aka">${page}<label for="aka">Another name people might look for</label><div class="inline"><input id="aka" name="name" required maxlength="200" autocomplete="off"><button class="primary">Add</button></div><p class="help">Searching for it leads here, and so does picking it in a setlist.</p></form>`)}
${panel('link', html`<form method="get" action="/herd/link"><input type="hidden" name="a" value="${s.title}"><label for="other-song">Which song?</label><div class="inline"><input id="other-song" name="b" required maxlength="200" autocomplete="off"><button class="primary">Next</button></div><p class="help">Type its title. Next, you’ll say how they go together.</p></form>`)}` : ''}
${panel('writer', html`${s.done === 'unknown' ? wrong('We couldn’t read that writer. Try a name, or “trad.”') : ''}<form method="post" action="/herd/writers/song"><input type="hidden" name="song" value="${s.title}"><label for="writers">Who wrote it?</label><div class="inline"><input id="writers" name="writers" maxlength="300" autocomplete="off" value="${s.by}"><button class="primary">Save</button></div><p class="help">This covers every night it was sung. Put commas between names. If the words and tune differ, write it like “words: Rudyard Kipling; tune: Peter Bellamy”, or “tune: trad.” Leave it empty to use each night’s credit.</p></form>`)}
${panel('roud', html`${s.done === 'notroud' ? wrong('A Roud number is just digits, like 490.') : ''}<form method="post" action="/herd/roud"><input type="hidden" name="song" value="${s.key}"><label for="roud">Roud number</label><div class="inline"><input id="roud" name="number" inputmode="numeric" maxlength="12" autocomplete="off" value="${s.roud.number ?? ''}"><button class="primary">Save</button></div>${s.roud.ideas.length ? html`<p class="help">Might be ${s.roud.ideas.map((x, i) => html`${i ? ' or ' : ''}${roudLink(x.number)}, listed as ${x.listed}`)}.</p>` : s.roud.number ? html`<p class="help">Leave it empty to take the number off.</p>` : html`<p class="help">${away(ROUD_SEARCH, 'Search Roud', 'Roud’s search page')} for it.</p>`}</form>`)}
${s.words || s.canWrite ? panel('words', html`<form method="post" action="/herd/words/${encodeURIComponent(s.key)}" class="actions" onsubmit="return confirm('Take these words down?')"><a class="button" href="/herd/words/${encodeURIComponent(s.key)}">${s.words ? 'Edit the words' : 'Add the words'}</a>${s.words ? html`<button name="what" value="remove">Remove the words</button>` : ''}</form>`) : ''}</details>`;
};
export const songPage = (rows, herder, by = 'year', title = rows[0].song, families = [], wrote = null, roud = { same: [], ideas: [] }, twin = { others: [] }) => { const aka = otherNames(rows, title), shown = rows[0].credit ? rows[0] : rows.find((r) => r.by); return layout(title, html`<h1>${title}</h1>
${aka.length ? html`<p>Also sung as ${aka.map((x, i) => html`${i ? (i === aka.length - 1 ? ' and ' : ', ') : ''}“${x.text}”`)}.</p>` : ''}
${twin.names?.length > 6 ? html`<details><summary>Also known by ${twin.names.length} other names</summary><p>${twin.names.map((x) => `“${x.title}”`).join(', ')}.</p></details>` : twin.names?.length ? html`<p>Also known as ${twin.names.map((x, i) => html`${i ? (i === twin.names.length - 1 ? ' and ' : ', ') : ''}“${x.title}”`)}.</p>` : ''}
${twin.others.length ? html`<p>Not to be confused with ${twin.others.map((s, i) => html`${i ? (i === twin.others.length - 1 ? ' or ' : ', ') : ''}<a href="/songs/${encodeURIComponent(s.song_key)}">${s.title}</a>`)}. Some nights <a href="/songs/${encodeURIComponent(twin.mine.base_key)}">don’t say which</a>.</p>` : ''}
${herder ? fixesHere(herder) : ''}${wrote?.parts.length ? html`<p class="when">${writtenBy(wrote.parts)}</p>` : shown ? html`<p class="when">${credit(shown)}</p>` : ''}
<p>Look for this song on ${lookups(title).map(([site, url], i) => html`${i ? ' or ' : ''}<a href="${url}" target="_blank" rel="noopener noreferrer">${site}</a>`)} (opens a new tab).</p>
${wordsFor(rows[0].song_key) ? '' : html`<p>We don’t have the words here. Look for them on ${findWords(title, wrote?.text ?? shown?.credit).map(([site, url], i) => html`${i ? ' or ' : ''}<a href="${url}" target="_blank" rel="noopener noreferrer">${site}</a>`)}.</p>`}
${roud.number ? html`<p>${roudLink(roud.number)} in the Roud Folk Song Index (opens a new tab).${roud.same.length ? html` We’ve also sung ${roud.same.map((s, i) => html`${i ? (i === roud.same.length - 1 ? ' and ' : ', ') : ''}<a href="/songs/${encodeURIComponent(s.key)}">${s.text}</a>`)} under this number.` : ''}</p>` : ''}
${herder ? editSong({ key: rows[0].song_key, title, by: wrote?.text ?? shown?.credit ?? '', done: String(herder.done ?? ''), archivist: herder.archivist, names: twin.names ?? [], roud, split: Boolean(twin.mine), words: Boolean(wordsFor(rows[0].song_key)), canWrite: herder.writers.length > 0 }) : ''}
${statsList(songStats(rows))}
<div id="words">${wordsSection(rows[0].song_key)}</div>
${herder ? songMatchList(herder.matches) : ''}
${herder?.archivist ? '' : html`<p><a href="/suggest?song=${encodeURIComponent(rows[0].song_key)}">Suggest a fix</a></p>`}
${kinSection(families)}
${twin.videos?.length ? html`<h2>Recordings</h2>${twin.hidden ? html`<p class="help">Only archivists see these for now. <a href="/herd/videos">Which song is this video?</a></p>` : ''}<ul class="entries">${twin.videos.map((x) => html`<li><a href="${videoUrl(x.id)}" target="_blank" rel="noopener noreferrer">${tidyTitle(x.title)}</a><span>${x.posted ? `Posted ${longDate(x.posted)}, o` : 'O'}n YouTube, from Saltydogshanty (opens a new tab)</span></li>`)}</ul>` : ''}
<h2>When it was sung</h2>
${grouped(rows, by === 'singer' ? bySinger(rows) : byYear(rows), SONG_GROUPS, by, 'time', (r) => html`<li><a href="/setlists/${r.slug}/${r.date}">${longDate(r.date)}</a>
<span>${r.singer ? html`${names(r)} ${place(r.venue)}` : r.venue}${songKey(r.song) !== songKey(title) ? html`, as “${r.song}”` : ''}</span>${r.comment ? html`<span class="comment">${linked(r.comment)}</span>` : ''}</li>`)}`, { script: herder?.archivist ? '/leads.js' : '/group.js' }); };

const orList = (list) => (list.length < 3 ? list.join(' or ') : `${list.slice(0, -1).join(', ')} or ${list.at(-1)}`);
const COUNTS = ['', '', 'Two', 'Three', 'Four'];
// The page for a title that more than one song has.
export const sharedTitlePage = (base, songs, rows, sorter) => layout(base.title, html`<h1>${base.title}</h1>
<p>${COUNTS[songs.length] ?? songs.length} different songs have this title.</p>
${sorter ? html`<p><a class="button" href="/herd/twins?song=${encodeURIComponent(base.title)}">Sort the nights</a></p>` : ''}
<ul class="entries">${songs.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.song_key)}">${s.title}</a><span>${s.times ? `Sung ${s.times === 1 ? 'once' : `${s.times} times`}, last on ${longDate(s.last)}` : 'Not sung yet'}</span></li>`)}</ul>
${wordsSection(base.key)}
${rows.length ? html`<h2>Nights that don’t say which</h2><ul class="entries">${rows.map((r) => html`<li><a href="/setlists/${r.slug}/${r.date}">${longDate(r.date)}</a><span>${r.singer ? html`${names(r)} ` : ''}${place(r.venue)}</span>${r.comment ? html`<span class="comment">${linked(r.comment)}</span>` : ''}</li>`)}</ul>` : ''}`);
export const twinsIndexPage = (bases) => layout('Which song was it?', html`${toClean}<h1>Which song was it?</h1><p>Different songs share these titles, and some nights don’t say which one was sung.</p>
${bases.length ? html`<ul class="entries">${bases.map((b) => html`<li><a href="/herd/twins?song=${encodeURIComponent(b.title)}">${b.title}</a><span>${b.songs.map((s) => s.writer).join(', ')}</span><span>${b.nights ? `${plural(b.nights, 'night')} to sort` : 'All sorted'}</span></li>`)}</ul>` : ''}
<h2>Split another title</h2><form class="search" action="/herd/twins"><label for="song">Title that’s really two songs</label><div class="inline"><input id="song" name="song" required maxlength="150" autocomplete="off"><button>Next</button></div></form>`, { herder: true });
const TWINS_DONE = (d = '') => (d === 'writers' ? 'Name at least two different writers.' : d.startsWith('moved') ? (Number(d.slice(5)) ? `Sorted ${plural(Number(d.slice(5)), 'night')}.` : 'Nothing needed changing.') : '');
export const twinsPage = ({ title, base, rows, credits, done }) => {
  const said = TWINS_DONE(done), open = base ? rows.filter((r) => r.song_key === base.key) : rows, sorted = base ? rows.filter((r) => r.song_key !== base.key) : [], guessed = open.filter((r) => r.guess).length;
  const line = (r) => html`<li><label for="n${r.id}">${longDate(r.date)}<span>${r.singer || 'No singer'}, ${r.venue}${r.status === 'draft' ? ' (draft)' : ''}${shownCredit(r) ? `. Credit: ${r.credit}` : ''}${r.comment ? `. ${r.comment}` : ''}</span>${r.why ? html`<span>${r.why}</span>` : ''}</label>
<select id="n${r.id}" name="n-${r.id}" autocomplete="off"><option value="">Not sure</option>${base.songs.map((s) => html`<option value="${s.song_key}" ${(r.song_key === base.key ? r.guess : r.song_key) === s.song_key ? raw('selected') : ''}>${s.writer}</option>`)}</select> <a href="/setlists/${r.slug}/${r.date}">Open</a></li>`;
  const writers = (n, first) => Array.from({ length: n }, (_, i) => html`<label for="writer${i}">${first ? `Song ${i + 1} is by${i > 1 ? ' (if there’s a third)' : ''}` : 'It’s by'}</label><input id="writer${i}" name="writer" maxlength="40" autocomplete="off" list="credits" ${i < 2 ? raw('required') : ''}>`);
  return layout(`Songs called ${title}`, html`<h1>Songs called “${title}”</h1>
${said ? html`<div class="bar" role="status"><p>${said}</p></div>` : ''}<datalist id="credits">${credits.map(([w]) => html`<option value="${w}"></option>`)}</datalist>
${base ? html`<ul class="entries">${base.songs.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.song_key)}">${s.title}</a><span>${plural(sorted.filter((r) => r.song_key === s.song_key).length, 'night')}</span></li>`)}</ul>
<h2>Nights that don’t say which (${open.length})</h2>
${open.length ? html`<p>${guessed ? `We’ve filled in a guess for ${guessed === open.length ? 'each one' : guessed}, from what those singers sang on other nights. ` : ''}Nothing changes until you save.</p>
<form method="post" action="/herd/twins"><input type="hidden" name="song" value="${base.title}"><ul class="entries sorting">${open.map(line)}</ul><button class="primary" name="what" value="sort">Save these</button></form>` : html`<p>Every night is sorted.</p>`}
${sorted.length ? html`<details><summary>Change a sorted night (${sorted.length})</summary><form method="post" action="/herd/twins"><input type="hidden" name="song" value="${base.title}"><ul class="entries sorting">${sorted.map(line)}</ul><button name="what" value="sort">Save changes</button></form></details>` : ''}
<details><summary>Add another song with this title</summary><form method="post" action="/herd/twins" class="narrow"><input type="hidden" name="song" value="${base.title}">${writers(1)}<button name="what" value="split">Add</button></form></details>`
    : html`<p>Say who wrote each one. They’ll go by “${title} (writer’s name)”, and nights credited to one of them are sorted right away.</p>
${credits.length ? html`<p>Credited so far to ${credits.map(([w, n]) => `${w} (${n})`).join('; ')}.</p>` : ''}
<form method="post" action="/herd/twins" class="narrow"><input type="hidden" name="song" value="${title}">${writers(3, true)}<button class="primary" name="what" value="split">Split this title</button></form>`}
<p><a href="/herd/twins">All titles shared by more than one song</a></p>`, { herder: true });
};

const NAMESAKES_DONE = (d = '', base) => (d === 'none' ? 'Check at least one night first.' : d === 'name' ? `Give the other person a different name, like “${base} (Duluth)”.` : d.startsWith('moved') ? (Number(d.slice(5)) ? `Moved ${plural(Number(d.slice(5)), 'night')}.` : 'Nothing needed changing.') : '');
export const namesakesPage = ({ base, people, nights, done }) => {
  const said = NAMESAKES_DONE(done, base), one = people.length === 1;
  return layout(`People called ${base}`, html`<h1>${one ? `Is ${base} two people?` : `People called ${base}`}</h1>
${said ? html`<div class="bar" role="status"><p>${said}</p></div>` : ''}
<p>${one ? html`Check the nights that were the other person, then give them a name that tells them apart, like “${base} (Duluth)”. They’ll get their own page.` : 'To move a night, check it, then say who it was.'} What’s in the brackets shows publicly, so keep it to something they’d be happy with.</p>
${people.map((p, i) => { const mine = nights.filter((n) => n.person === p.id), others = people.filter((x) => x !== p);
    return mine.length ? html`<section><h2>${p.name} (${plural(mine.length, 'night')})</h2><form method="post" action="/herd/namesakes"><input type="hidden" name="from" value="${p.name}">
<ul class="entries checks">${mine.map((n) => html`<li><label class="check"><input type="checkbox" name="night" value="${n.id}" autocomplete="off"> <span>${longDate(n.date)}<span class="help">${n.venue}${n.status === 'draft' ? ' (draft)' : ''}. ${n.songs.join('; ')}${n.others.length ? `. With ${n.others.join(', ')}` : ''}</span></span></label> <a href="/setlists/${n.slug}/${n.date}">Open</a></li>`)}</ul>
<div class="narrow"><label for="to${i}">The checked nights were</label><input id="to${i}" name="to" required maxlength="100" autocomplete="off" ${others.length ? html`list="same${i}"` : ''} value="${others.length === 1 ? others[0].name : ''}">${others.length ? html`<datalist id="same${i}">${others.map((x) => html`<option value="${x.name}"></option>`)}</datalist>` : ''}<button class="primary">Move them</button></div></form></section>` : ''; })}`, { herder: true });
};

export const writersPage = (people, o) => layout('Writers', html`<h1>Writers</h1>
<p>Who wrote the songs we sing. Many songs have no writer listed yet, so these counts are low.</p>
<form class="search" action="/writers"><label for="q">Find a writer</label><div class="inline"><input id="q" name="q" type="search" value="${o.q}"><button>Search</button></div>
<div class="choices">${pickList('sort', 'Sort by', [['songs', 'Most songs'], ['name', 'Last name']], o.sort)}</div>${o.every ? html`<input type="hidden" name="all" value="1">` : ''}</form>
<p class="when">${plural(people.length, 'writer')}${o.q ? html` <a href="/writers">Clear</a>` : o.every ? html`. <a href="/writers?sort=${o.sort}">Only those with two or more songs</a>` : html` with two or more songs. <a href="/writers?sort=${o.sort}&all=1">See all ${o.total}</a>`}</p>
${people.length ? html`<ul class="people">${people.map((p) => html`<li><a href="${p.href}">${p.name}</a> <span>${plural(p.songs.length, 'song')}</span></li>`)}</ul>` : html`<p>No writers match that.</p>`}`, { script: '/group.js' });
const WRITER_DONE = { name: 'Name changed.', writer: 'Song added.', unknown: 'We don’t have that song. Pick a title from the list.' };
export const writerPage = (w, songs, herder) => layout(w.name, html`<h1>${w.name}</h1>
${herder && WRITER_DONE[herder.done] ? html`<div class="bar" role="status"><p>${WRITER_DONE[herder.done]}</p></div>` : ''}
<p class="when">${plural(songs.length, 'song')} sung here, ${plural(songs.reduce((n, s) => n + s.times, 0), 'time')} in all</p>
<ul class="entries">${songs.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.key)}">${s.title}</a><span>Sung ${s.times === 1 ? 'once, on' : `${s.times} times, last on`} <a href="${s.href}">${longDate(s.last)}</a></span></li>`)}</ul>
<p><a href="/writers">See all writers</a></p>
${herder ? html`<section class="bar"><h2>Songherder tools</h2>
<form method="post" action="/herd/writers/song"><input type="hidden" name="from" value="writer"><input type="hidden" name="writers" value="${w.name}"><label for="song">Add a song by ${w.name}</label><div class="inline"><input id="song" name="song" list="titles" required maxlength="200" autocomplete="off"><button>Add</button></div><p class="help">This replaces any other writer listed for that song.</p></form><datalist id="titles">${herder.titles.map((t) => html`<option value="${t}"></option>`)}</datalist>
${herder.archivist ? html`<form method="post" action="/herd/writers/name"><input type="hidden" name="name" value="${w.name}"><label for="to">Correct this name, or join it to another writer</label><div class="inline"><input id="to" name="to" list="writers" required maxlength="100" autocomplete="off" value="${w.name}"><button>Save</button></div></form><datalist id="writers">${herder.others.map((t) => html`<option value="${t}"></option>`)}</datalist>
${postButton('/herd/writers/name', { name: w.name, what: 'not' }, 'This isn’t a writer')}` : ''}</section>` : ''}`);

const FULL_NAMES = 'You’re seeing full names. Everyone else sees the same, except for singers who chose a shorter one.';
export const singersPage = (people, groups, o, herder = false) => layout('Singers', html`<h1>Singers</h1>
${herder ? html`<p class="help">${FULL_NAMES}</p>` : ''}
${browseForm('singers', o, 'Find a singer or group', 'Has sung')}
${people.length ? html`<p class="when">${plural(people.length, 'singer')}${clearLink('singers', o)}</p>` : ''}
${groups.length ? html`<h2>Groups</h2><ul class="people">${groups.map((g) => html`<li><a href="${g.href}">${g.text}</a></li>`)}</ul>${people.length ? html`<h2>People</h2>` : ''}` : ''}
${people.length ? html`<ul class="people">${people.map((p) => html`<li><a href="${p.href}">${p.text}</a> <span>${plural(p.times, 'song')}${o.sort === 'recent' ? `, last on ${longDate(p.last)}` : ''}</span></li>`)}</ul>` : groups.length ? '' : html`<p>No singers match those choices.${clearLink('singers', o)}</p>`}`, { script: '/group.js' });
// Only songherders see this, because it has the singer's full name.
const singerTools = (h) => html`<section class="bar"><p>${h.group ? 'This is a group.' : html`Everyone else sees this singer as <strong>${h.short}</strong>.`}</p>
${h.group ? html`<a class="button" href="/herd/names#groups">Change this group</a>` : html`<form method="post" action="/herd/names" class="inline"><input type="hidden" name="from" value="singer"><input type="hidden" name="name" value="${h.name}">
<select name="choice" aria-label="How ${h.name} is named" autocomplete="off">${choiceOptions(h.choice)}</select><button>Save</button></form>${h.archivist ? html`<a class="button" href="/herd/tidy?kind=singer&from=${encodeURIComponent(h.name)}#rename">Rename or merge</a>` : ''}`}
<a href="/herd/singers/${encodeURIComponent(h.name)}">Include drafts</a>${!h.group && h.archivist ? html` <a href="/herd/namesakes?name=${encodeURIComponent(h.name)}">Two people with this name?</a>` : ''}
${!h.group && (h.stranger || h.wrote) ? postButton('/herd/credits', { name: h.name, other: h.stranger ? '' : '1' }, h.stranger ? 'Song credits with this name are this singer' : 'Song credits with this name are someone else') : ''}</section>`;
const choiceOptions = (now) => html`<option value="">Hasn’t chosen (full name)</option>${Object.entries(CHOICES).map(([k, text]) => html`<option value="${k}" ${now === k ? raw('selected') : ''}>${text}</option>`)}`;
// Who else joined a group's songs, most often first. Someone who isn't named publicly is left out.
const oftenWith = (rows) => {
  const seen = new Map();
  for (const p of rows.flatMap((r) => r.who ?? [])) if (p.href) seen.set(p.href, { ...p, times: (seen.get(p.href)?.times ?? 0) + 1 });
  const often = [...seen.values()].filter((p) => p.times > 1).sort((a, b) => b.times - a.times).slice(0, 8);
  return often.length ? html`<p>Often joined by ${often.map((p, i) => html`${i ? (i === often.length - 1 ? ' and ' : ', ') : ''}<a href="${p.href}">${p.text}</a> (${plural(p.times, 'song')})`)}.</p>` : '';
};
export const publicSingerPage = (name, members, rows, by = 'year', herder = null, wrote = [], groups = []) => layout(name, html`<h1>${name}</h1>
${herder ? html`${singerTools({ ...herder, wrote: wrote.length })}${singerMatchList(herder.name, herder.maybe)}` : ''}
${members ? html`<p>${names(members)}. These are the songs they sang together, including with others.</p>${oftenWith(rows)}` : groups.length ? html`<p>Sings with ${groups.map((g, i) => html`${i ? ', ' : ''}<a href="${g.href}">${g.text}</a>`)}.</p>` : ''}
<p class="when">${plural(rows.length, 'song')}, ${plural(new Set(rows.map((r) => r.song_key).filter(Boolean)).size, 'different title')}</p>
${singerStatsList(singerStats(rows))}
${wrote.length ? html`<h2>Writing credits</h2><ul class="people">${wrote.map((w) => html`<li><a href="/songs/${encodeURIComponent(w.key)}">${w.title}</a> <span>sung ${w.times === 1 ? 'once' : plural(w.times, 'time')}</span></li>`)}</ul><h2>Songs sung</h2>` : ''}
${grouped(rows, by === 'song' ? bySong(rows) : byYear(rows), SINGER_GROUPS, by, by === 'song' ? 'time' : 'song', (r) => html`<li>${r.song_key ? html`<a href="/songs/${encodeURIComponent(r.song_key)}">${r.song}</a>` : html`<strong>${r.song}</strong>`}
<span><a href="/setlists/${r.slug}/${r.date}">${longDate(r.date)}</a> ${place(r.venue)}${r.singer ? html`, with ${names(r)}` : ''}</span>${r.comment ? html`<span class="comment">${linked(r.comment)}</span>` : ''}</li>`)}`, { script: '/group.js' });

export const loginPage = (shared, error, login = '', recover = false) => layout('Songherder sign in', html`<h1>Songherder sign in</h1>
<form method="post" action="/login" class="narrow">${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<label for="login">Sign-in name</label><input id="login" name="login" autocomplete="username" autocapitalize="none" maxlength="100" value="${login}" ${shared ? html`aria-describedby="shared"` : raw('required')}>
${shared ? html`<p id="shared" class="help">Using the shared passcode? Leave this empty.</p>` : ''}
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="200">
<button class="primary">Sign in</button></form>
<p class="help">${recover ? html`<a href="/forgot">Forgot your password?</a>` : 'Forgot your password? Ask an admin for a new sign-in link.'}</p>`);
export const forgotPage = (error, who = '') => layout('Forgot your password?', html`<h1>Forgot your password?</h1>
<p>We’ll email you a link to choose a new one. This works if you’ve added a recovery email to your sign-in.</p>
<form method="post" class="narrow">${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<label for="who">Sign-in name or email</label><input id="who" name="who" required autocomplete="username" autocapitalize="none" maxlength="254" value="${who}"><button class="primary">Email me a link</button></form>`);
export const forgotSentPage = () => layout('Check your email', html`<h1>Check your email</h1>
<p>If that matches a songherder with a recovery email, a link is on its way. It works once, for an hour.</p>
<p>Nothing after a few minutes? Look in your spam folder, or ask an admin for a new sign-in link.</p>`);
export const resetPage = (h, error) => layout('Choose a new password', html`<h1>Choose a new password</h1>
<p>You’ll be signed out everywhere else.</p>
<form method="post" class="narrow">${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<label for="login">Sign-in name</label><input id="login" value="${h.login}" autocomplete="username" readonly>${newPassword}<button class="primary">Save and sign in</button></form>`);
export const recoveryPage = (h) => layout('Confirm your address', html`<h1>Confirm your address</h1>
<p>Use ${h.email_new} to recover the sign-in for ${h.name}?</p><form method="post"><button class="primary">Yes, use this address</button></form>`);
const recoveryEmail = (me, { error, sent }) => html`<h2 id="recovery">Recovery email</h2>
${sent ? html`<div class="bar" role="status"><p>${sent === 'off' ? 'Your recovery email has been taken off.' : sent === 'failed' ? 'That email couldn’t be sent. Try again later.' : 'Check that inbox and open the link we sent. The address isn’t used until you do.'}</p></div>` : ''}
<p>${me.email ? html`If you forget your password, we’ll send a link to ${me.email}.` : 'Add an address so you can get back in if you forget your password.'} Admins can see that you have one, but the site doesn’t show anyone else the address.</p>
<form method="post" action="/herd/account/email" class="narrow">${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<label for="email">Email</label><input id="email" name="email" type="email" maxlength="254" autocomplete="email" value="${me.typed ?? me.email ?? ''}" ${me.email ? '' : raw('required')}>
<label for="now">Current password</label><input id="now" name="current" type="password" required maxlength="200" autocomplete="current-password"><button class="primary">Save email</button></form>${me.email ? html`<p class="help">Leave the email empty to take it off.</p>` : ''}`;

const newPassword = html`<label for="password">New password</label><input id="password" name="password" type="password" required minlength="${MIN_PASSWORD}" maxlength="200" autocomplete="new-password" aria-describedby="long">
<p id="long" class="help">At least ${MIN_PASSWORD} characters. Four or more random words work well.</p>`;
const newSignIn = (login) => html`<label for="login">Sign-in name</label><input id="login" name="login" required autocomplete="username" autocapitalize="none" maxlength="100" value="${login ?? ''}">
${newPassword}`;
export const invitePage = (h, error, recover = false) => layout('Set up your sign-in', html`<h1>Welcome, ${h.name}</h1>
<p>Choose how you’ll sign in to add and edit setlists.</p>
<form method="post" class="narrow">${error ? html`<p class="error" role="alert">${error}</p>` : ''}${newSignIn(h.login ?? h.name)}${recover && !h.email ? html`<label for="email">Email, in case you forget your password (optional)</label><input id="email" name="email" type="email" maxlength="254" autocomplete="email" value="${h.typed ?? ''}">` : ''}<button class="primary">Save and sign in</button></form>`);
export const accountPage = (me, error, saved, recovery = null) => layout('Your sign-in', html`<h1>Your sign-in</h1>
${saved ? html`<div class="bar" role="status"><p>Saved. Any other device you were signed in on has been signed out.</p></div>` : ''}
<form method="post" action="/herd/account" class="narrow">${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<label for="current">Current password</label><input id="current" name="current" type="password" required maxlength="200" autocomplete="current-password">${newSignIn(me.login)}<button class="primary">Save</button></form>${recovery ? recoveryEmail(me, recovery) : ''}`, { herder: true });

export const pagesList = (pages) => html`<h1>Edit web pages</h1><p>Open a page, then change the words and photos right where they are.</p><ul class="entries">${Object.entries(pages).map(([key, p]) => html`<li><strong>${p.title}</strong><span><a href="/herd/pages/${key}/edit" aria-label="Edit ${p.title}">Edit</a> <a href="/herd/pages/${key}" aria-label="Earlier versions of ${p.title}">Earlier versions</a></span></li>`)}</ul>`;
export const when = (iso) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Chicago' });
export const contactListPage = (list, { on, error, f = {} }) => layout('Who gets messages', html`<h1>Who gets messages</h1>
<p>Messages sent from the <a href="/contact">Contact page</a> go to everyone here. The public doesn’t see this list.</p>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}${on ? '' : html`<p>Email is off right now, so the Contact page has no form.</p>`}
${list.length ? html`<ul class="entries">${list.map((p) => html`<li><strong>${p.name}</strong><span>${p.email}</span><div class="row-actions">${postButton(`/herd/messages/${p.id}/remove`, {}, 'Remove', `Remove ${p.name}`)}</div></li>`)}</ul>` : html`<p>Nobody’s on the list, so the Contact page has no form.</p>`}
<h2>Add someone</h2><form method="post" action="/herd/messages" class="narrow"><label for="name">Name</label><input id="name" name="name" required maxlength="80" autocomplete="off" value="${f.name ?? ''}">
<label for="email">Email</label><input id="email" name="email" type="email" required maxlength="254" autocomplete="off" value="${f.email ?? ''}"><button class="primary">Add</button></form>`, { herder: true });
export const peoplePage = (list, { shared, me, error, link, forName }) => {
  const act = (p, what, text) => postButton(`/herd/people/${p.id}`, { what }, text, `${text}: ${p.name}`);
  return layout('Songherders', html`<h1>Songherders</h1>
<details><summary>What each role can do</summary><ul class="plain"><li><strong>Songherders</strong> add, edit, publish and email setlists, approve fixes to one night, look after names and groups, and fill in one song’s writer, words or Roud number.</li>
<li><strong>Archivists</strong> can also import from Facebook, and change titles, singers and writers on every setlist at once.</li>
<li><strong>Admins</strong> can also manage this list and the web pages.</li></ul></details>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}
${link ? html`<div class="bar" role="status"><p><strong>Send this link to ${forName}.</strong> It works once, for ${INVITE_DAYS} days, and won’t be shown again. Anyone who has it can sign in as ${forName}, so send it privately.</p><input aria-label="Sign-in link for ${forName}" readonly value="${link}"></div>` : ''}
<ul class="entries">${list.map((p) => html`<li><strong>${p.name}</strong>${p.id === me.id ? ' (you)' : ''}<span>${!p.active ? 'Turned off' : p.joined ? html`${p.admin ? 'Admin' : `${p.archivist ? 'Archivist' : 'Songherder'}${p.pages ? ', can edit web pages' : ''}`}${p.last_in ? `, last signed in ${when(p.last_in)}` : ''}${p.recovers ? '' : '. No recovery email yet'}` : p.invite_until > new Date().toISOString() ? `${p.admin ? 'Admin' : p.archivist ? 'Archivist' : 'Songherder'}, invited, hasn’t signed in yet` : 'Their link expired before they used it'}</span>
<div class="row-actions">${p.active ? html`${act(p, 'link', p.joined ? 'New password link' : 'New link')}${p.admin ? '' : p.archivist ? act(p, 'noarchivist', 'Remove as archivist') : act(p, 'archivist', 'Make archivist')}${p.admin ? '' : p.pages ? act(p, 'nopages', 'Stop web page editing') : act(p, 'pages', 'Let them edit web pages')}${p.admin ? act(p, 'herder', 'Remove as admin') : act(p, 'admin', 'Make admin')}${p.id === me.id ? '' : act(p, 'off', 'Turn off')}` : act(p, 'on', 'Turn back on')}</div></li>`)}</ul>
<p><a href="/herd/messages">Who gets messages from the Contact page</a></p>
<h2>Invite someone</h2><form method="post" action="/herd/people" class="narrow"><label for="name">Name</label><input id="name" name="name" required maxlength="80" autocomplete="off">
<label class="check"><input type="checkbox" name="archivist" value="1"> Archivist: can import from Facebook and make changes across every setlist</label>
<label class="check"><input type="checkbox" name="pages" value="1"> Can edit Home, About and Contact</label>
<label class="check"><input type="checkbox" name="admin" value="1"> Admin: can do everything, including managing this list</label><button class="primary">Make their link</button></form>
<h2>Shared passcode</h2><p>${shared ? 'The old passcode still works, with a songherder’s tools but not an archivist’s. Turn it off once everyone has their own sign-in. Until then, edits made with it can’t be traced to a person.' : 'The old passcode is off, so everyone needs their own sign-in.'}</p>
<form method="post" action="/herd/people/shared"><input type="hidden" name="on" value="${shared ? '0' : '1'}"><button>${shared ? 'Turn off the shared passcode' : 'Turn the shared passcode back on'}</button></form>`, { herder: true });
};

const diffLine = (x) => html`<li><strong>${x.what}</strong>${x.was !== undefined ? html`<del>${x.was}</del>` : ''}${x.now !== undefined ? html`<ins>${x.now}</ins>` : ''}</li>`;
export const historyPage = (entries, { page, more, setlist }) => layout('Edit history', html`<h1>Edit history</h1>
<p>${setlist ? html`Changes to one setlist. <a href="/herd/history">See everything</a>` : 'Who changed what, newest first. It starts on December 24, 2026.'}</p>
${entries.length ? html`<ul class="entries history">${entries.map((h) => html`<li><strong>${h.about}</strong>${h.slug ? html`<span><a href="/setlists/${h.slug}/${h.date}">${h.title}, ${longDate(h.date)}</a></span>` : ''}<span>${h.who}, ${when(h.at)}</span>
${h.changes.length ? html`<details><summary>${plural(h.changes.length, 'change')}</summary><ul class="diff">${h.changes.map(diffLine)}</ul></details>` : ''}
${h.lost ? html`<details><summary>What it had</summary><ol>${h.lost.rows.map((r) => html`<li>${r.song}${r.singer ? `, ${r.singer}` : ''}</li>`)}</ol></details>` : ''}</li>`)}</ul>` : html`<p>Nothing yet.</p>`}
${page > 1 || more ? html`<nav class="filter pages" aria-label="Pages">${page > 1 ? html`<a href="/herd/history?page=${page - 1}${setlist ? `&setlist=${setlist}` : ''}">Newer</a>` : ''}${more ? html`<a href="/herd/history?page=${page + 1}${setlist ? `&setlist=${setlist}` : ''}">Older</a>` : ''}</nav>` : ''}`, { herder: true });

export const editorPage = (data, original) => layout('Edit setlist', html`
<p class="when">${data.sing.name} ${place(data.sing.venue)}</p>
<h1>${data.setlist.id ? 'Edit setlist' : 'New setlist'}</h1>
<div id="notice" role="status"></div>
${original ? html`<details><summary>Original Facebook post</summary><pre>${original}</pre></details>` : ''}
<form id="editor">
<label for="sing">Sing</label><select id="sing">${data.sings.map((s) => html`<option value="${s.id}">${s.name} ${place(s.venue)}</option>`)}</select>
<div class="pair"><div><label for="title">Title</label><input id="title" maxlength="200" required></div>
<div><label for="date">Date</label><input id="date" type="date" required></div></div>
<label for="intro">Intro</label>
<textarea id="intro" rows="5" maxlength="5000" aria-describedby="intro-help"></textarea>
<p id="intro-help" class="help">Appears exactly as typed, so any names here are public.</p>
<h2>Who sang what</h2>
<p class="help">For a song with several singers, add each one so it counts for all of them. You can start with a group and add whoever joined in. Comments are public and appear exactly as typed.</p>
<details id="paste"><summary>Paste a list</summary>
<label for="pasted">One song per line: Singer – Song (credit)</label>
<textarea id="pasted" rows="6"></textarea><p id="paste-result" role="status"></p>
<button type="button" id="split">Split into rows</button></details>
<ol id="rows"></ol>
<div class="actions"><button type="button" id="add">Add a song</button><button type="button" id="pause">Add a break</button><button type="button" id="after">Add the aftersing</button></div>
<datalist id="singers">${data.groups.map((g) => html`<option value="${g.name}">${g.members.join(', ')}</option>`)}${data.singers.map((s) => html`<option value="${s}"></option>`)}</datalist>
<datalist id="songs">${(() => { const lead = new Map(data.aliases.map((a) => [a.key, a.lead])); return data.songs.map((s) => { const to = lead.get(songKey(s.song)); return html`<option value="${s.song}">${to ? `Another name for ${to}` : ''}</option>`; }); })()}</datalist>
<div class="actions"><button class="primary" id="preview">Save and preview</button>
<button type="button" id="save">${data.setlist.status === 'published' ? 'Save live changes' : 'Save draft'}</button><span id="state" role="status"></span></div>
</form>
<script type="application/json" id="data">${json(data)}</script>`, { herder: true, script: '/editor.js' });

// For a phone, during the sing: one song at a time, with taps in place of typing.
export const livePage = (data, sings) => layout('At the sing', html`<div class="live">
<p class="when">${data.sing.name} ${place(data.sing.venue)}</p><h1>${longDate(data.setlist.date)}</h1>
<details class="group"><summary>Not this sing?</summary><form action="/herd/live"><label for="sing">Sing</label><select id="sing" name="sing" autocomplete="off">${sings.map((s) => html`<option value="${s.slug}" ${s.slug === data.sing.slug ? raw('selected') : ''}>${s.venue}, ${s.name}</option>`)}</select><label for="date">Date</label><input id="date" name="date" type="date" value="${data.setlist.date}" required><div class="actions"><button>Switch</button></div></form></details>
<div id="notice" role="status"></div>
<form id="one" autocomplete="off"><h2 id="doing">Song 1</h2>
<label for="who">Singer</label><input id="who" maxlength="200" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next"><div class="chips" id="who-picks" role="group" aria-label="Suggested singers"></div>
<label for="what">Song</label><input id="what" maxlength="200" autocomplete="off" autocapitalize="words" autocorrect="off" enterkeyhint="done"><div class="chips" id="what-picks" role="group" aria-label="Suggested songs"></div>
<p id="hint" class="help" role="status"></p>
<details id="extra"><summary>Writer or comment</summary><label for="credit">Writer</label><input id="credit" maxlength="300" autocomplete="off"><label for="comment">Comment (public)</label><input id="comment" maxlength="500" autocomplete="off"></details>
<div class="actions"><button class="primary" id="put">Add song</button><button type="button" id="pause">Break</button><button type="button" id="after">Aftersing</button><button type="button" id="cancel" hidden>Cancel</button></div></form>
<p id="state" role="status">Each song is saved to a private draft as you add it.</p>
<h2>So far (<span id="count">0</span>)</h2><ol id="list" class="entries"></ol>
<div class="actions"><a class="button" id="finish" hidden href="#">Check it and publish</a></div></div>
<script type="application/json" id="data">${json(data)}</script>`, { herder: true, script: '/live.js', editing: true });

// Ties the send button to the exact email the herder was shown.
export async function fingerprint(mail) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([mail.subject, mail.html, mail.text])));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
const TEST_DONE = { sent: 'Test sent. Look in spam if it doesn’t show up.', address: 'That doesn’t look like an email address.', limit: 'That’s enough emails for now. Try again later.', refused: 'The mail service refused our key or sending address. Someone needs to check the settings.', failed: 'The mail service didn’t take it. Try again in a minute.' };
async function emailSection(l, mail, m) {
  const { queued, sent, failed, unknown } = m.counts;
  let action;
  if (!m.on) action = html`<p>Email isn’t switched on yet. This is what subscribers will get once it is.</p>`;
  else if (m.mailing) action = html`<p role="status"><strong>${queued ? 'Sending.' : 'Sent.'}</strong> Delivered to the mail service for ${people(sent)}.
${queued ? ` ${people(queued)} still waiting; this can take more than a day if the list is long.` : ''}${failed ? ` ${people(failed)} couldn’t be sent to.` : ''}${unknown ? ` ${people(unknown)} may not have got it.` : ''}</p>
${queued && m.budget?.resumes ? html`<p>Setlists are on hold for the Morris mailing. This goes out on ${longDate(m.budget.resumes)}.</p>` : ''}
${unknown + failed ? html`<form method="post" action="/herd/email/${l.id}/again" onsubmit="return confirm('Send again to ${people(unknown + failed)}? Some may get a second copy.')"><p class="help">SMTP2GO’s Reports page shows who got it. Check there first, because sending again could give some people two copies.</p><button>Send again to ${people(unknown + failed)}</button></form>` : ''}
${(queued || unknown) && m.error ? html`<p class="error">${m.error}</p>` : ''}<p>Later edits to the setlist don’t change this email.</p>`;
  else if (l.status === 'draft') action = html`<p>Publish the setlist first, then you can email it.</p>`;
  else if (!m.active) action = html`<p>Nobody has signed up yet, so there’s no one to send to.</p>`;
  else if (m.active > m.budget.lists) action = html`<p>This can’t go out yet. ${people(m.active)} are signed up, and ${m.budget.lists === 1 ? 'only 1 email is' : `only ${m.budget.lists} emails are`} left for setlists this month. The rest are kept for the Morris roster.${m.budget.ends ? ` The count starts over after ${longDate(m.budget.ends)}.` : ''}</p>`;
  else action = html`${m.budget.resumes ? html`<p>A Morris mailing is going out. If you send now, this waits until ${longDate(m.budget.resumes)}.</p>` : ''}${m.changed ? html`<p class="error" role="alert">The setlist changed since you looked. Check the new version, then send.</p>` : ''}
<form method="post" action="/herd/email/${l.id}" onsubmit="return confirm('Email this setlist to ${people(m.active)}? You can’t take it back.')">
<input type="hidden" name="seen" value="${await fingerprint(mail)}"><button class="primary">Email to ${people(m.active)}</button></form>`;
  return html`<section class="share" id="email"><h2>Email</h2>${action}
${m.on ? html`<form method="post" action="/herd/email/${l.id}/test"><label for="test-to">Send yourself a test first</label><div class="inline"><input id="test-to" name="to" type="email" required maxlength="254" autocomplete="email"><button>Send test</button></div>${TEST_DONE[m.test] ? html`<p role="status" ${m.test === 'sent' ? '' : raw('class="error"')}>${TEST_DONE[m.test]}</p>` : ''}</form>` : ''}
<p class="help">Subject: ${mail.subject}</p><iframe title="Email preview" sandbox srcdoc="${mail.html}"></iframe></section>`;
}

// A night's own page, as a songherder sees it. `h` holds what the controls need.
export const herderSetlistPage = async (l, h) => html`
${h.justPublished ? html`<div class="bar" role="status"><p><strong>That’s published.</strong>${h.left ? ` ${plural(h.left, 'draft')} left.` : ' No drafts left.'}</p><a class="button primary" href="/herd/drafts">Back to drafts</a></div>` : ''}
<section class="bar">${l.status === 'draft'
    ? html`<p><strong>Draft.</strong> Only songherders can see this. ${FULL_NAMES}</p>
${h.missing ? html`<p class="error">${h.missing}</p>` : html`<form method="post" action="/herd/publish/${l.id}"><button class="primary">Publish</button></form>`}`
    : html`<p><strong>Published.</strong> Everyone can see this. ${FULL_NAMES}</p>`}
<a class="button" href="/herd/edit/${l.id}">Edit</a>
<form method="post" action="/herd/${l.status === 'draft' ? 'delete' : 'unpublish'}/${l.id}" ${l.status === 'draft' ? raw(`onsubmit="return confirm('Delete this draft? This can’t be undone.')"`) : ''}>
<button>${l.status === 'draft' ? 'Delete draft' : 'Unpublish'}</button></form>
${l.status === 'draft' ? html`<a href="/herd/drafts">All drafts</a>` : ''}
<a href="/herd/history?setlist=${l.id}">${h.last ? `Last changed by ${h.last.who}, ${when(h.last.at)}` : 'Edit history'}</a></section>
${fixesHere(h)}
${h.twins.map((b) => html`<p>“${b.title}” could be the one by ${orList(b.songs.map((s) => s.writer))}. ${h.archivist ? html`<a href="/herd/twins?song=${encodeURIComponent(b.title)}">Say which it was</a>` : 'If you know, press Edit and pick one.'}</p>`)}
${h.unclear ? html`<p>${h.unclear === 1 ? 'One singer is' : `${h.unclear} singers are`} listed by first name. ${h.archivist ? html`<a href="/herd/who?list=${l.id}">See our best guesses</a>` : 'If you know the full name, press Edit and add it.'}</p>` : ''}
${setlistBody(l)}
<details class="sharing" ${h.recent || h.mailing.changed || h.mailing.test ? raw('open') : ''}><summary>Share by email and Facebook</summary>
${await emailSection(l, h.mail, h.mailing)}
<section class="share"><h2>Facebook post</h2>
<p>Facebook doesn’t let websites post to groups, so paste this one yourself. Tag people after pasting.</p>
<label for="fb">Post text</label><textarea id="fb" rows="12" readonly>${h.fb}</textarea>
<div class="actions"><button type="button" id="copy" class="primary" data-url="${l.facebook_url ?? ''}">${l.facebook_url ? 'Copy and open group' : 'Copy post'}</button><span id="copied" role="status"></span></div></section></details>`;

const singerUrl = (name) => `/herd/singers/${encodeURIComponent(name)}`;
export const singerPage = (name, group, rows, archivist = false) => layout(name, html`<h1>${name}</h1>
${group ? html`<p>${group.members}. This page lists what they sang together. To see one person, open <a href="/herd/names">Names</a>.</p>`
    : archivist ? html`<p><a class="button" href="/herd/tidy?kind=singer&from=${encodeURIComponent(name)}#rename">Rename or merge this singer</a></p>` : ''}
<p class="help">This page shows full names and drafts, so only songherders can see it. The public one uses the name each singer chose.</p>
<h2>${plural(rows.length, 'song')}, ${plural(new Set(rows.map((r) => r.song_key).filter(Boolean)).size, 'different title')}</h2>
${rows.length ? html`<ul class="entries">${rows.map((r) => html`<li>${r.song_key ? html`<a href="/songs/${encodeURIComponent(r.song_key)}">${r.song}</a>` : html`<strong>${r.song || 'Song not filled in'}</strong>`}
<span><a href="/herd/preview/${r.id}">${longDate(r.date)}</a> ${place(r.venue)}${r.status === 'draft' ? ' (draft)' : ''}${r.others.length ? `, with ${r.others.join(', ')}` : ''}</span>${r.comment ? html`<span class="comment">${linked(r.comment)}</span>` : ''}</li>`)}</ul>` : html`<p>Nothing yet.</p>`}`, { herder: true });

const groupSection = (groups, error) => html`<h2 id="groups">Groups</h2>
<p>Pick a group’s name as the singer and the song is credited to each member. If others joined in, add them as extra singers. The song still counts for the group.</p>
${error ? html`<p class="error" role="alert">${error === 'taken' ? 'A singer already has that name. Pick another name for the group.' : 'Give the group a name without “and” or commas, and at least two members.'}</p>` : ''}
<ul class="entries">${groups.map((g) => html`<li><a href="${singerUrl(g.name)}">${g.name}</a><span>${g.members}</span>
<form method="post" action="/herd/groups"><input type="hidden" name="name" value="${g.name}"><input type="hidden" name="what" value="delete"><button class="link" aria-label="Remove the group ${g.name}">Remove</button></form></li>`)}</ul>
<details><summary>Add or change a group</summary><form method="post" action="/herd/groups"><div class="two"><div><label for="gname">Group name</label><input id="gname" name="name" required maxlength="100" autocomplete="off"></div>
<div><label for="gmembers">Members, separated by commas</label><input id="gmembers" name="members" required maxlength="500" autocomplete="off"></div></div><p class="help">Use an existing group’s name to change its members. Songs already credited stay as they are.</p><button>Save group</button></form></details>`;
export const namesPage = (people, groups, error, archivist = false) => layout('Names', html`<h1>Singers</h1>
<p>Open a name to see everything that person has sung, alone or with others.</p>
${groupSection(groups, error)}
<h2>How singers are named</h2>
<p>Everyone is shown by full name on the website, in emails and in the Facebook text. If someone would rather not be, choose a shorter name here. It covers past setlists too, but not emails and Facebook posts that have already gone out, or names typed in intros, comments and credits.</p>
${people.length ? html`<form method="post" action="/herd/names"><ul class="names">${people.map((p, i) => html`<li><span><label for="n${i}"><a href="${singerUrl(p.name)}">${p.name}</a></label> <span class="help">${plural(p.count, 'song')}</span> ${archivist ? html`<a href="/herd/tidy?kind=singer&from=${encodeURIComponent(p.name)}#rename" aria-label="Rename ${p.name}">Rename</a>` : ''}</span>
<input type="hidden" name="name" value="${p.name}"><select id="n${i}" name="choice">${choiceOptions(p.choice)}</select></li>`)}</ul>
<button class="primary">Save names</button></form>` : html`<p>Singers appear here once they’re on a setlist.</p>`}`, { herder: true });

const times = (n) => (n === 1 ? 'once' : `${n} times`);
const TIDY_DONE = { details: 'Saved.', back: 'Undone.', stuck: 'That one can’t be undone, because every setlist it changed has been changed again since.', missing: 'Fill in both names.', two: 'That looks like more than one person. Enter one name.', linked: 'Linked. To undo it, use Unlink under Already linked.', unlinked: 'Unlinked.', already: 'Those are already one song.', unknown: 'One of those titles isn’t on any setlist. Pick both from the list.', apart: 'Marked as different. They won’t come up again.', writer: 'Writers saved.', nowriter: 'Nothing to save yet. Choose an answer first.', unread: 'We couldn’t read that writer, so nothing was changed. Try a name, or “trad.”', lead: 'Choose which title leads.', how: 'Choose how they’re related.', 'lead-set': 'Lead title changed.' };
// One place for songs and singers that may belong together: merge them, link them, or keep them apart.
const tidyViews = (every, sharing, show) => (sharing.length || show ? html`<nav class="filter" aria-label="Which pairs to show"><a href="/herd/tidy?kind=song#same" ${show ? '' : raw('aria-current="page"')}>All ${every.length}</a><a href="/herd/tidy?kind=song&amp;show=roud#same" ${show ? raw('aria-current="page"') : ''}>Sharing a Roud number (${sharing.length})</a></nav>` : '');
// Songs that go by several names: each song once, with every name under it.
const toClean = html`<p class="up"><a href="/herd/clean">Clean up</a></p>`;
const namesList = (names, open) => {
  const songs = new Map(); for (const n of names) (songs.get(n.main_key) ?? songs.set(n.main_key, { key: n.main_key, title: n.main ?? n.main_key, names: [] }).get(n.main_key)).names.push(n);
  const list = [...songs.values()].sort((a, b) => byTitle(a.title, b.title));
  return html`<details class="group" ${open ? raw('open') : ''}><summary>Songs with more than one name <span>${plural(list.length, 'song')}</span></summary><ul class="entries aliases">${list.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.key)}">${s.title}</a><span>Lead title. Other names:</span>
<ul>${s.names.sort((a, b) => byTitle(a.title, b.title)).map((n) => html`<li><span>${n.title}</span>${postButton('/herd/links/lead', { key: n.song_key, title: n.title }, 'Make lead', `Make ${n.title} the lead title`)}${postButton('/herd/links/undo', { key: n.song_key, title: n.title }, 'Unlink', `Unlink ${n.title} from ${s.title}`)}</li>`)}</ul>
<details><summary>Add another name</summary><form method="post" action="/herd/links"><input type="hidden" name="a" value="${s.title}"><input type="hidden" name="kind" value="same"><input type="hidden" name="lead" value="a"><input type="hidden" name="from" value="names"><label>Title from the setlists<input name="b" list="known" required maxlength="200" autocomplete="off"></label><button>Add it</button></form></details></li>`)}</ul></details>`;
};
// The parts of Fix titles and names that change after an answer, so they can be swapped in without a reload.
export const PAIR_PAGE = 10;
export const tidySaid = (done, one) => TIDY_DONE[done] ?? (done === '0' ? `No ${one} by that name was found. Pick one from the list.` : `Changed ${plural(Number(done) || 0, 'row')}.`);
export const pairCards = (kind, show, pairs) => html`<ul class="entries" id="pairs" data-kind="${kind}" data-show="${show}">${pairs.map((m) => matchCard(m, kind, show || 'list'))}</ul>`;
export { pairId };
// A main section that opens and closes. The page remembers which are open, unless `asked` means this one was wanted.
const part = (id, title, count, open, asked, body) => html`<details class="part" id="${id}" ${open || asked ? raw('open') : ''} ${asked ? '' : raw('data-keep')}><summary><h2>${title}</h2>${count ? html` <span>${count}</span>` : ''}</summary>${body}</details>`;
const unlink = (fields, title) => postButton('/herd/links/undo', { ...fields, title }, 'Unlink', `Unlink ${title}`);
export const linkedPart = (names, families, openNames = false, said = '') => html`${names.length || families.length ? part('linked', 'Already linked', plural(new Set(names.map((n) => n.main_key)).size + families.length, 'song or family', 'songs and families'), false, openNames, html`${openNames ? said : ''}
${names.length ? namesList(names, openNames) : ''}
${families.map((f) => html`<details class="group"><summary>${f.name} <span>${plural(f.songs.length, 'related song')}</span></summary><ul class="entries">${f.songs.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.song_key)}">${s.title}</a>${s.leads ? html`<span>Main song</span>` : postButton('/herd/links/lead', { key: s.song_key, title: s.title, family: f.id }, 'Make this the main song', `Make ${s.title} the main song`)}${unlink({ key: s.song_key, family: f.id }, s.title)}</li>`)}</ul></details>`)}`) : ''}`;
export const recentPart = (kind, recent) => {
  const hidden = html`<input type="hidden" name="kind" value="${kind}">`;
  const change = (r) => html`<li>${r.old} is now ${r.href ? html`<a href="${r.href}">${r.new}</a>` : r.new} <span>${plural(r.n, 'row')}</span>${r.stuck ? '' : html`<form method="post" action="/herd/tidy/undo/${r.id}">${hidden}<button class="link" aria-label="Undo changing ${r.old} to ${r.new}">Undo</button></form>`}</li>`;
  return html`${recent.length ? part('recent', 'Recent changes', plural(recent.length, 'change'), false, false, html`<ul class="entries">${recent.slice(0, 20).map(change)}</ul>${recent.length > 20 ? html`<details><summary>${plural(recent.length - 20, 'earlier change')}</summary><ul class="entries">${recent.slice(20).map(change)}</ul></details>` : ''}`) : ''}`;
};
// Where clean-up starts: every job that's waiting, as a question, and then the things to change by hand.
export const cleanPage = (n) => {
  const job = (href, title, text, count, unit, extra = '') => html`<li class="${count ? '' : 'done'}"><a href="${href}">${title}</a><span>${text}</span><span class="left">${count ? `${plural(count, ...unit)}${extra}` : 'All done'}</span></li>`;
  const own = (href, title, text) => html`<li><a href="${href}">${title}</a><span>${text}</span></li>`;
  const names = ['name', 'names'], pairs = ['pair', 'pairs'], songs = ['song', 'songs'];
  return layout('Clean up', html`<h1>Clean up</h1><p>Each of these is a list of guesses to check. Nothing changes until you answer, and you can stop at any point.</p>
<h2>Songs</h2><ul class="jobs">${job('/herd/tidy', 'Same song?', 'Two titles that might be one song, or related.', n.pairs, pairs)}${job('/herd/roud', 'What’s its Roud number?', 'Traditional songs that match a title in the Roud index.', n.roud, songs)}${job('/herd/aka', 'Is this another name for it?', 'First lines and other titles people might search for.', n.aka, names)}${job('/herd/videos', 'Which song is this video?', 'Erik’s recordings of the sings.', n.videos, ['video', 'videos'])}${job('/herd/twins', 'Which song was it?', 'Different songs share a title, and the setlist doesn’t say which.', n.twins, ['night', 'nights'])}</ul>
<h2>People</h2><ul class="jobs">${job('/herd/who', 'Who sang it?', 'Nights that only give a first name.', n.who, names, n.sure ? `, ${n.sure} very likely` : '')}${job('/herd/tidy?kind=singer', 'Same person?', 'Two spellings that might be one singer.', n.people, pairs)}</ul>
<h2>Change something yourself</h2><ul class="jobs">${own('/herd/link', 'Link two songs', 'One song under two titles, a parody, or a shared tune.')}${own('/herd/tidy#rename', 'Rename a song', 'Changes it on every setlist.')}${own('/herd/tidy?kind=singer#rename', 'Rename a singer', 'Changes it on every setlist.')}${own('/herd/aka#add', 'Add another name for a song', 'A first line, or a title people might search for.')}${own('/herd/twins', 'Split a title that’s really two songs', 'Like the two called Sailor’s Prayer.')}${own('/herd/tidy#linked', 'Already linked', 'See or unlink songs that go together.')}${own('/herd/tidy#recent', 'Undo a song change', 'The latest changes to titles.')}${own('/herd/tidy?kind=singer#recent', 'Undo a singer change', 'The latest changes to names.')}</ul>`, { herder: true });
};
// Any two songs: pick them, then answer the same card as Same song?
export const linkPage = ({ a = '', b = '', m = null, said = '', list = [], families = [] }) => layout('Link two songs', html`${toClean}<h1>Link two songs</h1>
${said ? html`<p class="error" role="alert">${said}</p>` : ''}
${m ? html`<ul class="entries" id="same">${songCard(m, 'link')}</ul><datalist id="families">${families.map((f) => html`<option value="${f.name}"></option>`)}</datalist><p><a href="/herd/link?a=${encodeURIComponent(m.pair[0].text)}">Pick a different song</a></p>`
    : html`<p>For one song under two titles, or a parody, a shared tune or an answer song.</p><form method="get" action="/herd/link"><div class="two"><div><label for="a">First song</label><input id="a" name="a" list="known" required maxlength="200" autocomplete="off" value="${a}"></div><div><label for="b">Second song</label><input id="b" name="b" list="known" required maxlength="200" autocomplete="off" value="${b}" ${a && !b ? raw('autofocus') : ''}></div></div><div class="actions"><button class="primary">Next</button></div></form>
<datalist id="known">${list.map((e) => html`<option value="${e.text}"></option>`)}</datalist>`}`, { herder: true, script: '/leads.js' });
export const tidyPage = ({ kind, list, pairs: every, recent, from = '', done, show = '', page = 1, names = [], families = [], openNames = false }) => {
  const sharing = every.filter((m) => m.shared?.length), pairs = show ? sharing : every, from10 = (page - 1) * PAIR_PAGE < pairs.length ? (page - 1) * PAIR_PAGE : 0;
  const songs = kind === 'song', one = songs ? 'song' : 'singer', hidden = html`<input type="hidden" name="kind" value="${kind}">`;
  // Next to the names when that's where the change was made, so it isn't missed at the top.
  const said = done ? html`<div class="bar" role="status"><p>${tidySaid(done, one)}${/^[1-9]\d*$/.test(done) ? html` You can undo it under <a href="#recent">Recent changes</a>.` : ''}</p></div>` : '';
  return layout(songs ? 'Same song?' : 'Same person?', html`${toClean}<h1>${songs ? 'Same song?' : 'Same person?'}</h1>
${openNames ? '' : said}
<span id="ideas"></span><section id="same"><p>${songs ? 'These titles might be one song, or related. The most-sung come first.' : 'These names might be one person.'} <strong class="pair-count">${plural(pairs.length, 'pair')}</strong> to go.</p>
${songs ? tidyViews(every, sharing, show) : ''}${pairs.length ? html`${pairCards(kind, show, pairs.slice(from10, from10 + PAIR_PAGE))}<p class="more-pairs"><a class="button" id="more-pairs" href="/herd/tidy?kind=${kind}${show ? '&show=roud' : ''}&page=${page + 1}#same" ${from10 + PAIR_PAGE < pairs.length ? '' : raw('hidden')}>Show ${PAIR_PAGE} more</a></p>` : html`<p>None waiting.</p>`}</section>
<h2 class="by-hand">Change something yourself</h2>
<datalist id="known">${list.map((e) => html`<option value="${e.text}"></option>`)}</datalist>
${part('rename', `Rename a ${one} everywhere`, '', false, Boolean(from), html`<p>This changes every setlist, including published ones. If the new name is already in use, the two become one.</p>
<form method="post" action="/herd/tidy">${hidden}<input type="hidden" name="what" value="rename"><div class="two"><div><label for="from">Current name</label><input id="from" name="from" list="known" required maxlength="200" autocomplete="off" value="${from}"></div>
<div><label for="to">New name</label><input id="to" name="to" list="known" required maxlength="200" autocomplete="off" value="${from}"></div></div><div class="actions"><button class="primary">Rename</button></div></form>`)}
${songs ? html`<p><a class="button" href="/herd/link">Link two songs</a></p>` : ''}
${linkedPart(names, families, openNames, said)}
${recentPart(kind, recent)}`, { herder: true, script: '/tidy.js' });
};

// What anyone can fill in. Names here are the ones the site already shows.
export const suggestPage = (about, f = {}) => {
  const fields = Object.entries(FIELDS).filter(([key]) => about.list || key !== 'singer');
  const option = (value, text, now) => html`<option value="${value}" ${String(value) === String(now ?? '') ? raw('selected') : ''}>${text}</option>`;
  return layout('Suggest a fix', html`<h1>Suggest a fix</h1>
<p class="when">${about.list ? html`${longDate(about.list.date)} ${place(about.list.venue)}` : html`${about.title}${about.credit ? html`, ${about.credit}` : ''}`}</p>
<p>Spotted a typo or a mistake? Tell us what it should say. A songherder checks every suggestion before anything changes.</p>
${f.error ? html`<p class="error" role="alert">${f.error}</p>` : ''}
<form method="post" action="/suggest" class="fix">${about.list ? html`<input type="hidden" name="sing" value="${about.list.slug}"><input type="hidden" name="date" value="${about.list.date}">
<label for="line">Which song?</label><select id="line" name="line">${option('', 'The whole night', f.line)}${about.lines.map((r, i) => option(r.position, `${i + 1}. ${r.song || 'Song not filled in'}${r.singer ? `, ${r.singer}` : ''}`, f.line))}</select>`
    : html`<input type="hidden" name="song" value="${about.key}">`}
<label for="field">What needs fixing?</label><select id="field" name="field" required>${option('', 'Choose one', f.field)}${fields.map(([key, text]) => option(key, text, f.field))}</select>
<label for="wanted">What should it say?</label><input id="wanted" name="wanted" required maxlength="300" autocomplete="off" value="${f.wanted ?? ''}">
<label for="note">Anything that would help us check? (optional)</label><textarea id="note" name="note" rows="2" maxlength="500">${f.note ?? ''}</textarea>
<label for="who">Your name (optional, only songherders see it)</label><input id="who" name="who" maxlength="80" autocomplete="name" value="${f.who ?? ''}">
<div hidden><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
<div class="actions"><button class="primary">Send suggestion</button></div></form>`);
};

const DONE = { dismissed: 'Dismissed. You can bring it back below.', reopened: 'It’s back on the list. Any change it made was undone, except on lines edited since.', gone: 'Someone already handled that one.',
  changed: 'Nothing was changed, because that line isn’t the same any more. Check the setlist, then dismiss the suggestion if it’s already fixed.', empty: 'Fill in what it should say, then approve it.', 0: 'Marked as done.' };
const fixDone = (done) => (done !== undefined ? html`<div class="bar" role="status"><p>${DONE[done] ?? html`Changed ${plural(Number(done) || 0, 'line')}. You can undo it from <a href="/herd/suggestions">Suggested fixes</a>.`}</p></div>` : '');
const REACH = { here: 'Only this night', everywhere: 'Every night' };
const fixLine = (g) => (g.setlist_id && g.position !== null ? html`<span>Song ${g.position + 1}: ${g.song || 'Song not filled in'}${g.singer ? `, ${g.singer}` : ''}</span>` : '');
// One suggestion with its buttons. `here` is true on the night's or song's own page.
const fixCard = (g, here) => html`${fixLine(g)}<form method="post" action="/herd/suggestions/${g.id}">${here ? html`<input type="hidden" name="from" value="page">` : ''}${g.field === 'other' ? html`<p>${g.wanted}</p>` : html`<p>${FIELDS[g.field]} is now: ${g[g.field] || 'blank'}</p>
<label for="to${g.id}">Change it to</label><input id="to${g.id}" name="to" required maxlength="300" autocomplete="off" value="${g.wanted}">`}
${g.scopes.length > 1 ? html`<label for="scope${g.id}">Where</label><select id="scope${g.id}" name="scope" autocomplete="off">${g.scopes.map((s) => html`<option value="${s}">${REACH[s]}</option>`)}</select>` : g.scopes[0] ? html`<input type="hidden" name="scope" value="${g.scopes[0]}">` : ''}
${g.note ? html`<p>Their note: ${g.note}</p>` : ''}<p class="help">Sent ${g.who ? `by ${g.who} ` : ''}on ${longDate(new Date(g.at).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }))}</p>
${g.blocked ? html`<p class="help">This would change every night, so an archivist needs to approve it.</p>` : ''}<div class="actions">${g.blocked ? '' : html`<button class="primary" name="what" value="approve">${g.field === 'other' ? 'Mark as done' : 'Approve'}</button>`}<button name="what" value="dismiss" formnovalidate>Dismiss</button>${g.setlist_id && !here ? html`<a class="button" href="/herd/edit/${g.setlist_id}">Edit setlist</a>` : ''}</div></form>`;
const fixesHere = ({ fixes, done }) => html`${done === 'roud' ? html`<div class="bar" role="status"><p>Roud number saved.</p></div>` : done === 'notroud' || done === 'notlead' || done === 'unknown' || String(done).startsWith('name-') ? '' : songSaid(done) ? html`<div class="bar" role="status"><p>${songSaid(done)}</p></div>` : fixDone(done)}${fixes.length ? html`<section id="fixes" class="fixes"><h2>${plural(fixes.length, 'suggested fix', 'suggested fixes')}</h2><ul class="entries">${fixes.map((g) => html`<li>${fixCard(g, true)}</li>`)}</ul></section>` : ''}`;
export const suggestionsPage = (open, settled, done) => {
  const about = (g) => (g.setlist_id ? html`<a href="/setlists/${g.slug}/${g.date}">${longDate(g.date)}</a> ${place(g.venue)}` : html`<a href="/songs/${encodeURIComponent(g.song_key)}">${g.song}</a>, every night`);
  return layout('Suggestions', html`<h1>Suggested fixes</h1>
${fixDone(done)}
<p>Anyone can send these from a setlist or song page. Nothing changes until you approve it, and you can edit it first.</p>
${open.length ? html`<ul class="entries">${open.map((g) => html`<li><strong>${about(g)}</strong>${fixCard(g)}</li>`)}</ul>` : html`<p><strong>No suggestions waiting.</strong></p>`}
${settled.length ? html`<h2>Recently handled</h2><ul class="entries">${settled.map((g) => html`<li>${about(g)}${fixLine(g)}<span>${FIELDS[g.field]}: ${g.wanted}</span><span>${g.status === 'dismissed' ? 'Dismissed' : g.field === 'other' ? 'Done' : 'Approved'}</span>
${g.blocked ? '' : html`<form method="post" action="/herd/suggestions/${g.id}"><button class="link" name="what" value="reopen" aria-label="${g.status === 'dismissed' || g.field === 'other' ? 'Bring back' : 'Undo'}: ${g.wanted}">${g.status === 'dismissed' || g.field === 'other' ? 'Bring back' : 'Undo'}</button></form>`}</li>`)}</ul>` : ''}`, { herder: true });
};

export const restedPage = (songs, total, years) => layout('Haven’t heard in a while', html`<h1>Haven’t heard in a while</h1>
<p>Songs with at least ${RESTED_FROM} singings on record, and none lately.</p>
<form class="search" action="/songs/rested"><div class="choices">${pickList('years', 'Not sung in the past', [['1', 'Year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], years)}<div><button>Deal again</button></div></div></form>
${songs.length ? html`<p class="when">${total > songs.length ? `${songs.length} of ${total} songs, picked at random` : plural(total, 'song')}</p>
<ul class="entries">${songs.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.song_key)}">${s.song}</a><span>Sung ${s.times} times, last on ${longDate(s.last)}</span>${s.stats?.by ? html`<span>Most often by ${winner(s.stats.by, 'singers', (p) => html`<a href="${p.href}">${p.text}</a>`)}</span>` : ''}</li>`)}</ul>` : html`<p>Everything sung that often has come up since then.</p>`}
<p class="help">Some nights from late 2024 on aren’t on the site yet, so a few of these may have been sung more recently.</p>`, { script: '/group.js' });

export const onThisNightPage = (lists, day, isToday, before, after) => {
  const name = new Date(`2024-${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  return layout('On this night', html`<h1>On this night</h1>
<p>${isToday ? 'Sings from this week in past years.' : `Sings from the week of ${name} in past years.`}</p>
<nav class="filter" aria-label="Week"><a href="/on-this-night?day=${before}">Week before</a>${isToday ? '' : html`<a href="/on-this-night">This week</a>`}<a href="/on-this-night?day=${after}">Week after</a></nav>
${lists.length ? html`<ul class="entries">${lists.map((l) => html`<li><a href="/setlists/${l.slug}/${l.date}">${l.title}</a><span>${longDate(l.date)} ${place(l.venue)}</span>
<span>${plural(l.songs, 'song')}${l.songs > 1 ? `, from “${l.opener}” to “${l.closer}”` : ''}</span></li>`)}</ul>` : html`<p>No sings on record from that week.</p>`}`);
};

export const yearPage = (year, years, r, unfinished) => {
  const song = (s) => html`<li><a href="/songs/${encodeURIComponent(s.key)}">${s.text}</a> <span>${plural(s.times, 'time')}</span></li>`;
  const singer = (p) => html`<li><a href="${p.href}">${p.text}</a> <span>${plural(p.times, 'song')}</span></li>`;
  const again = r.newSongs?.filter((s) => s.times > 1) ?? [], once = r.newSongs?.filter((s) => s.times === 1) ?? [];
  return layout(`${year} in review`, html`<nav class="filter" aria-label="Year">${years.map((y) => html`<a href="/years/${y}" ${y === year ? raw('aria-current="page"') : ''}>${y}</a>`)}</nav>
<h1>${year} in review</h1>
<p class="help">This counts the ${plural(r.nights, 'night')} on this site${unfinished ? ' so far' : ''}. Some nights may be missing.</p>
<dl class="stats"><div><dt>Nights</dt><dd>${r.venues.map((x, i) => html`${i ? ', ' : ''}${x.text} ${x.times}`)}</dd></div><div><dt>Songs sung</dt><dd>${r.songs}</dd></div><div><dt>Different titles</dt><dd>${r.titles}</dd></div>
<div><dt>Different singers</dt><dd>${r.singers}</dd></div>${r.newSongs ? html`<div><dt>First on record</dt><dd>${plural(r.newSongs.length, 'song')} and ${plural(r.newSingers.length, 'singer')}</dd></div>` : ''}</dl>
${r.topSongs.length ? html`<h2>Most sung</h2><ol class="ranked">${r.topSongs.map(song)}</ol>` : ''}
${r.topSingers.length ? html`<h2>Sang the most</h2><ol class="ranked">${r.topSingers.map(singer)}</ol>` : ''}
${r.newSongs?.length ? html`<h2>New songs</h2><p>These weren’t on any earlier list here.</p>${again.length ? html`<ul class="people">${again.map(song)}</ul>` : ''}
${once.length ? html`<details><summary>${plural(once.length, 'song')} sung once</summary><ul class="people">${once.map((s) => html`<li><a href="/songs/${encodeURIComponent(s.key)}">${s.text}</a></li>`)}</ul></details>` : ''}` : ''}
${r.newSingers?.length ? html`<h2>New singers</h2><p>These names weren’t on any earlier list here.</p><ul class="people">${r.newSingers.map(singer)}</ul>` : ''}`);
};

// Songlists for nights the site is missing
export const alreadyThere = (l) => html`That night is <a href="/setlists/${l.slug}/${l.date}">already on the site</a>. If something’s missing or wrong, use <strong>Suggest a fix</strong> there.`;
export const submitPage = ({ sings, missing, today, f, error }) => {
  const nights = missing.filter((n) => !n.sent), chosen = nights.find((n) => n.slug === f.sing && n.date === f.date);
  return layout('Send in a setlist', html`<h1>Send in a setlist</h1>
<p>Do you have a list of who sang what on a night we’re missing? Paste it here, even if it’s only part of the night. A songherder checks it before it goes on the site.</p>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="/submit" class="fix"><div class="two"><div><label for="sing">Which sing?</label><select id="sing" name="sing" required autocomplete="off"><option value="">Choose one</option>${sings.map((s) => html`<option value="${s.slug}" ${s.slug === f.sing ? raw('selected') : ''}>${s.past ? `A special sing at ${s.venue}` : `${s.venue}, ${s.name}`}</option>`)}</select></div>
<div><label for="date">Date</label><input id="date" name="date" type="date" required max="${today}" value="${f.date ?? ''}"></div></div>${chosen?.label ? html`<p class="help">${chosen.label}</p>` : ''}
<label for="text">The songs, one per line</label><textarea id="text" name="text" rows="12" required maxlength="20000" aria-describedby="how">${f.text ?? ''}</textarea>
<p id="how" class="help">For example: Nat Case – Archimedes. Song first is fine too. Full names help, and so does a line that says BREAK or AFTERSING.</p>
<label for="note">Anything we should know? (optional)</label><textarea id="note" name="note" rows="2" maxlength="1000">${f.note ?? ''}</textarea>
<label for="who">Your name (optional, only songherders see it)</label><input id="who" name="who" maxlength="80" autocomplete="name" value="${f.who ?? ''}">
<div hidden><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
<div class="actions"><button class="primary">Send setlist</button></div></form>
<h2 id="missing">Nights we’re missing</h2>
${nights.length ? html`<p>We think there was a sing on each of these nights. Pick one if you have its list.</p>${[...collect(nights.map((n) => [n.venue, n.venue, n]))].map((g) => html`<details class="group"><summary>${g.label} <span>${plural(g.rows.length, 'night')}</span></summary><ul class="nights">${g.rows.map((n) => html`<li><a href="/submit?sing=${n.slug}&date=${n.date}">${shortDate(n.date)}</a>${n.label ? html` <span>${n.label}</span>` : ''}</li>`)}</ul></details>`)}` : html`<p>None right now.</p>`}`);
};
const shortDate = dateFormat({ month: 'short', day: 'numeric', year: 'numeric' });
export const submittedPage = (sing, date) => layout('Thanks for the setlist', html`<h1>Thanks for the setlist</h1><p>A songherder will check your list for ${longDate(date)} ${place(sing.venue)} before it goes on the site.</p><p><a href="/submit#missing">See other nights we’re missing</a></p>`);
const LISTS_DONE = { dismissed: 'Dismissed. You can bring it back below.', gone: 'Someone already handled that one.', taken: 'That night already has a setlist, so no draft was made.', unread: 'None of those lines looked like songs. Start the setlist by hand, and copy from the text here.' };
export const submissionsPage = (open, dismissed, done) => layout('Setlists sent in', html`<h1>Setlists sent in</h1>
${LISTS_DONE[done] ? html`<div class="bar" role="status"><p>${LISTS_DONE[done]}</p></div>` : ''}
<p>Anyone can send these from <a href="/submit">Send in a setlist</a>. Making a draft opens it in the editor, and it stays private until you publish it.</p>
${open.length ? html`<ul class="entries">${open.map((m) => html`<li><strong>${longDate(m.date)}</strong><span>${m.name} ${place(m.venue)}</span><span>${m.who ? `From ${m.who}, ` : 'Sent '}${when(m.at)}</span>${m.note ? html`<p>${m.note}</p>` : ''}
<details><summary>${m.rows.length ? `We can read ${plural(m.rows.length, 'song')}` : 'We couldn’t read any songs'}. See the list as sent</summary><pre>${m.text}</pre></details>
${m.list ? html`<p>There’s already <a href="/setlists/${m.slug}/${m.date}">${m.list_status === 'draft' ? 'a draft' : 'a setlist'} for that night</a>. Copy over anything it’s missing, then dismiss this.</p>` : ''}
<form method="post" action="/herd/submissions/${m.id}" class="actions">${m.list ? '' : html`<button class="primary" name="what" value="draft">Make a draft</button>`}<button name="what" value="dismiss">Dismiss</button></form></li>`)}</ul>` : html`<p><strong>None waiting.</strong></p>`}
${dismissed.length ? html`<h2>Dismissed</h2><ul class="entries">${dismissed.map((m) => html`<li>${longDate(m.date)} ${place(m.venue)}${m.who ? html`<span>From ${m.who}</span>` : ''}<form method="post" action="/herd/submissions/${m.id}"><button class="link" name="what" value="restore">Bring back</button></form></li>`)}</ul>` : ''}`, { herder: true });

// Roud numbers waiting for a songherder's OK
const roudDone = (done) => { const [what, n] = String(done).split('-'); return what === 'undone' ? 'Taken back.' : !Number(n) ? 'Check at least one first.' : what === 'none' ? `Hid the suggestions for ${plural(Number(n), 'song')}.` : `Added Roud numbers to ${plural(Number(n), 'song')}.`; };
const akaSaid = (d = '') => ({ added: 'Added.', removed: 'Removed.', already: 'It already goes by that name.', taken: 'That name already has a song of its own. Use Link two songs to join them.', missing: 'Pick a song we’ve sung, and type a name.', none: 'Check at least one first.' }[d] ?? (/^(added|hid)\d+$/.test(d) ? `${d.startsWith('hid') ? 'Hid' : 'Added'} ${plural(Number(d.replace(/\D/g, '')), 'name')}.` : ''));
export const akaPage = (p) => layout('Is this another name for it?', html`${toClean}<h1>Is this another name for it?</h1>
${akaSaid(p.done) ? html`<div class="bar" role="status"><p>${akaSaid(p.done)}</p></div>` : ''}
<p>A first line or another title that people might look for. Searching for one leads to the song, even if no setlist has ever used it.</p>
<h2>To check (${p.ideas.length})</h2>
${p.ideas.left ? html`<p class="help">Leaves out ${plural(p.ideas.left, 'name')} for songs sung 3 times or fewer, or up to 5 times with none in the last 5 years.</p>` : ''}
${p.ideas.length ? html`<p>None of these show on the site until you confirm them.</p><form method="post" action="/herd/aka" class="answers"><ul class="entries roud">${p.ideas.map((x) => html`<li><label class="check"><input type="checkbox" name="s" value="${x.id}" autocomplete="off"> <span>“${x.name}”</span></label><span>For <a href="/songs/${encodeURIComponent(x.key)}">${x.title}</a>. ${x.why}</span></li>`)}</ul>
<div class="confirm"><button class="primary" name="what" value="yes">Confirm checked <span class="count"></span></button><button name="what" value="no">Checked are wrong</button></div></form>` : html`<p>None waiting.</p>`}
<h2 id="add">Add one</h2><form method="post" action="/herd/aka"><div class="two"><div><label for="song">Song</label><input id="song" name="song" list="known" required maxlength="200" autocomplete="off"></div><div><label for="name">Another name for it</label><input id="name" name="name" required maxlength="200" autocomplete="off"></div></div><div class="actions"><button class="primary">Add</button></div></form>
<datalist id="known">${p.list.map((e) => html`<option value="${e.text}"></option>`)}</datalist>
${p.have.length ? html`<details><summary>Names added (${p.have.length})</summary><ul class="entries">${p.have.map((n) => html`<li><a href="/songs/${encodeURIComponent(n.main_key)}">${n.main}</a><span>Also “${n.title}”</span><form method="post" action="/herd/aka"><button class="link" name="remove" value="${n.song_key}" aria-label="Remove ${n.title}">Remove</button></form></li>`)}</ul></details>` : ''}`, { herder: true, script: '/who.js' });
// Recordings, the likeliest matches first and already checked.
const VIDEO_DONE = { on: 'Everyone can see confirmed recordings now.', off: 'Recordings are hidden from the public.', undone: 'Moved back to the list.', admin: 'Only an admin can turn this on or off.' };
const videoDone = (d) => { const [, what, n, lost] = d.match(/^(yes|no)-(\d+)-(\d+)$/) ?? []; return what ? `${n === '0' ? 'Nothing was saved.' : what === 'no' ? `Left out ${plural(Number(n), 'recording')}.` : `Matched ${plural(Number(n), 'recording')}.`}${Number(lost) ? ` ${plural(Number(lost), 'title')} didn’t match a song here. Pick one from the list.` : ''}` : VIDEO_DONE[d] ?? ''; };
export const videosPage = (r) => {
  const open = r.list.filter((x) => !x.answer), sure = open.filter((x) => x.sure && x.song), maybe = open.filter((x) => !(x.sure && x.song) && x.song), none = open.filter((x) => !x.song), yes = r.list.filter((x) => x.answer === 'yes'), no = r.list.filter((x) => x.answer === 'no');
  const group = (list, checked) => html`<form method="post" action="/herd/videos" class="answers"><ul class="entries picks">${list.map((x) => html`<li><input type="checkbox" name="s" value="${x.id}" id="v-${x.id}" ${checked ? raw('checked') : ''} autocomplete="off"><div><label for="v-${x.id}">${tidyTitle(x.title)}</label><span><a href="${videoUrl(x.id)}" target="_blank" rel="noopener noreferrer" aria-label="Watch ${x.title}">Watch</a>${x.posted ? `, posted ${longDate(x.posted)}` : ''}</span><label class="song">Song<input name="t-${x.id}" value="${x.song}" list="known" maxlength="200" autocomplete="off"></label></div></li>`)}</ul>
<div class="confirm"><button class="primary" name="what" value="yes">Confirm checked <span class="count"></span></button><button name="what" value="no">Leave out checked</button><button type="button" class="all" hidden>Uncheck all</button></div></form>`;
  const done = (x) => html`<li>${x.answer === 'yes' ? html`<a href="/songs/${encodeURIComponent(x.key)}">${x.song}</a>` : ''}<span>${tidyTitle(x.title)}</span><form method="post" action="/herd/videos"><button class="link" name="undo" value="${x.id}" aria-label="Undo ${x.title}">Undo</button></form></li>`;
  return layout('Which song is this video?', html`${toClean}<h1>Which song is this video?</h1>${r.done ? html`<div class="bar" role="status"><p>${videoDone(r.done)}</p></div>` : ''}
<p>These are Erik Olsrud’s videos of the sings, from <a href="https://www.youtube.com/@Saltydogshanty" target="_blank" rel="noopener noreferrer">Saltydogshanty on YouTube</a>. Confirm which song each one is, and it’s linked from that song’s page.</p>
<p>${r.on ? 'Everyone can see confirmed recordings.' : 'Only archivists can see them for now.'}</p>${r.admin ? html`<form method="post" action="/herd/videos"><button name="show" value="${r.on ? 'off' : 'on'}">${r.on ? 'Hide them from the public' : 'Show them to everyone'}</button></form>` : ''}
${sure.length ? html`<h2>Very likely (${sure.length})</h2><p>The title matches, and someone by that name is on record singing it. These start checked.</p>${group(sure, true)}` : ''}
${maybe.length ? html`<h2>Probably (${maybe.length})</h2><p>The title matches or is close, but we don’t have that person singing it. The setlists may only have a first name.</p>${group(maybe, false)}` : ''}
${none.length ? html`<h2>No match (${none.length})</h2><details><summary>See them</summary><p>Pick a song if it’s one you sing, or leave it out.</p>${group(none, false)}</details>` : ''}
<datalist id="known">${r.titles.map((t) => html`<option value="${t}"></option>`)}</datalist>
${yes.length ? html`<details class="group"><summary>Confirmed <span>${yes.length}</span></summary><ul class="entries">${yes.map(done)}</ul></details>` : ''}${no.length ? html`<details class="group"><summary>Left out <span>${no.length}</span></summary><ul class="entries">${no.map(done)}</ul></details>` : ''}`, { herder: true, script: '/who.js' });
};
export const roudPage = (r) => layout('What’s its Roud number?', html`${toClean}<h1>What’s its Roud number?</h1>
${r.done ? html`<div class="bar" role="status"><p>${roudDone(r.done)}</p></div>` : ''}
<p>The Roud index gives each traditional song a number, whatever title it goes by. These are guesses from the title alone, so a newer song with the same name can get the wrong number. Nothing here shows on the site until you confirm it.</p>
<p>When a number is listed under other names too, you can pick a better one to lead. The checked names are added when you confirm the song, so searching for any of them leads to it.</p>
${r.ideas.length ? html`<h2>To check (${r.total})</h2>
<form method="post" action="/herd/roud" class="answers"><input type="hidden" name="page" value="${r.page}">
<ul class="entries roud">${r.ideas.map((s) => html`<li><label class="check"><input type="checkbox" name="s" value="${s.key}" autocomplete="off"> <span>${s.title}</span></label>
<span><a href="/songs/${encodeURIComponent(s.key)}">Sung ${s.times === 1 ? 'once' : `${s.times} times`}</a>${s.credits.length ? html`. Credited here to ${s.credits.slice(0, 3).join('; ')}` : ''}</span>
${s.numbers.map((x, i) => html`<span>${s.numbers.length > 1 ? html`<input type="radio" name="n-${s.key}" value="${x.number}" aria-label="Roud ${x.number} for ${s.title}" autocomplete="off" ${i ? '' : raw('checked')}> ` : html`<input type="hidden" name="n-${s.key}" value="${x.number}">`}${roudLink(x.number)}, listed as ${x.listed}</span>${x.names.length ? html`<fieldset class="aka"><legend>Also lead to this song${s.numbers.length > 1 ? `, if it’s Roud ${x.number}` : ''}</legend>${x.names.map((a) => html`<label class="check"><input class="extra" type="checkbox" name="a-${s.key}-${x.number}" value="${a.key}" autocomplete="off" ${a.shared ? '' : raw('checked')}> <span>${a.name}${a.shared ? ' (another song you sing has this name too)' : ''}</span></label>`)}</fieldset>` : ''}`)}
${(() => { const titles = [...new Set([s.title, ...s.numbers.flatMap((x) => [...x.spelled, ...x.names.map((a) => a.name)])])]; return titles.length > 1 ? html`<label class="lead">Lead title <select class="lead" name="l-${s.key}" autocomplete="off">${titles.map((t, i) => html`<option value="${t}">${t}${i ? '' : ' (now)'}</option>`)}</select></label>` : ''; })()}</li>`)}</ul>
<div class="confirm"><button class="primary" name="what" value="yes">Confirm checked <span class="count"></span></button><button name="what" value="none">Checked are wrong</button></div></form>
${r.pages > 1 ? html`<nav class="filter pages" aria-label="Pages">${r.page > 1 ? html`<a href="/herd/roud?page=${r.page - 1}">Previous</a>` : ''}<span>Page ${r.page} of ${r.pages}</span>${r.page < r.pages ? html`<a href="/herd/roud?page=${r.page + 1}">Next</a>` : ''}</nav>` : ''}` : html`<p>Nothing left to check. You can add a number on any song’s page.</p>`}
${r.recent.length ? html`<details><summary>Recent answers</summary><ul class="entries">${r.recent.map((x) => html`<li><a href="/songs/${encodeURIComponent(x.key)}">${x.title}</a><span>${x.number ? `Roud ${x.number}` : 'Suggestions hidden'}, by ${x.who}</span><form method="post" action="/herd/roud"><button class="link" name="undo" value="${x.key}" aria-label="Undo ${x.title}">Undo</button></form></li>`)}</ul></details>` : ''}
<p class="help">Suggestions come from Wikidata and from Wikipedia’s list of folk songs by Roud number.</p>`, { herder: true, script: '/who.js' });

// Working out who a first name is
const WHO_DONE = { undone: 'Taken back.', left: 'Left as it is.', empty: 'Pick a singer first.', none: 'Check at least one first.', 0: 'Nothing changed. Someone may have fixed it already.' };
// "12-3-1" is 12 lines changed, 3 names left as they were and 1 with no name filled in.
const whoDone = (done) => {
  const [n, left = 0, blank = 0] = String(done).split('-').map((x) => Number(x) || 0);
  const said = [n ? `Changed ${plural(n, 'line')}.` : '', left ? `Left ${plural(left, 'name')} as ${left === 1 ? 'it is' : 'they are'}.` : '', blank ? `${blank === 1 ? 'One was' : `${blank} were`} skipped because no name was filled in.` : ''].filter(Boolean);
  return `${said.join(' ') || WHO_DONE[0]}${n || left ? ' You can undo this at the bottom of the page.' : ''}`;
};
export const whoPage = (w) => {
  const keep = html`${w.listId ? html`<input type="hidden" name="onlist" value="${w.listId}">` : ''}${w.name ? html`<input type="hidden" name="onname" value="${w.name}">` : ''}${w.full ? html`<input type="hidden" name="onfull" value="${w.full}">` : ''}${w.page > 1 ? html`<input type="hidden" name="page" value="${w.page}">` : ''}`;
  const at = (page, show) => `/herd/who?${new URLSearchParams([['list', w.listId], ['name', w.name], ['full', w.full], ['page', page], ['show', show]].filter(([, x]) => x))}#look`;
  const night = (n) => html`<a href="/setlists/${n.slug}/${n.date}">${longDate(n.date)}</a> ${place(n.venue)}`, sang = (n) => n.lines.map((l) => l.song || 'Song not filled in').join('; ');
  const sure = [...collect(w.very.map((n) => [`${n.short.toLowerCase()}|${n.offers[0].name}`, `${n.short} is ${n.offers[0].name}`, n]))].sort((a, b) => b.rows.length - a.rows.length);
  const counts = new Map(); for (const n of w.every) if (n.level !== 'none') { const k = n.short.toLowerCase(), e = counts.get(k) ?? { text: n.short, n: 0 }; e.n++; counts.set(k, e); }
  const answer = (a) => html`<li>${a.name ? html`${a.short} is ${a.name}` : html`${a.short}, left as is`}<span>${a.date ? html`<a href="/setlists/${a.slug}/${a.date}">${longDate(a.date)}</a>` : 'Everywhere'}</span><form method="post" action="/herd/who">${keep}<button class="link" name="undo" value="${a.id}" aria-label="Undo ${a.short}${a.name ? ` is ${a.name}` : ''}">Undo</button></form></li>`;
  return layout('Who sang it?', html`${toClean}<h1>Who sang it?</h1>
${w.done !== undefined ? html`<div class="bar" role="status"><p>${WHO_DONE[w.done] ?? whoDone(w.done)}</p></div>` : ''}
<p>Some lists only give a first name. These are guesses, based on what each singer usually sings, and which sings they were at around then. Nothing changes until you say so.</p>
${w.listId ? html`<p>${w.list ? html`Showing ${night(w.list)}.` : 'Nothing left to work out on that night.'} <a href="/herd/who">See every night</a></p>` : w.full ? html`<p>Showing nights that may be ${w.full}. <a href="/herd/who">See every night</a></p>` : html`<form class="search" action="/herd/who"><div class="choices">${pickList('name', 'Listed as', [['', 'Everyone'], ...[...counts].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])).map(([k, e]) => [k, `${e.text} (${e.n})`])], w.name)}<div class="go"><button>Show</button></div></div></form>`}
${sure.length ? html`<h2>Very likely (${w.very.length})</h2><p class="help">When we tested this on nights where the full name is known, guesses this strong were right about 99 times in 100. First names on their own may be harder.</p>
<p>Everything here starts checked. Open a group to see why, and uncheck any night that looks wrong. Confirming covers every group, open or not.</p>
<form method="post" action="/herd/who" id="very" class="answers">${keep}<input type="hidden" name="calls" value="1">
${sure.map((g) => { const name = g.rows[0].offers[0].name; return html`<details class="group" ${w.listId || sure.length === 1 ? raw('open') : ''}><summary>${g.label} <span>${plural(g.rows.length, 'night')}</span></summary>
<ul class="entries picks">${g.rows.map((n) => { const k = w.very.indexOf(n); return html`<li><input type="checkbox" name="u" value="${k}|${n.list}|${n.short}" id="v${k}" checked autocomplete="off"><div><input type="hidden" name="as${k}" value="is ${name}"><label for="v${k}">${sang(n)}</label><span>${night(n)}</span><span>${n.why.join(' ')}</span></div></li>`; })}</ul>
${sure.length > 1 ? html`<div class="actions"><button name="only" value="${g.rows[0].short.toLowerCase()}|${name}">Confirm just this group</button></div>` : ''}</details>`; })}
<div class="confirm"><button class="primary">Confirm checked<span class="count"></span></button><button type="button" class="all" hidden>Uncheck all</button></div></form>` : ''}
<h2 id="look">Your call (${w.looking})</h2>
${w.look.length ? html`<p>Check the ones you’re sure of, then confirm them together. The best guess is picked for you, and picking another name checks that one.</p>
${w.looking > Number(w.sizes[0]) ? html`<nav class="filter" aria-label="How many to show"><span>Show</span>${w.sizes.map((s) => html`<a href="${at('', s)}" ${s === w.show ? raw('aria-current="page"') : ''}>${s === 'all' ? `All ${w.looking}` : s}</a>`)}</nav>` : ''}
<form method="post" action="/herd/who" id="calls" class="answers">${keep}<input type="hidden" name="calls" value="1">
<ul class="entries picks">${w.look.map((n, i) => { const pick = (value, text, on) => html`<label class="pick"><input type="radio" name="as${i}" value="${value}" ${on ? raw('checked') : ''} autocomplete="off"> ${text}</label>`; return html`<li><input type="checkbox" name="u" value="${i}|${n.list}|${n.short}" id="c${i}" data-likely="${n.level === 'likely' ? '1' : ''}" autocomplete="off"><div><label for="c${i}"><strong>${n.short}</strong> sang ${sang(n)}</label><span>${night(n)}</span>
<span>${n.level === 'likely' ? html`<strong>Probably ${n.offers[0].name}.</strong>` : html`<strong>Not sure.</strong>`} ${n.why.join(' ')}</span>
<fieldset class="offers"><legend class="hidden">Who was ${n.short}, ${longDate(n.date)}?</legend>${n.offers.map((x, k) => pick(`is ${x.name}`, x.name, k === 0))}${pick('leave', 'Leave as is', !n.offers.length)}${pick('other', 'Someone else', false)}
<input name="other${i}" class="other" list="people" maxlength="100" autocomplete="off" placeholder="Full name" aria-label="Full name of someone else"></fieldset></div></li>`; })}</ul>
<div class="confirm"><button class="primary">Confirm checked<span class="count"></span></button><button type="button" class="likely" hidden>Check all likely</button></div></form>
<datalist id="people">${w.people.map((p) => html`<option value="${p}"></option>`)}</datalist>
${w.pages > 1 ? html`<nav class="filter pages" aria-label="Pages">${w.page > 1 ? html`<a href="${at(w.page - 1)}">Previous</a>` : ''}<span>Page ${w.page} of ${w.pages}</span>${w.page < w.pages ? html`<a href="${at(w.page + 1)}">Next</a>` : ''}</nav>` : ''}` : html`<p>None here.</p>`}
${w.none.length ? html`<h2>No good guess (${w.none.length})</h2><details><summary>See the names</summary><p>Some of these may be people who go by one name. Say so, and we’ll stop asking.</p><ul class="entries">${[...collect(w.none.map((n) => [n.short.toLowerCase(), n.short, n]))].sort((a, b) => b.rows.length - a.rows.length).map((g) => html`<li><strong>${g.label}</strong><span>${plural(g.rows.length, 'night')}: ${g.rows.slice(0, 5).map((n, i) => html`${i ? ', ' : ''}<a href="/setlists/${n.slug}/${n.date}">${shortDate(n.date)}</a>`)}${g.rows.length > 5 ? ' and more' : ''}</span>
<form method="post" action="/herd/who">${keep}<button class="link" name="always" value="${g.label}" aria-label="${g.label} is the whole name">That’s the whole name</button></form></li>`)}</ul></details>` : ''}
${w.recent.length ? html`<h2>Recent answers</h2><ul class="entries">${w.recent.slice(0, 10).map(answer)}</ul>${w.recent.length > 10 ? html`<details><summary>${plural(w.recent.length - 10, 'earlier answer')}</summary><ul class="entries">${w.recent.slice(10).map(answer)}</ul></details>` : ''}` : ''}`, { herder: true, script: '/who.js' });
};

export const messagePage = (title, text) => layout(title, html`<h1>${title}</h1><p>${text}</p><p><a href="/setlists">See all setlists</a></p>`);

const helperCode = `(${fbHelper})()`, helperLink = `javascript:${encodeURIComponent(`${helperCode};void 0`)}`;
const firstLine = (t) => { const l = t.split('\n').find(Boolean) ?? ''; return l.length > 90 ? `${l.slice(0, 90)}…` : l; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const importPage = (waiting, skipped, result) => {
  return layout('Import', html`<h1>Import old Facebook posts</h1>
${result ? html`<div class="bar" role="status"><p>${result.added || result.had || result.dated || result.missed.length
    ? html`<strong>Found ${plural(result.added, 'new setlist')}.</strong>${result.dated ? ` Added the date to ${plural(result.dated, 'post')} you’d already imported.` : ''}${result.had ? ` ${plural(result.had, 'setlist')} had already been imported.` : ''}${result.skipped ? ` You skipped ${result.skipped === 1 ? 'one' : result.skipped} of those earlier. To use them, open Skipped at the bottom of this page.` : ''}${result.ignored ? ' Other posts and comments were ignored.' : ''}`
    : html`<strong>No setlists found in that text.</strong> Make sure long posts are expanded before you copy.`}</p></div>
${result.missed.length ? html`<details open><summary>${plural(result.missed.length, 'post')} couldn’t be read</summary>${result.missed.map((t) => html`<pre>${t}</pre>`)}</details>` : ''}` : ''}
<details ${result || waiting ? '' : raw('open')}><summary>How to copy from Facebook</summary><ol>
<li>On a computer, drag this to your bookmarks bar: <a class="button" href="${helperLink}">Pub sing helper</a></li>
<li>Open the Facebook group and click the bookmark. A small box appears in the corner. If you added the helper before December 24, 2026 at 10:16 am, delete that bookmark and drag this one instead: it reads more posts’ dates.</li>
<li>Scroll down slowly. The helper opens each long post for you and keeps the ones that look like setlists.</li>
<li>When you reach the end, or every year or so, click <strong>Copy setlists</strong> and paste below.</li></ol>
<p><strong>Quicker: one person at a time.</strong> In the group, click the name of someone who posts setlists to see only their posts, and use the helper there. It keeps what it has found as you go, until the page reloads.</p>
<p>The helper only reads posts you scroll past, and sends nothing anywhere. Facebook’s terms don’t allow automatic collecting without permission, so go at a normal reading pace, a year or so at a time.</p>
<p>If the box says some setlists have no dates, or you scrolled too fast, print the page to a PDF and choose it below. That fills the gaps. One person’s page prints with its right-hand side cut off, so any shortened lines are marked for you to check.</p>
<p>You can also do it by hand: click <strong>See more</strong> on a post, copy it, and paste it with the date on its own line above. Pasting the same post twice is fine.</p>
<details><summary>If the bookmark does nothing</summary><p>Facebook may block it. Open the browser’s console on the Facebook page, paste this, and press Enter.</p><label for="helper">Helper code</label><textarea id="helper" rows="4" readonly onclick="this.select()">${helperCode}</textarea></details></details>
<label for="pdf">PDF of the Facebook page</label><input id="pdf" type="file" accept="application/pdf,.pdf" aria-describedby="pdf-help">
<p id="pdf-help" class="help">The PDF stays on your computer. Only its text is sent, and only the setlists are kept.</p><p id="pdf-state" role="status"></p>
<form method="post" action="/herd/import" id="import"><details open><summary>Or paste copied text</summary><label for="page">Copied text</label><textarea id="page" name="page" rows="8"></textarea>
<div class="actions"><button class="primary">Find setlists</button></div></details></form>
${waiting ? html`<p><a class="button ${result ? 'primary' : ''}" href="/herd/drafts">Go to Drafts</a> ${waiting === 1 ? 'One imported setlist is' : `${waiting} imported setlists are`} waiting there.</p>` : ''}
${skipped.length ? html`<details><summary>Skipped (${skipped.length})</summary><form method="post" action="/herd/import/restore"><button>Bring all back</button></form><ul class="entries">${skipped.map((p) => html`<li>${firstLine(p.text)} <form method="post" action="/herd/import/${p.id}/restore"><button class="link">Bring back</button></form></li>`)}</ul></details>` : ''}`, { herder: true, script: '/import-pdf.js' });
};
const DRAFTS_DONE = (d = '') => { const n = Number(d.replace(/\D/g, '')); return d.startsWith('published') ? (n ? `Published ${plural(n, 'setlist')}.` : 'Nothing was ticked, so nothing was published.') : d.startsWith('made') ? `Made ${plural(n, 'draft')}.` : d === 'skipped' ? 'Skipped. You can bring it back from Import.' : ''; };
export const draftsPage = ({ drafts, posts, lists, done, archivist }) => {
  const ready = posts.filter((p) => !p.problems.length), check = posts.filter((p) => p.problems.length), ok = drafts.filter((l) => !l.missing), said = DRAFTS_DONE(done);
  return layout('Drafts', html`<h1>Drafts</h1>
${said ? html`<div class="bar" role="status"><p>${said}</p></div>` : ''}
<p>Only songherders can see anything here until it’s published.${lists ? html` People have also <a href="/herd/submissions">sent in ${plural(lists, 'setlist')}</a>.` : ''}</p>
<h2 id="drafts">Drafts (${drafts.length})</h2>
${drafts.length && !archivist ? html`<ul class="entries">${drafts.map((l) => html`<li><a href="/setlists/${l.slug}/${l.date}">${longDate(l.date)}</a><span>${l.venue}, ${plural(l.songs, 'song')}.${l.missing ? ` ${l.missing}` : ''}${l.note ? ` ${l.note}` : ''}</span></li>`)}</ul><p class="help">Open a draft to finish or publish it.</p>` : drafts.length ? html`<form method="post" action="/herd/drafts" onsubmit="return confirm('Publish the ticked setlists on the website?')"><ul class="entries ticks">${drafts.map((l) => html`<li><input type="checkbox" name="id" value="${l.id}" id="d${l.id}" autocomplete="off" ${l.missing ? raw('disabled') : ''} aria-describedby="n${l.id}"><label for="d${l.id}">${longDate(l.date)}<span id="n${l.id}">${l.venue}, ${plural(l.songs, 'song')}.${l.missing ? ` ${l.missing}` : ''}${l.note ? ` ${l.note}` : ''}</span></label><a href="/setlists/${l.slug}/${l.date}" aria-label="Open ${longDate(l.date)}">Open</a></li>`)}</ul>
${ok.length ? html`<button class="primary">Publish ticked</button>` : ''}</form>` : html`<p>None right now.</p>`}
${archivist ? html`<h2 id="look">Needs a look (${check.length})</h2>
${check.length ? html`<p>Imported posts that need a date, a sing or a check before they can be drafts.</p><ul class="entries">${check.map((p) => html`<li><a href="/herd/import/${p.id}">${p.date ? longDate(p.date) : firstLine(p.text)}</a><span>${p.sing ? `${p.sing.venue}, ` : ''}${plural(p.rows.length, 'song')}</span><span>${p.problems.join(' ').replace('No date found. Set it below.', 'No date found.')}</span></li>`)}</ul>` : html`<p>Nothing to check.</p>`}
${ready.length ? html`<h2>Ready to be drafts (${ready.length})</h2><ul class="entries">${ready.map((p) => html`<li><a href="/herd/import/${p.id}">${longDate(p.date)}</a><span>${p.sing.venue}, ${plural(p.rows.length, 'song')}</span></li>`)}</ul>
<form method="post" action="/herd/import/ready"><button class="primary">Make ${plural(ready.length, 'draft')}</button></form>` : ''}
<p><a href="/herd/import">Import more from Facebook</a></p>` : ''}`, { herder: true });
};
export const wordsPage = (s, f = {}) => layout(`Words to ${s.title}`, html`<p class="when"><a href="/songs/${encodeURIComponent(s.key)}">Back to the song</a></p><h1>Words to “${s.title}”</h1>
${f.error ? html`<p class="error" role="alert">${f.error}</p>` : ''}
${s.writers.length || s.now ? html`<p>${s.writers.length ? `By ${s.writers.join(' and ')}. Everyone will be able to read these on the song’s page.` : 'Everyone can read these on the song’s page. Only add verses that are old enough to be out of copyright.'}</p>
<form method="post" class="fix"><label for="words">Words</label><textarea id="words" name="words" rows="18" required maxlength="20000">${f.words ?? s.now?.words ?? ''}</textarea>
<label for="about">Note under the words</label><input id="about" name="about" maxlength="300" autocomplete="off" value="${f.about ?? s.now?.about ?? `Words by ${s.writers.join(' and ')}, shared with permission.`}">
${s.writers.length ? html`<label class="check"><input type="checkbox" name="ok" value="1" autocomplete="off" required> The writer said it’s OK to put these here</label>` : html`<p class="help">A web address in the note shows as “See the source”.</p>`}
<div class="actions"><button class="primary">Save the words</button></div></form>` : html`<p>Words can be added for songs by people who sing here. This song’s credit doesn’t name one yet, so add the writer’s full name to the credit on a setlist first.</p>`}
${s.now ? html`<form method="post" onsubmit="return confirm('Take these words down?')"><button class="link" name="what" value="remove">Take the words down</button></form>` : ''}`, { herder: true });
export const importPostPage = (p, sings, error) => layout('Check post', html`<p class="when"><a href="/herd/drafts">Back to drafts</a></p>
<h1>${p.date ? longDate(p.date) : 'Undated post'}</h1>
${error ? html`<p class="error" role="alert">${error === 'taken' ? 'There’s already a setlist for that sing on that date.' : 'Pick a sing and a date.'}</p>` : ''}
${p.problems.length ? html`<ul>${p.problems.map((x) => html`<li>${x}</li>`)}</ul>` : ''}${p.notes.map((x) => html`<p class="help">${x}</p>`)}
${p.existing ? html`<p><a href="/herd/edit/${p.existing.id}" target="_blank">Open the existing setlist</a>. ${p.extra.length ? html`Only in this post: ${p.extra.map((r) => r.song).join('; ')}.` : 'It already has every song in this post, so you can skip this one.'}</p>
${p.extra.length ? html`<form method="post" action="/herd/import/${p.id}/replace" onsubmit="return confirm('Replace the songs in the existing setlist? If it’s published, the website changes right away.')"><button class="primary">Update it to these ${p.rows.length} songs</button></form>` : ''}` : ''}
<form method="post" action="/herd/import/${p.id}/draft"><div class="pair"><div><label for="sing">Sing</label><select id="sing" name="sing" required><option value="">Pick one</option>
${sings.map((s) => html`<option value="${s.slug}" ${p.sing?.slug === s.slug ? raw('selected') : ''}>${s.name}, ${s.venue}</option>`)}</select></div>
<div><label for="date">Date of the sing</label><input id="date" name="date" type="date" required value="${p.date}"></div></div>
<label class="check"><input type="checkbox" name="swap" value="yes" ${p.looksSwapped ? raw('checked') : ''}> This post lists the song first, then the singer</label>
<div class="actions"><button class="primary">Make draft and edit</button><button formaction="/herd/import/${p.id}/skip" formnovalidate>Skip this post</button></div></form>
<h2>What was read</h2>
${p.intro ? html`<p class="intro">${p.intro}</p>` : ''}
<ol class="setlist">${p.rows.map((r) => html`${r.after_break ? html`<li class="pause">${PAUSE_NAMES[r.after_break]}</li>` : ''}<li><span class="song">${r.song}</span><span class="singer">${r.singer}</span>${r.credit ? html`<span class="credit">${r.credit}</span>` : ''}</li>`)}</ol>
<h2>Original post</h2><pre>${p.text}</pre>`, { herder: true });
