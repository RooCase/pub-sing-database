import test from 'node:test';
import assert from 'node:assert/strict';
import { splitPage, readPost, singDate, readStamp, nthMonday, assess, nearMiss } from '../src/import.js';
import { pdfLines, clean } from '../public/pdf-text.js';
import { splitCredit } from '../public/setlist-text.js';
import { LIST, INTRO } from './example-list.js';

const T = '2026-12-23';
const PAGE = `Facebook
Merlins Rest Pub Sings (also Wabun)
Public group
·
1.2K members
Doug McNabb
  · Yesterday at 12:53 AM  ·
Shared with Public group
${INTRO}

Who sang what was as follows:

${LIST}
All reactions:
42You, Karen Clay and 40 others
6 comments
Like
Comment
Share
View more comments
Karen Clay
So fun - what a night!
1d
Like
Reply
Write a public comment…
Merlins Rest Pub Sings (also Wabun)
Pat O'Neil · March 19, 2018 at 10:43 PM · 
Great sing tonight—thanks all! Next month is April 16, 2018.
1. Ann Lee - Haul Away Joe (trad.)
2. Bo Diaz - Leave Her, Johnny
break
3. Cy Young - Rolling Home
4. Di Moe & Ann Lee - Pleasant and Delightful
See you next time
Like
Comment
Share
Pat O'Neil
July 24, 2017
Lovely night at Wabun Park.
Rolling Home - Cy Young
Haul Away Joe (trad.) - Ann Lee
Sally Brown - Bo Diaz
Bright Morning Star - Di Moe
Like
Someone Else
June 1, 2019
Parking tips: use the back lot.
Like`;

