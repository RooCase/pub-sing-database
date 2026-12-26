import { addLine, LINES } from './lines.js';
import { archivist } from './as-archivist.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { addToFamily, joinNames, leadName, leadWith, leaveFamily, relate, linked, mainKey, relatives, splitName } from '../src/links.js';
import { rename } from '../src/tidy.js';
import { songKey } from '../src/text.js';
import app from '../src/index.js';

const H = 'https://x.test';
function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A', '2020-01-06', 'a', 1, 'published'), (2, 'B', '2021-01-04', 'b', 1, 'published'), (3, 'C', '2022-01-03', 'c', 1, 'published')");
  [[1, 0, 'Two Sisters'], [1, 1, 'Adieu Adieu'], [2, 0, 'Adieu Adieu'], [2, 1, 'Cruel Sister'], [3, 0, 'Flash Lad'], [3, 1, 'Lone Song']].forEach(([l, p, s]) => addLine(raw, l, p, 'Ann Smith', s));
  const slug = raw.prepare('SELECT slug FROM sings WHERE id = 1').get().slug; raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'p', SESSION_SECRET: 'secret-secret-secret' };
  return { db, env, slug, q: async (s) => (await db.prepare(s).all()).results, get: (p) => app.request(H + p, {}, env), text: async (p) => (await (await app.request(H + p, {}, env)).text()).replace(/\s+/g, ' ') };
}

