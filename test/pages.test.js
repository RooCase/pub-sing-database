import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { addPerson, setPassword, setPerson } from '../src/accounts.js';
import { ORIGINAL, checkPage, cleanHtml, safeLink } from '../src/site-content.js';
import app from '../src/index.js';

const H = 'https://x.test'; let ip = 0;
async function setup() {
  const path = `${mkdtempSync(`${tmpdir()}/pubsings-`)}/t.db`, raw = new DatabaseSync(path);
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8')); raw.close();
  const db = openDatabase(path), env = { DB: db, HERDER_PASSCODE: 'pass', SESSION_SECRET: 'secret-secret-secret' };
  const client = async (form) => {
    let cookie = ''; const addr = `10.8.${++ip}.1`, go = (p, init = {}) => app.request(H + p, { ...init, headers: { origin: H, cookie, 'cf-connecting-ip': addr, ...init.headers } }, env);
    if (form) cookie = (await go('/login', { method: 'POST', body: new URLSearchParams(form) })).headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    return { go, text: async (p) => (await go(p)).text(), post: (p, b) => go(p, { method: 'POST', body: new URLSearchParams(b) }), save: (page, base, content) => go(`/herd/pages/${page}`, { method: 'POST', body: JSON.stringify({ base, content }), headers: { 'content-type': 'application/json' } }) };
  };
  const person = async (name, admin, pages) => { const { id } = await addPerson(db, name, admin); await setPassword(db, id, name.toLowerCase(), 'long enough pass'); if (pages) await setPerson(db, id, { pages: 1 }); return client({ login: name.toLowerCase(), password: 'long enough pass' }); };
  return { db, env, person, client, out: await client() };
}
const copy = (x) => structuredClone(x);