test('reads Facebook dates', () => {
  assert.equal(readStamp('December 22, 2025 at 12:53 AM', T), '2025-12-22T00:53');
  assert.equal(readStamp('Monday, March 19, 2018 at 10:43 PM', T), '2018-03-19T22:43');
  assert.equal(readStamp('December 30', T), '2025-12-30');
  assert.equal(readStamp('3/19/18', T), '2018-03-19');
  assert.equal(readStamp('Yesterday at 12:53 AM', T), '2026-12-22T00:53');
  assert.equal(readStamp('February 31, 2020', T), '');
  assert.equal(readStamp('May the road rise', T), '');
});
test('finds the right Monday', () => {
  assert.equal(singDate('2026-12-22T00:53', ''), '2026-12-21');
  assert.equal(singDate('2018-03-19T22:43', 'Next month is April 16, 2018.'), '2018-03-19');
  assert.equal(singDate('2018-03-19T10:00', ''), '2018-03-12');
  assert.equal(singDate('2018-03-25', 'Setlist for 3/12/18'), '2018-03-12');
  assert.equal(singDate('', ''), '');
  assert.equal(nthMonday('2026-12-21'), 3); assert.equal(nthMonday('2026-12-22'), 0);
});
test('pulls posts out of a copied page', () => {
  const posts = splitPage(PAGE, T), lists = posts.filter((p) => readPost(p.text));
  assert.deepEqual(lists.map((p) => p.posted), ['2026-12-22T00:53', '2018-03-19T22:43', '2017-07-24']);
  const [doug, pat] = lists.map((p) => readPost(p.text));
  assert.equal(doug.intro, INTRO);
  assert.equal(doug.build(false).length, 18);
  assert.equal(doug.alone.length, 0);
  assert.match(pat.intro, /^Great sing tonight/);
  assert.deepEqual(pat.alone, []);
  assert.deepEqual(pat.after, ['See you next time']);
  assert.equal(pat.build(false)[3].singer, 'Di Moe & Ann Lee');
});
const SINGS = [['west-end', 1], ['dubliner', 2], ['merlins', 3], ['wabun', 4], ['merlins-fourth', 0], ['merlins-special', 0], ['folk-club', 0], ['online', 0]].map(([slug, n], i) => ({ id: i + 1, slug, nth_monday: n, venue: slug, name: slug, past: n ? 0 : 1 }));
test('flags what a person should check', () => {
  const posts = splitPage(PAGE, T).filter((p) => readPost(p.text)).map((p, id) => ({ ...p, id }));
  const ctx = { sings: SINGS, setlists: [], singers: ['Ann Lee', 'Bo Diaz', 'Cy Young'] };
  const [doug, pat, wabun] = assess(posts, ctx);
  assert.deepEqual(doug.problems, []); assert.equal(doug.sing.slug, 'merlins');
  assert.equal(pat.date, '2018-03-19'); assert.match(pat.problems.join(), /not clear which sing/);
  assert.equal(wabun.sing.slug, 'wabun'); assert.equal(wabun.looksSwapped, true);
  assert.deepEqual(wabun.rows[1], { singer: 'Ann Lee', song: 'Haul Away Joe', credit: 'trad.' });
  assert.match(assess([posts[0]], { ...ctx, setlists: [{ id: 9, sing_id: 3, date: '2026-12-21' }] })[0].problems.join(), /already a setlist/);
  assert.match(assess([posts[0], { ...posts[0], id: 7 }], ctx)[1].problems.join(), /same night/);
  assert.match(assess([{ ...posts[0], posted: '' }], ctx)[0].problems.join(), /No date/);
  assert.match(assess([{ ...posts[0], posted: '2022-03-08' }], ctx)[0].problems.join(), /wasn’t its usual Monday/);
  assert.match(assess([{ ...posts[0], text: posts[0].text.replace(/Merlin/g, 'Pub'), posted: '2022-03-08' }], ctx)[0].problems.join(), /not clear which sing/);
});
test('ignores chat and reads colon lists', () => {
  assert.equal(readPost('Hello - all\nSee you soon\nBring a friend - or two'), null);
  assert.equal(readPost('Ann Lee: One\nBo Diaz: Two\nCy: Three\nDi: Four (trad.)').build(false)[3].credit, 'trad.');
  assert.equal(readPost('A B - One\nC D - Two\nE F - Three\nG H - Four\n… See more').cutOff, true);
});
test('leaves announcements and lost-and-found alone', () => {
  for (const t of ['Sing tonight!\nWhere: Merlin’s Rest\nWhen: 7 pm\nCost: free\nParking: out back\nTheme: spring',
    'Our schedule:\n1st Monday - The Local\n2nd Monday - The Dubliner\n3rd Monday - Merlin’s\n4th Monday - Wabun\nEvery week - fun',
    'Lost: one blue scarf\nFound: a hat - see the bar', 'March 5 - Dubliner\nApril 2 - Dubliner\nMay 7 - Dubliner\nJune 4 - Dubliner']) {
    assert.equal(readPost(t), null, t); assert.equal(nearMiss(t), false, t);
  }
  assert.equal(nearMiss('Who sang what:\nAnn – One\n… See more'), true);
});
test('learns regulars from other posts to spot swapped lists', () => {
  const people = ['Ann Lee', 'Bo Diaz', 'Cy Young', 'Di Moe'];
  const normal = [1, 2, 3].map((n) => ({ id: n, posted: `2018-0${n}-20`, text: people.map((p, i) => `${p} - Song ${n}${i} (trad.)`).join('\n') }));
  const out = assess([...normal, { id: 4, posted: '2018-05-22', text: people.map((p, i) => `Tune ${i} - ${p}`).join('\n') }], { sings: [], setlists: [], singers: [] });
  assert.deepEqual(out.map((p) => p.looksSwapped), [false, false, false, true]);
});