test('two names share one page and count, and setlists keep the title sung', async () => {
  const { db, slug, q, get, text } = setup(), before = JSON.stringify(await q(LINES));
  assert.ok(await joinNames(db, 'Flash Lad', 'Adieu Adieu')); assert.equal(await joinNames(db, 'Adieu Adieu', 'Flash Lad'), false); assert.equal(await joinNames(db, 'Adieu Adieu', 'Nope'), false);
  assert.equal((await get('/songs/flash-lad')).headers.get('location'), '/songs/adieu-adieu');
  const page = await text('/songs/adieu-adieu'); assert.match(page, /<h1>Adieu Adieu<\/h1>/); assert.match(page, /Also sung as “Flash Lad”/); assert.match(page, /, as “Flash Lad”/);
  assert.match(await text('/songs?q=flash'), /Adieu Adieu<\/a>.{0,60}Sung 3 times/); assert.match(await text(`/setlists/${slug}/2022-01-03`), /href="\/songs\/adieu-adieu">Flash Lad/);
  assert.equal((await text(`/setlists/${slug}/2022-01-03`)).match(/First on record/g).length, 1);
  assert.equal(JSON.stringify(await q(LINES)), before);
  await splitName(db, 'flash-lad'); assert.equal((await get('/songs/flash-lad')).status, 200);
});
test('a family links pages without mixing counts', async () => {
  const { db, text } = setup(); assert.equal(await addToFamily(db, 'Two Sisters ballads', ['Two Sisters', 'cruel sister', 'Nope']), 2);
  assert.match(await text('/songs/two-sisters'), /Related songs.*Two Sisters ballads.*Cruel Sister<\/a> <span>1 time/); assert.deepEqual(await relatives(db, 'lone-song'), []);
  const { families } = await linked(db); await leaveFamily(db, families[0].id, 'two-sisters'); assert.equal((await linked(db)).families.length, 0);
});
test('joins chain together, and follow a rename', async () => {
  const { db } = setup(); await joinNames(db, 'Adieu Adieu', 'Flash Lad'); await joinNames(db, 'Flash Lad', 'Lone Song'); assert.equal(await mainKey(db, 'lone-song'), 'adieu-adieu');
  await rename(db, 'song', 'Adieu Adieu', 'Adieu, My Lads'); assert.equal(await mainKey(db, 'flash-lad'), songKey('Adieu, My Lads'));
  await rename(db, 'song', 'Flash Lad', 'Adieu, My Lads'); assert.deepEqual((await linked(db)).names.map((n) => n.song_key), ['lone-song']);
});
test('one list holds close spellings and noticed pairs, each once, and settles them', async () => {
  const { db, env } = setup(); let cookie = '';
  const go = async (p, body) => { const r = await app.request(H + p, { method: body ? 'POST' : 'GET', headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1' }, ...(body && { body: new URLSearchParams(body) }) }, env); return { r, to: r.headers.get('location'), text: (await r.text()).replace(/\s+/g, ' ') }; };
  assert.match((await go('/herd/tidy')).to, /login/); cookie = (await go('/login', await archivist(db))).r.headers.get('set-cookie').split(';')[0];
  addLine(db, 3, 2, 'Ann Smith', 'Two Sister'); await db.prepare('UPDATE setlists SET version = version + 1').run();
  await db.prepare("INSERT INTO link_ideas (a, b, family, why) VALUES ('Two Sisters', 'Cruel Sister', 'Sisters', 'One ballad.'), ('Two Sister', 'Two Sisters', '', 'Noticed too.'), ('Gone Song', 'Lone Song', '', 'Stale.'), ('Adieu Adieu', 'Flash Lad', '', 'Probably one song under two names.')").run();
  const page = async () => (await go('/herd/tidy')).text, cards = (html) => [...html.matchAll(/name="a" value="([^"]*)"><input type="hidden" name="b" value="([^"]*)"><input type="hidden" name="from" value="list">(?!<input type="hidden" name="keep")/g)].map((m) => [m[1], m[2]].sort().join(' / '));
  const first = await page(); assert.match(first, /<h1>Same song\?<\/h1>.*class="pair-count">3 pairs</); assert.deepEqual(cards(first).sort(), ['Adieu Adieu / Flash Lad', 'Cruel Sister / Two Sisters', 'Two Sister / Two Sisters']); assert.match(first, /Noticed too\./); assert.doesNotMatch(first, /Stale/);
  const pair = (a, b, more) => go('/herd/match', { kind: 'song', a, b, from: 'list', ...more });
  assert.match((await pair('Two Sisters', 'Cruel Sister', { what: 'related', family: 'Sisters' })).to, /done=linked/); assert.equal((await relatives(db, 'two-sisters'))[0].name, 'Sisters');
  assert.match((await pair('Adieu Adieu', 'Flash Lad', { what: 'names' })).to, /done=linked/); assert.equal(await mainKey(db, 'flash-lad'), 'adieu-adieu'); assert.match((await pair('Two Sisters', 'Two Sister', { what: 'different' })).to, /done=apart/);
  const last = await page(); assert.match(last, /None waiting/); assert.match(last, /Already linked.*Songs with more than one name.*Flash Lad.*Sisters <span>2 related songs/);
  assert.match((await go('/herd/links/undo', { key: 'flash-lad', title: 'Flash Lad' })).to, /tidy\?kind=song&done=unlinked/); assert.equal(await mainKey(db, 'flash-lad'), 'flash-lad');
  assert.equal((await go('/herd/links')).to, '/herd/tidy'); assert.equal((await go('/herd/links?song=Lone%20Song')).to, '/herd/tidy?song=Lone%20Song#link'); assert.match((await go('/herd/tidy?song=Lone%20Song')).text, /id="link" open >.*name="a" list="known"[^>]*value="Lone Song"/);
  assert.match((await go('/herd/links', { a: 'Lone Song', b: 'Nope', kind: 'same' })).to, /tidy\?kind=song&done=unknown/); assert.doesNotMatch((await go('/herd/tidy?kind=singer')).text, /Link two songs|Already linked/);
});

const herder = async (x) => {
  let cookie = ''; const go = async (p, body) => { const r = await app.request(H + p, { method: body ? 'POST' : 'GET', headers: { cookie, origin: H, 'cf-connecting-ip': '1.1.1.1' }, ...(body && { body: new URLSearchParams(body) }) }, x.env); return { r, to: r.headers.get('location'), text: (await r.text()).replace(/\s+/g, ' ') }; };
  cookie = (await go('/login', await archivist(x.db))).r.headers.get('set-cookie').split(';')[0]; return go;
};
test('the lead title is the one chosen, even if it is sung less, and can be changed', async () => {
  const x = setup(), { db, text } = x, go = await herder(x), before = JSON.stringify(await x.q(LINES));
  assert.match((await go('/herd/match', { kind: 'song', a: 'Adieu Adieu', b: 'Flash Lad', from: 'list', tie: 'names:b' })).to, /done=linked/);
  assert.equal(await mainKey(db, 'adieu-adieu'), 'flash-lad'); assert.match(await text('/songs/flash-lad'), /<h1>Flash Lad<\/h1>.*Also sung as “Adieu Adieu”/); assert.match(await text('/songs'), /Flash Lad<\/a>.{0,60}Sung 3 times/);
  assert.match((await go('/herd/tidy')).text, /Make Adieu Adieu the lead title/); await go('/herd/links/lead', { key: 'adieu-adieu', title: 'Adieu Adieu' }); assert.equal(await mainKey(db, 'flash-lad'), 'adieu-adieu'); assert.match(await text('/songs/adieu-adieu'), /<h1>Adieu Adieu/);
  // A third name follows the lead.
  await joinNames(db, 'Adieu Adieu', 'Lone Song', 'Lone Song'); assert.equal(await mainKey(db, 'flash-lad'), 'lone-song'); assert.equal(await mainKey(db, 'adieu-adieu'), 'lone-song'); assert.equal(await leadName(db, 'lone-song'), false);
  assert.equal(JSON.stringify(await x.q(LINES)), before);
});
test('a family has a main song when one is chosen, and it grows from there', async () => {
  const x = setup(), { db, text } = x, go = await herder(x), tie = (a, b, t, more) => go('/herd/match', { kind: 'song', a, b, from: 'list', tie: `related:${t}`, ...more });
  await tie('Cruel Sister', 'Two Sisters', 'b'); let [f] = (await linked(db)).families; assert.equal(f.name, 'Two Sisters'); assert.deepEqual(f.songs.map((s) => [s.title, s.leads]), [['Two Sisters', 1], ['Cruel Sister', 0]]);
  await tie('Two Sisters', 'Lone Song', 'a'); assert.equal((await linked(db)).families.length, 1); assert.match(await text('/songs/lone-song'), /one family: Two Sisters.*Two Sisters<\/a> <span>main song, 1 time.*Cruel Sister/); assert.match(await text('/songs/two-sisters'), /main song in a family/);
  // Naming the family keeps its main song unless this pair has it.
  await relate(db, 'Lone Song', 'Flash Lad', 'Lone Song', 'Two Sisters'); assert.equal((await linked(db)).families[0].songs[0].title, 'Two Sisters');
  await go('/herd/links/lead', { key: 'cruel-sister', title: 'Cruel Sister', family: f.id }); assert.equal((await linked(db)).families[0].songs[0].title, 'Cruel Sister');
  await rename(db, 'song', 'Cruel Sister', 'The Crueller Sister'); assert.equal((await linked(db)).families[0].songs[0].leads, 1);
  await tie('Adieu Adieu', 'Flash Lad', 'none'); assert.equal((await linked(db)).families.find((g) => g.name === 'Adieu Adieu').songs.some((s) => s.leads), false);
  assert.match((await go('/herd/links', { a: 'Lone Song', b: 'Adieu Adieu', kind: 'same', lead: 'none' })).to, /done=lead$/); assert.match((await go('/herd/links', { a: 'Lone Song', b: 'Adieu Adieu', kind: 'same', lead: 'a' })).to, /done=linked/); assert.equal(await mainKey(db, 'adieu-adieu'), 'lone-song');
});
test('writers typed on a pair are saved with any button, and follow a merge', async () => {
  const x = setup(), { db, text, q } = x, go = await herder(x), wrote = async () => Object.fromEntries((await q("SELECT address song_key, writers FROM songs WHERE writers NOT IN ('', 'Cyril Tawney')")).map((r) => [r.song_key, r.writers]));
  await db.prepare("UPDATE performances SET credit = 'Pat Hill' WHERE title_id = (SELECT id FROM titles WHERE title = 'Two Sisters')").run(); await db.prepare("INSERT INTO link_ideas (a, b) VALUES ('Two Sisters', 'Cruel Sister'), ('Adieu Adieu', 'Flash Lad')").run();
  assert.match((await go('/herd/tidy')).text, /name="wa" value="Pat Hill"/); const pair = (a, b, more) => go('/herd/match', { kind: 'song', a, b, from: 'list', wa: '', wasa: '', wb: '', wasb: '', ...more });
  const saved = await pair('Two Sisters', 'Cruel Sister', { what: 'writers', wa: 'Pat Hill', wasa: 'Pat Hill', wb: 'words: Ann Dale; tune: trad.' }); assert.match(saved.to, /done=writer#p-two-sisters-cruel-sister/); assert.deepEqual(await wrote(), { 'cruel-sister': 'words: Ann Dale; tune: trad.' });
  assert.match((await go('/herd/tidy')).text, /id="p-/); assert.match(await text('/songs/cruel-sister'), /Words: <a[^>]*>Ann Dale/);
  assert.match((await pair('Two Sisters', 'Cruel Sister', { what: 'different', wa: '??' })).to, /done=unread/); assert.equal((await q("SELECT count(*) n FROM songs_apart"))[0].n, 0);
  await pair('Adieu Adieu', 'Flash Lad', { tie: 'names:b', wa: 'Jo Reed' }); assert.equal((await wrote())['flash-lad'], 'Jo Reed'); assert.match(await text('/songs/flash-lad'), /Written by <a[^>]*>Jo Reed/);
  await pair('Two Sisters', 'Cruel Sister', { keep: 'a', wa: 'Pat Hill', wasa: 'Pat Hill', wb: 'Bo Lee', wasb: 'x' }); assert.match(await text('/songs/two-sisters'), /Written by <a[^>]*>Bo Lee/); assert.match((await pair('Lone Song', 'Flash Lad', { what: 'writers' })).to, /nowriter/);
});
test('a title that no setlist uses can lead, and the others stay as names for it', async () => {
  const x = setup(), { db, text, get, slug } = x, go = await herder(x), before = JSON.stringify(await x.q(LINES)), R = 'The Roving Lad';
  await db.prepare("INSERT INTO song_words (song_id, words, about, who, at) SELECT id, 'La la la', 'x', 'y', '2020' FROM songs WHERE address = 'adieu-adieu'").run(); await db.prepare("UPDATE songs SET roud = 490 WHERE address = 'flash-lad'").run();
  await db.prepare("INSERT INTO link_ideas (a, b) VALUES ('Adieu Adieu', 'Flash Lad')").run(); const pair = (await go('/herd/tidy')).text; assert.match(pair, /value="other"[^>]*> <span>Something else/);
  assert.match(pair, /<h3><a href="\/songs\/adieu-adieu">Adieu Adieu<\/a><\/h3>.*<h3><a href="\/songs\/flash-lad">Flash Lad<\/a><\/h3>/);
  assert.match((await go('/herd/match', { kind: 'song', a: 'Adieu Adieu', b: 'Flash Lad', from: 'list', tie: 'names:other', lead: '' })).to, /done=missing/); assert.equal((await linked(db)).names.length, 0);
  assert.match((await go('/herd/match', { kind: 'song', a: 'Adieu Adieu', b: 'Flash Lad', from: 'list', tie: 'names:other', lead: R })).to, /done=linked/);
  const page = await text('/songs/roving-lad'); assert.match(page, /<h1>The Roving Lad<\/h1>.*Also sung as “Adieu Adieu” and “Flash Lad”/); assert.match(page, /La la la/); assert.match(page, /Roud 490/); assert.match(page, /, as “Adieu Adieu”/);
  for (const k of ['adieu-adieu', 'flash-lad']) assert.equal((await get(`/songs/${k}`)).headers.get('location'), '/songs/roving-lad');
  assert.match(await text('/songs'), /The Roving Lad<\/a>.{0,400}Sung 3 times/); assert.match(await text('/songs?q=roving'), /The Roving Lad/); assert.match(await text(`/setlists/${slug}/2022-01-03`), /href="\/songs\/roving-lad">Flash Lad/);
  const tidy = (await go('/herd/tidy')).text; assert.match(tidy, /roving-lad">The Roving Lad<\/a>/); assert.match((await go('/herd/new?sing=merlins')).text, /The Roving Lad/); await go('/herd/roud', { song: 'roving-lad', number: '491' }); assert.match(await text('/songs/roving-lad'), /Roud 491/); assert.match((await go('/herd/roud')).text, /The Roving Lad/);
  // Spelling it better, then picking another lead, then a third song joining.
  assert.ok(await leadWith(db, 'Flash Lad', 'Roving Lad')); assert.match(await text('/songs/roving-lad'), /<h1>Roving Lad</); await go('/herd/links/lead', { key: await mainKey(db, 'flash-lad'), title: 'x', to: 'Flash Lad' }); assert.match(await text('/songs/flash-lad'), /<h1>Flash Lad/); assert.match(await text('/songs/flash-lad'), /Also sung as “Adieu Adieu”\./);
  assert.match((await go('/herd/links', { a: 'Flash Lad', b: 'Lone Song', kind: 'same', lead: 'other', title: 'Best Name' })).to, /done=linked/); assert.match(await text('/songs/best-name'), /<h1>Best Name/);
  for (const k of ['adieu-adieu', 'flash-lad', 'lone-song', 'roving-lad']) assert.equal(await mainKey(db, k), 'best-name');
  assert.equal(JSON.stringify(await x.q(LINES)), before);
});
test('one song on its own can take a better lead title, and mistakes are turned away', async () => {
  const x = setup(), { db, text } = x, go = await herder(x);
  assert.match((await go('/songs/lone-song')).text, /Change the lead title/); assert.doesNotMatch(await text('/songs/lone-song'), /Change the lead title/);
  assert.equal((await go('/herd/links/lead', { key: 'lone-song', title: 'Lone Song', to: 'Lonely Song' })).to, '/songs/lonely-song'); assert.match(await text('/songs/lonely-song'), /<h1>Lonely Song<\/h1>.*Also sung as “Lone Song”/);
  assert.match((await go('/herd/links/lead', { key: 'lonely-song', title: 'Lonely Song', to: 'Lonely Song' })).to, /done=notlead/); assert.equal(await leadWith(db, 'Nobody Sang This', 'New'), false);
  addLine(db, 3, 5, 'Ann Smith', 'X'); addLine(db, 3, 6, 'Ann Smith', 'X (A)'); await db.prepare("UPDATE songs SET twin_writer = 'A', twin_of = (SELECT id FROM songs WHERE address = 'x') WHERE address = 'x-a'").run(); assert.equal(await leadWith(db, 'Lone Song', 'X'), false);
  // A title already in use brings its song in.
  await leadWith(db, 'Lonely Song', 'Two Sisters'); for (const k of ['lone-song', 'lonely-song']) assert.equal(await mainKey(db, k), 'two-sisters'); assert.match(await text('/songs/two-sisters'), /<h1>Two Sisters<\/h1>.*Also sung as “Lone Song”/);
  // Merging a lead that no setlist uses into another title moves its names along.
  await leadWith(db, 'Flash Lad', 'Unsung'); assert.equal(await rename(db, 'song', 'Unsung', 'Cruel Sister'), 1); assert.equal(await mainKey(db, 'flash-lad'), 'cruel-sister');
});
test('a song with many names is listed once, with all of them under it', async () => {
  const v = await import('../src/views.js'), n = (song_key, title) => ({ song_key, title, main_key: 'raggle-taggle-gypsy', main: 'Raggle Taggle Gypsy' });
  const show = async (openNames, done) => String(await v.tidyPage({ kind: 'song', list: [], recent: [], pairs: [], names: [n('gypsy-davy', 'Gypsy Davy'), n('black-jack-davey', 'Black Jack Davey'), { song_key: 'flash-lad', title: 'Flash Lad', main_key: 'adieu-adieu', main: 'Adieu Adieu' }], openNames, done }));
  const page = await show(false, 'linked'); assert.match(page, /Songs with more than one name <span>2 songs</); assert.equal(page.match(/<a href="\/songs\/raggle-taggle-gypsy">/g).length, 1); assert.match(page, /Adieu Adieu.*Flash Lad.*Raggle Taggle Gypsy.*Black Jack Davey.*Gypsy Davy/s); assert.doesNotMatch(page, /two names/);
  assert.match(await show(true, 'unlinked'), /<details class="part" id="linked" open >[^]*Already linked<\/h2>[^]*<div class="bar" role="status"><p>Unlinked\.[^]*<details class="group" open>/);
});
test('recent changes link to where the song is now, even after a later rename', async () => {
  const { rename } = await import('../src/tidy.js'), { archivist } = await import('./as-archivist.js'), { openDatabase } = await import('../src/sqlite-d1.js'), { DatabaseSync } = await import('node:sqlite'), { mkdtempSync, readdirSync, readFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { default: app } = await import('../src/index.js');
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path); for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  raw.exec("INSERT INTO setlists (id, title, date, save_token, sing_id, status) VALUES (1, 'A sing', '2026-11-02', 't', 3, 'published');"); addLine(raw, 1, 0, 'Jon Hill', 'Raw Hide'); raw.close();
  const db = openDatabase(path), H = 'https://x.test', env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' }; await rename(db, 'song', 'Raw Hide', 'Rawhyde'); await rename(db, 'song', 'Rawhyde', 'Rawhide'); await rename(db, 'singer', 'Jon Hill', 'John Hill');
  const cookie = (await app.request(`${H}/login`, { method: 'POST', headers: { origin: H }, body: new URLSearchParams(await archivist(db)) }, env)).headers.get('set-cookie').split(';')[0], text = async (p) => (await app.request(H + p, { headers: { cookie } }, env)).text();
  const songs = await text('/herd/tidy'); assert.match(songs, /Rawhyde is now <a href="\/songs\/rawhide">Rawhide<\/a>/); assert.match(songs, /Raw Hide is now <a href="\/songs\/rawhide">Rawhyde<\/a>/); assert.match(await text('/herd/tidy?kind=singer'), /Jon Hill is now <a href="\/herd\/singers\/John%20Hill">John Hill<\/a>/);
  for (const id of ['rename', 'link', 'recent']) assert.match(songs, new RegExp(`<details class="part" id="${id}"`)); assert.match(songs, /<section id="same">.*id="rename"/s); assert.match(await text('/herd/tidy?from=Rawhide'), /id="rename" open >/);
});