test('nothing typed into a page can run or load anything', () => {
  for (const x of ['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '<iframe src="https://e.test"></iframe>', '<p style="x" onclick="y">', '<a href="javascript:alert(1)">', '<a href="&#106;avascript:alert(1)">', '<a href="java\nscript:x">', '<svg onload=x>', '<scr<script>ipt>', '<!--<p>-->', '<a href="//e.test">'])
    assert.doesNotMatch(cleanHtml(`${x}hello`).replace(/&lt;/g, ''), /<(?!\/?(p|a|strong|em|br|h[123]|ul|ol|li)\b)|<\w+ (?!href="|class="button( primary)?" href=")|script:/i, x);
  assert.equal(safeLink('mailto:a@b.test'), 'mailto:a@b.test'); assert.equal(safeLink('/songs?q=a&b=c'), '/songs?q=a&b=c'); assert.equal(safeLink('data:text/html,x'), '');
  assert.equal(cleanHtml('<div><b>A</b> &amp; <i>b</i></div><h2></h2><ul><li>x</li></ul>'), '<p><strong>A</strong> &amp; <em>b</em></p><ul><li>x</li></ul>');
});
test('the original pages survive a save unchanged', async () => {
  const { db } = await setup(); for (const [page, c] of Object.entries(ORIGINAL)) assert.deepEqual(await checkPage(db, page, copy(c)), copy(c), page);
});
test('only admins and people given the job can edit pages', async () => {
  const { db, person, client, out } = await setup(), roo = await person('Roo', true), wally = await person('Wally', false, true), di = await person('Di', false), shared = await client({ password: 'pass' });
  for (const c of [roo, wally]) { assert.match(await c.text('/about'), /Edit this page/); assert.match(await c.text('/herd/pages/about/edit'), /page-editor\.js/); }
  for (const c of [di, shared, out]) {
    assert.doesNotMatch(await c.text('/about'), /Edit this page|data-rich/); assert.notEqual((await c.go('/herd/pages/about/edit')).status, 200);
    assert.notEqual((await c.save('about', 0, copy(ORIGINAL.about))).status, 200); assert.notEqual((await c.post('/herd/pages/about/restore', { id: 0 })).status, 200); assert.notEqual((await c.go('/herd/pages/photo?w=1&h=1', { method: 'POST', body: new Uint8Array([0xff, 0xd8, 0xff]) })).status, 200);
  }
  assert.equal((await db.prepare('SELECT count(*) n FROM page_versions').first()).n, 0);
  const id = (await db.prepare("SELECT id FROM herders WHERE name = 'Wally'").first()).id; await roo.post(`/herd/people/${id}`, { what: 'nopages' }); assert.doesNotMatch(await wally.text('/about'), /Edit this page/);
  assert.match(await (await roo.post('/herd/people', { name: 'New', pages: '1' })).text(), /Send this link to New/); assert.equal((await db.prepare("SELECT pages FROM herders WHERE name = 'New'").first()).pages, 1);
});
test('a save shows at once, two people can’t overwrite each other, and any version comes back', async () => {
  const { person, out } = await setup(), wally = await person('Wally', false, true), a = copy(ORIGINAL.home); a.hero.title = 'Sing <with> us'; a.sections = [a.sections[2], a.sections[0], { type: 'text', tone: 'dark', html: '<p>Hi <b>all</b><script>x</script></p>', video: 'dQw4w9WgXcQ' }];
  assert.equal((await wally.save('home', 0, a)).status, 200); const page = await out.text('/'); assert.match(page, /Sing &lt;with&gt; us/); assert.match(page, /Hi <strong>all<\/strong><\/p>/); assert.match(page, /embed\/dQw4w9WgXcQ/); assert.doesNotMatch(page, /Frequently asked/); assert.ok(page.indexOf('been singing') < page.indexOf('1607 Park'));
  const late = await wally.save('home', 0, a); assert.equal(late.status, 409); assert.match((await late.json()).error, /Wally saved this page/);
  for (const bad of [null, { sections: [] }, { hero: a.hero, sections: [{ type: 'nope' }] }, { hero: { title: ' ' }, sections: a.sections }]) assert.equal((await wally.save('home', 1, bad)).status, 400);
  assert.match(await wally.text('/herd/pages/home'), /showing now.*Wally[\s\S]*The original/); assert.match(await wally.text('/herd/pages/home/0'), /Only you can see this preview[\s\S]*Frequently asked/);
  await wally.post('/herd/pages/home/restore', { id: '0' }); assert.match(await out.text('/'), /Frequently asked/); assert.match(await wally.text('/herd/history'), /Brought back an earlier Home page[\s\S]*Edited the Home page/); assert.equal((await wally.go('/herd/pages/home/99')).status, 404);
});
test('photos are checked by what they are, and served as pictures only', async () => {
  const { person, out } = await setup(), wally = await person('Wally', false, true), send = (b, q = 'w=10&h=20') => wally.go(`/herd/pages/photo?${q}`, { method: 'POST', body: b, headers: { 'content-type': 'image/png' } });
  const webp = new Uint8Array([...'RIFF1234WEBPdata'].map((c) => c.charCodeAt(0))); assert.equal((await (await send(webp)).json()).src, 'u1'); const r = await out.go('/photo/1'); assert.equal(r.headers.get('content-type'), 'image/webp'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.deepEqual(new Uint8Array(await r.arrayBuffer()), webp);
  for (const [b, q] of [[new TextEncoder().encode('<svg onload=x>')], [webp, 'w=0&h=2'], [webp, 'w=x&h=2']]) assert.equal((await send(b, q)).status, 400); assert.equal((await send(new Uint8Array(4_000_001))).status, 413); assert.equal((await out.go('/photo/9')).status, 404);
  const a = copy(ORIGINAL.about); a.sections[0].photo = { src: 'u1', alt: 'Us "singing"' }; await wally.save('about', 0, a); assert.match(await out.text('/about'), /src="\/photo\/1" width="10" height="20" alt="Us &quot;singing&quot;"/);
  a.sections[0].photo = { src: 'u77', alt: '' }; await wally.save('about', 1, a); assert.doesNotMatch(await out.text('/about'), /<div class="pic">/);
});

test('setlists, songs, singers and writers sit under The Music, and stay open in that part of the site', async () => {
  const { out, person } = await setup(), roo = await person('Roo', true), open = /<nav class="parts"/, shut = /<details class="menu">/;
  for (const p of ['/', '/about', '/contact', '/login']) { const t = await out.text(p); assert.match(t, shut, p); assert.doesNotMatch(t, open, p); assert.match(t, /href="\/writers"/); }
  for (const p of ['/setlists', '/setlists?year=2020', '/songs', '/singers', '/writers', '/submit']) { const t = await out.text(p); assert.match(t, open, p); assert.doesNotMatch(t, shut, p); }
  assert.match(await out.text('/songs'), /<a href="\/songs" aria-current="page">Songs/);
  assert.match(await roo.text('/herd/tidy'), open); for (const p of ['/setlists', '/songs']) { const t = await roo.text(p); assert.match(t, open, p); assert.match(t, /<details class="tools-menu" open>/, p); assert.doesNotMatch(t, shut, p); }
  // Away from the music, everything is tucked into the closed menu, songherder tools included.
  for (const p of ['/', '/about', '/contact', '/herd/pages']) { const t = await roo.text(p); assert.doesNotMatch(t, open, p); assert.match(t, /<details class="menu"><summary>The Music<\/summary>[\s\S]*<details class="tools-menu" ?>/, p); }
});

test('songherder tools are under The Music, and the homepage has the editing toolbar', async () => {
  const { person, out, client } = await setup(), roo = await person('Roo', true), wally = await person('Wally', false, true), di = await person('Di', false), shared = await client({ password: 'pass' });
  const strip = (t) => t.match(/<div class="strip"[\s\S]*?<\/div>/)?.[0] ?? '', top = (t) => t.match(/<header[\s\S]*?<\/header>/)[0];
  for (const c of [roo, wally, di, shared]) for (const p of ['/', '/setlists', '/songs']) { const t = await c.text(p); assert.match(top(t), c === roo ? /Songherder tools[\s\S]*Clean up/ : /Songherder tools[\s\S]*Edit history/, p); if (c !== roo) assert.doesNotMatch(top(t), /Clean up/); assert.doesNotMatch(strip(t), /Clean up/); }
  for (const c of [roo, wally]) { for (const [p, name] of [['/', 'home'], ['/about', 'about'], ['/contact', 'contact']]) assert.match(strip(await c.text(p)), new RegExp(`/herd/pages/${name}/edit`)); assert.match(strip(await c.text('/setlists')), /Edit web pages/); }
  for (const c of [di, shared]) assert.doesNotMatch(await c.text('/'), /Edit this page|Edit web pages/);
  assert.match(strip(await roo.text('/')), /herd\/people/); assert.doesNotMatch(strip(await wally.text('/')), /herd\/people/);
  for (const p of ['/', '/setlists']) assert.doesNotMatch(await out.text(p), /Songherder tools|class="strip"/);
  assert.doesNotMatch(await roo.text('/herd/pages/home/edit'), /Songherder tools|class="strip"/);
});

test('admins choose who gets messages, and Home is in the menu', async () => {
  const { db, person, out, client } = await setup(), roo = await person('Roo', true), wally = await person('Wally', false, true), shared = await client({ password: 'pass' });
  const names = async () => (await db.prepare('SELECT name FROM contact_people ORDER BY name').all()).results.map((x) => x.name), add = (c, name, email) => c.post('/herd/messages', { name, email });
  for (const c of [out, wally, shared]) { assert.notEqual((await c.go('/herd/messages')).status, 200); await add(c, 'Eve', 'eve@x.test'); } assert.deepEqual(await names(), []);
  assert.equal((await add(roo, 'Wally', 'Wally@x.test')).status, 303); assert.equal((await add(roo, 'Roo', 'roo@x.test')).status, 303); assert.deepEqual(await names(), ['Roo', 'Wally']);
  for (const [n, e, why] of [['', 'a@x.test', /Fill in a name/], ['A', 'nope', /look like an email/], ['A', 'wally@X.test', /already on the list/]]) { const r = await add(roo, n, e); assert.equal(r.status, 400); assert.match(await r.text(), why); }
  const id = (await db.prepare("SELECT id FROM contact_people WHERE name = 'Wally'").first()).id; for (const c of [out, wally, shared]) await c.post(`/herd/messages/${id}/remove`, {}); assert.deepEqual(await names(), ['Roo', 'Wally']);
  await roo.post(`/herd/messages/${id}/remove`, {}); assert.deepEqual(await names(), ['Roo']); for (let n = 0; n < 9; n++) await add(roo, `P${n}`, `p${n}@x.test`); assert.equal((await names()).length, 8);
  assert.match(await roo.text('/contact'), /Who gets messages/); assert.doesNotMatch(await wally.text('/contact'), /Who gets messages/); assert.match(await roo.text('/herd/history'), /Removed Wally from the people who get Contact messages/);
  assert.match(await out.text('/'), /<a href="\/" aria-current="page">Home/); for (const x of ['/about', '/songs']) assert.match(await out.text(x), /<nav aria-label="Main"><a href="\/" >Home/);
});

test('tiles are saved, cleaned and shown with their photos', async () => {
  const { person, out } = await setup(), wally = await person('Wally', false, true), a = copy(ORIGINAL.about);
  a.sections.push({ type: 'tiles', tone: 'pale', html: '<h2>Boxes</h2>', items: [{ html: '<h3>One</h3><p onclick="x">Hi<script>y</script></p>', photo: { src: 'wabun', alt: 'Singers' } }, { html: '', photo: { src: 'u99', alt: '' } }, { html: '<p>Two</p>' }, null] });
  assert.equal((await wally.save('about', 0, a)).status, 200); const t = await out.text('/about'), box = t.slice(t.indexOf('<ul class="tiles">')); assert.equal(box.slice(0, box.indexOf('</ul>')).match(/<li>/g).length, 2);
  assert.match(box, /photos\/wabun-1100\.webp[^>]*width="1100" height="1467" alt="Singers"[\s\S]*<h3>One<\/h3><p>Hi<\/p>[\s\S]*<p>Two<\/p>/); assert.doesNotMatch(t, /onclick|data-rich/);
  assert.match(await wally.text('/herd/pages/about/edit'), /data-rich="tile"[\s\S]*<template data-new="tiles">/);
});

test('sizes, positions and crops are kept, and only sensible ones', async () => {
  const { db, person, out } = await setup(), wally = await person('Wally', false, true), a = copy(ORIGINAL.home);
  assert.equal(cleanHtml('<p class="x center" style="a">A</p><h2 class="right">B</h2><p class="evil">C</p><h3 class="center"><br></h3>'), '<p class="center">A</p><h2 class="right">B</h2><p>C</p>');
  a.hero = { ...a.hero, height: 'tall', place: 'left', photo: { src: 'merlins', alt: '', focus: [10, 200] } };
  a.sections = [{ type: 'free', tone: 'pale', space: 'roomy', blocks: [{ x: 30, y: 9, w: 6, h: 0, z: 2, html: '<p>Low</p>', box: 'white', sit: 'middle' }, { x: 5, y: 4, w: 99, h: 7, z: 1, photo: { src: 'wabun', alt: 'Us', shape: 'nope' } }, { x: '1;color:red', y: 4, w: 3, h: 2, z: 1, html: '<p>Left</p>', box: '" onclick="' }, { x: 1, y: 1, w: 1, h: 1, html: '' }, { x: 0, y: 5, w: 8, h: 8, z: 3, video: 'dQw4w9WgXcQ' }] },
    { type: 'text', tone: 'light', side: 'left', split: 8, middle: true, html: '<p>T</p>', photo: { src: 'wabun', alt: '', shape: 'square', focus: [20, 80] } }, { type: 'tiles', tone: 'dark', space: 'huge', items: [{ html: '<p>A</p>', w: 3 }, { html: '<p>B</p>', w: 50 }] }];
  const got = await checkPage(db, 'home', a); assert.deepEqual(got.sections[0].blocks.map((b) => [b.x, b.y, b.w, b.h]), [[0, 0, 24, 7], [0, 0, 3, 2], [0, 1, 8, 8], [18, 5, 6, 1]]); assert.equal(got.sections[0].blocks[1].box, undefined); assert.equal(got.sections[0].blocks[0].photo.shape, undefined); assert.deepEqual(got.hero.photo.focus, [10, 100]); assert.deepEqual(got.sections[2].items.map((i) => i.w), [3, 12]); assert.equal(got.sections[2].space, undefined);
  assert.equal((await wally.save('home', 0, a)).status, 200); const t = await out.text('/');
  assert.match(t, /class="site over tall at-left"/); assert.match(t, /object-position:10% 100%/); assert.match(t, /class="band pale roomy"/); assert.match(t, /class="block box-white sit-middle" style="--x:18;--y:5;--w:6;--h:1;--z:2"/); assert.match(t, /class="side flip middle" data-split="8" style="--cols:4fr 8fr;--f:0\.333/); assert.match(t, /style="aspect-ratio:1 \/ 1;max-height:none;object-position:20% 80%"/); assert.match(t, /class="tiles sized"><li style="--w:3">/); assert.doesNotMatch(t, /color:red|onclick/);
});