// Shapes below come from real posts in the groups.
test('reads the dashes people really type', () => {
  const r = readPost(`What was sung:
Bold Riley-O - Bonnie-Jean MacRae
Log Driver's Waltz (Wade Hemsworth)- Trent
Old Rosin the Beau- Robert Lenox
All the Good Times (are past and gone)- Nat Cole
Drive Dull Care Away - collected PEI- Althea Wilmott
This World Is Not My Home (Albert E. Brumley) - Lynn Denham
BREAK
Waiting at the Church (1907)- Steven J Levitt
Legend (Marching Inland) (Tom Lewis) - Peter Wesley
Goodnight, Irene See less`, new Set(['nat cole', 'robert lenox']));
  assert.equal(r.looksSwapped, true); assert.equal(r.sure, true);
  const rows = r.build(true).map((x) => `${x.singer}|${x.song}|${x.credit}`);
  assert.deepEqual(rows, ['Bonnie-Jean MacRae|Bold Riley-O|', "Trent|Log Driver's Waltz|Wade Hemsworth", 'Robert Lenox|Old Rosin the Beau|', 'Nat Cole|All the Good Times (are past and gone)|',
    'Althea Wilmott|Drive Dull Care Away - collected PEI|', 'Lynn Denham|This World Is Not My Home|Albert E. Brumley', 'Steven J Levitt|Waiting at the Church (1907)|', 'Peter Wesley|Legend (Marching Inland)|Tom Lewis', '|Goodnight, Irene|']);
  const d = readPost(`Who sang what was as follows -- and please correct any I got wrong:
Nick  --Drunken Sailor (trad.)
Mattie Rynkowicz.-- The Fairy Tithe (Jules Peiperl)
[Didn't get name of singer] – Shamrock Shore
Steven J Levitt/closer  – Goodnight, Irene (trad.)
Thanks, folks! Corrections, complaints - tell me! See less`).build(false);
  assert.deepEqual(d.map((x) => `${x.singer}|${x.song}`), ['Nick|Drunken Sailor', 'Mattie Rynkowicz|The Fairy Tithe', '|Shamrock Shore', 'Steven J Levitt|Goodnight, Irene']);
  assert.deepEqual(splitCredit('A (French trad.).'), ['A', 'French trad.']);
});
test('guesses names when nothing separates them', () => {
  const r = readPost('Thanks for coming! Here is a list of what was sung:\nWallis Hinde Row the old chariot along\nLori Peace\nLynn ???\nBreak\nAnna + Christine The beer song\nDoug + Keith Way down the road', new Set(['wallis hinde']));
  assert.equal(r, null); // Five songs aren't enough to be sure it's a list.
  const s = readPost('Thanks for coming! Here is a list of what was sung:\nWallis Hinde Row the old chariot along\nLori Peace\nLynn ???\nBreak\nAnna + Christine The beer song\nDoug + Keith Way down the road\nDoug when this war is over\nCara Bay of S', new Set(['wallis hinde']));
  assert.equal(s.guessed, true); assert.equal(s.intro, 'Thanks for coming!');
  assert.deepEqual(s.build().map((x) => `${x.singer}|${x.song}`).slice(0, 4), ['Wallis Hinde|Row the old chariot along', 'Lori|Peace', 'Lynn|Song not noted', 'Anna + Christine|The beer song']);
});
test('finds dates in the words of a post', () => {
  assert.equal(singDate('', 'at Merlins Rest Pub, Monday May 18:', T), '2026-05-18');
  assert.equal(singDate('', "last night's Merlins Rest Pub Sing, August 2026.", T), '2026-08-17');
  assert.equal(singDate('2026-07-12', 'a quiet evening at Wabun Picnic Area, Mon July 6, 2026:'), '2026-07-06');
  assert.equal(singDate('2026-04-09', 'Songs that were sung on 4/6'), '2026-04-06');
  assert.equal(singDate('', 'nice songs at Wabun yesterday', T), '');
});
test('puts printed pages back together', () => {
  const line = (y, text, w = text.length * 5) => ({ x: 40, y, w, h: 10, text });
  const pages = [[line(100, 'Ann – A Very Long Song Name That Runs On (Words: Someone; Music:', 500), { x: 595, y: 100, w: 5, h: 10, text: '4' }, line(114, 'Another)'), line(133, 'Bo – Two', 498), line(152, 'Cy – Three')], [line(20, 'Cy Th e'), line(39, 'Di – Donʼt')]];
  assert.equal(pdfLines(pages), 'Ann – A Very Long Song Name That Runs On (Words: Someone; Music: Another)\nBo – Two\nCy – Three\nDi – Don’t');
});
test('reads song-first lists with colons', () => {
  const r = readPost('It was a lovely evening at the Local!\nChicken on a Raft (Cyril Tawney): Nat Cole\nSnoopy vs. the Red Baron (The Royal Guardsmen): Erik Olstad\nThe King (Words: Someone; Music: trad.): Ann Lee\nOne More Pull: Bo Diaz\nSaucy Anna: Cy Young', new Set(['nat cole', 'ann lee']));
  assert.equal(r.looksSwapped, true);
  assert.deepEqual(r.build(true).slice(0, 3).map((x) => `${x.singer}|${x.song}|${x.credit}`), ['Nat Cole|Chicken on a Raft|Cyril Tawney', 'Erik Olstad|Snoopy vs. the Red Baron|The Royal Guardsmen', 'Ann Lee|The King|Words: Someone; Music: trad.']);
});

test('knows where each sing met over the years', () => {
  const list = '\nHaul Away - Nat Cole\nRolling Home - Ann Lee\nLowlands (trad.) - Bo Diaz\nSally Brown - Cy Young\nThe Mermaid (trad.) - Di Moe';
  const read = (posted, intro) => { const [p] = assess([{ id: 1, posted, text: intro + list }], { sings: SINGS, setlists: [], singers: ['Nat Cole', 'Ann Lee', 'Bo Diaz'], today: T }); return [p.date, p.sing?.slug, p.problems.length]; };
  assert.deepEqual(read('2016-02-23', 'What was sung, Mon Feb 22:'), ['2016-02-22', 'merlins-fourth', 0]);
  assert.deepEqual(read('2017-10-23', 'Lovely. What was sung:'), ['2017-10-23', 'merlins-fourth', 0]);
  assert.deepEqual(read('2019-03-03', 'Thanks to all for the Songs of Love sing this afternoon. What was sung:'), ['2019-03-03', 'merlins-special', 0]);
  assert.deepEqual(read('2020-04-20', 'What was sung, April 20, 2020:'), ['2020-04-20', 'online', 0]);
  assert.deepEqual(read('2021-12-06', 'What was sung, Zoom sing December 6, 2021:'), ['2021-12-06', 'online', 0]);
  assert.deepEqual(read('2021-07-26', 'What was sung, July 26, 2021, at Wabun Picnic Area:'), ['2021-07-26', 'wabun', 0]);
  assert.deepEqual(read('2023-06-25', 'Thanks to all who came last Sunday to Merlins. What was sung:'), ['2023-06-18', 'merlins-special', 0]);
  assert.deepEqual(read('2015-03-10', 'What was sung at the Dubliner:'), ['2015-03-09', 'dubliner', 0]);
  assert.deepEqual(read('2024-06-18', 'What was sung, Tuesday June 18, 2024:'), ['2024-06-17', 'merlins', 1]);
  assert.deepEqual(read('2022-02-07', 'A lovely night indoors (we may try Wabun). What was sung:'), ['2022-02-07', 'wabun', 1]);
  assert.equal(read('2025-07-03', "On July 28, we're going to begin by singing an album. What was sung so far:")[2] > 0, true);
});
test('reads comma lists, headings and stray separators', () => {
  const known = new Set(['nat cole', 'steven j levitt', 'john cavendish', 'carol bucher', 'doug mcnabb', 'ann lee']);
  const r = readPost(`What was sung, February 26, 2018:
Santa Fe Trail, Nat Cole
Ring the Bell, Watchman, Steven J Levitt
Leave Her, Johnny, John Cavendish
Twa Corbies, Carol Bucher, Doug McNabb
FIRST HALF: FERMENTATION
Larimer Street - Ann Lee
Good Old Way (trad.), Olivia
OVERTIME
BONUS: Bright Morning Star(s), Nat Cole
Goodnight Irene, assembled masses See less`, known);
  assert.deepEqual(r.build(r.looksSwapped).map((x) => `${x.singer}|${x.song}`), ['Nat Cole|Santa Fe Trail', 'Steven J Levitt|Ring the Bell, Watchman', 'John Cavendish|Leave Her, Johnny', 'Carol Bucher, Doug McNabb|Twa Corbies',
    'Ann Lee|Larimer Street', 'Olivia|Good Old Way', 'Nat Cole|Bright Morning Star(s)', 'Everyone|Goodnight Irene']);
  assert.equal(r.sure, true); assert.equal(r.guessed, false);
  const d = readPost('What was sung:\nHaul Away - Nat Cole\nRolling Home - Ann Lee\nSally Brown - Carol Bucher\nOh Good Ale  Doug McNabb\nSweet Minerva (Hissyfits) = Carol Bucher, Doug McNabb\nThe King - Nat Cole', known);
  assert.deepEqual(d.build(true).slice(3, 5).map((x) => `${x.singer}|${x.song}|${x.credit}`), ['Doug McNabb|Oh Good Ale|', 'Carol Bucher, Doug McNabb|Sweet Minerva|Hissyfits']);
  assert.deepEqual(d.alone, []);
});
test('gives a featured singer their whole set', () => {
  const r = readPost(`What was sung, Merlins Rest Folk Club, May 11, 2017:
Miners Life, Nat Cole
Ring the Bell, Watchman, Steven J Levitt
Theodore Hodder (w/ Jim Leeson):
Dogs had a Party
Deep the Water
Eat Bertha’s Mussels
BREAK
Pair of Geese - Ann Lee
Chris Bracken:
May Song - Dave Webber
A Little Bit of Whiskey - from Greg Clarke
Seconds Warning See less`, new Set(['nat cole', 'steven j levitt', 'ann lee']));
  assert.deepEqual(r.build(r.looksSwapped).map((x) => `${x.singer}|${x.song}|${x.credit}`), ['Nat Cole|Miners Life|', 'Steven J Levitt|Ring the Bell, Watchman|', 'Theodore Hodder and Jim Leeson|Dogs had a Party|', 'Theodore Hodder and Jim Leeson|Deep the Water|',
    'Theodore Hodder and Jim Leeson|Eat Bertha’s Mussels|', 'Ann Lee|Pair of Geese|', 'Chris Bracken|May Song|Dave Webber', 'Chris Bracken|A Little Bit of Whiskey|Greg Clarke', 'Chris Bracken|Seconds Warning|']);
});
test('marks lines a printed page cut off, and fills in the only name that fits', () => {
  const it = (x, y, text, w = text.length * 4) => ({ x, y, w, h: 8, text }), song = (y, t, w) => it(264, y, t, w);
  const pages = [[it(30, 10, 'Someone else reacted'), song(10, 'Group posts'), song(20, 'View profile'), it(410, 30, 'Scroll down slowly. 227 posts seen, 90'), song(40, 'What was sung, May 18, 2026:'), song(50, 'Haul Away - Nat Cole'), song(60, 'A Long Song (Someone Quite Long) - Steven J Lev', 314),
    song(70, 'Another Long Song (Somebody) - Zebedee Qu', 316), song(80, 'Rolling Home - Ann Lee'), song(90, 'Sally Brown - Ann Lee')]];
  const text = pdfLines(...clean(pages));
  assert.doesNotMatch(text, /reacted|Scroll/);
  const [p] = assess([{ id: 1, posted: '2026-05-19', text: text.slice(text.indexOf('What')) }], { sings: SINGS, setlists: [], singers: ['Nat Cole', 'Steven J Levitt', 'Ann Lee'], today: T });
  assert.deepEqual(p.rows.map((r) => r.singer), ['Nat Cole', 'Steven J Levitt', 'Zebedee Qu…', 'Ann Lee', 'Ann Lee']);
  assert.match(p.problems.join(), /2 lines were cut off/);
});
