import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/sqlite-d1.js';
import { addPerson, setPassword, setPerson } from '../src/accounts.js';
import { ORIGINAL as FIRST, checkPage, cleanHtml, safeLink, upgrade } from '../src/site-content.js';
import { sourceHash } from '../scripts/build-editor.js';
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
const copy = (x) => structuredClone(x), ORIGINAL = Object.fromEntries(Object.entries(FIRST).map(([k, c]) => [k, upgrade(c)]));
const section = (...inside) => ({ type: 'Section', tone: 'light', inside }), words = (html) => ({ type: 'Text', html });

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
  for (const c of [roo, wally]) { assert.match(await c.text('/about'), /Edit this page/); assert.match(await c.text('/herd/pages/about/edit'), /editor\/editor\.js/); }
  for (const c of [di, shared, out]) {
    assert.doesNotMatch(await c.text('/about'), /Edit this page|data-rich/); assert.notEqual((await c.go('/herd/pages/about/edit')).status, 200);
    assert.notEqual((await c.save('about', 0, copy(ORIGINAL.about))).status, 200); assert.notEqual((await c.post('/herd/pages/about/restore', { id: 0 })).status, 200); assert.notEqual((await c.go('/herd/pages/photo?w=1&h=1', { method: 'POST', body: new Uint8Array([0xff, 0xd8, 0xff]) })).status, 200);
  }
  assert.equal((await db.prepare('SELECT count(*) n FROM page_versions').first()).n, 0);
  const id = (await db.prepare("SELECT id FROM herders WHERE name = 'Wally'").first()).id; await roo.post(`/herd/people/${id}`, { what: 'nopages' }); assert.doesNotMatch(await wally.text('/about'), /Edit this page/);
  assert.match(await (await roo.post('/herd/people', { name: 'New', pages: '1' })).text(), /Send this link to New/); assert.equal((await db.prepare("SELECT pages FROM herders WHERE name = 'New'").first()).pages, 1);
});
test('a save shows at once, two people can’t overwrite each other, and any version comes back', async () => {
  const { person, out } = await setup(), wally = await person('Wally', false, true), a = copy(ORIGINAL.home); a.hero.title = 'Sing <with> us'; a.blocks = [a.blocks[2], a.blocks[0], { ...section(words('<p>Hi <b>all</b><script>x</script></p>'), { type: 'Video', video: 'dQw4w9WgXcQ' }), tone: 'dark' }];
  assert.equal((await wally.save('home', 0, a)).status, 200); const page = await out.text('/'); assert.match(page, /Sing &lt;with&gt; us/); assert.match(page, /Hi <strong>all<\/strong><\/p>/); assert.match(page, /embed\/dQw4w9WgXcQ/); assert.doesNotMatch(page, /Frequently asked/); assert.ok(page.indexOf('been singing') < page.indexOf('1607 Park'));
  const late = await wally.save('home', 0, a); assert.equal(late.status, 409); assert.match((await late.json()).error, /Wally saved this page/);
  for (const bad of [null, { blocks: [] }, { hero: a.hero, blocks: [{ type: 'nope' }] }, { hero: a.hero, blocks: [section({ type: 'Section', inside: [] })] }, { hero: a.hero, blocks: [section({ type: 'Text', props: { html: '<p>x</p>' } })] }, { hero: a.hero, blocks: [section(words(''))] }, { hero: { title: ' ' }, blocks: a.blocks }]) assert.equal((await wally.save('home', 1, bad)).status, 400);
  assert.match(await wally.text('/herd/pages/home'), /showing now.*Wally[\s\S]*The original/); assert.match(await wally.text('/herd/pages/home/0'), /Only you can see this preview[\s\S]*Frequently asked/);
  await wally.post('/herd/pages/home/restore', { id: '0' }); assert.match(await out.text('/'), /Frequently asked/); assert.match(await wally.text('/herd/history'), /Brought back an earlier Home page[\s\S]*Edited the Home page/); assert.equal((await wally.go('/herd/pages/home/99')).status, 404);
});
test('photos are checked by what they are, and served as pictures only', async () => {
  const { person, out } = await setup(), wally = await person('Wally', false, true), send = (b, q = 'w=10&h=20') => wally.go(`/herd/pages/photo?${q}`, { method: 'POST', body: b, headers: { 'content-type': 'image/png' } });
  const webp = new Uint8Array([...'RIFF1234WEBPdata'].map((c) => c.charCodeAt(0))); assert.equal((await (await send(webp)).json()).src, 'u1'); const r = await out.go('/photo/1'); assert.equal(r.headers.get('content-type'), 'image/webp'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.deepEqual(new Uint8Array(await r.arrayBuffer()), webp);
  for (const [b, q] of [[new TextEncoder().encode('<svg onload=x>')], [webp, 'w=0&h=2'], [webp, 'w=x&h=2']]) assert.equal((await send(b, q)).status, 400); assert.equal((await send(new Uint8Array(4_000_001))).status, 413); assert.equal((await out.go('/photo/9')).status, 404);
  const a = copy(ORIGINAL.about); const [cols] = a.blocks[0].inside; cols.two[0].photo = { src: 'u1', alt: 'Us "singing"' }; await wally.save('about', 0, a); assert.match(await out.text('/about'), /src="\/photo\/1" width="10" height="20" alt="Us &quot;singing&quot;"/);
  cols.two[0].photo = { src: 'u77', alt: '' }; await wally.save('about', 1, a); assert.doesNotMatch(await out.text('/about'), /<div class="pic">/);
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

test('boxes, columns, buttons and photos are saved, cleaned and shown', async () => {
  const { db, person, out } = await setup(), wally = await person('Wally', false, true), a = copy(ORIGINAL.home);
  assert.equal(cleanHtml('<p class="x center" style="a">A</p><h2 class="right">B</h2><p class="evil">C</p><h3 class="center"><br></h3>'), '<p class="center">A</p><h2 class="right">B</h2><p>C</p>');
  assert.equal(cleanHtml('<ul><li><p>One</p></li><li><p>Two <strong>b</strong></p></li></ul>'), '<ul><li>One</li><li>Two <strong>b</strong></li></ul>');
  a.hero = { ...a.hero, height: 'tall', place: 'left', photo: { src: 'merlins', alt: '', focus: [10, 200] } };
  a.blocks = [{ ...section({ type: 'Columns', count: 3, split: 9, one: [{ type: 'Box', box: '" onclick="', inside: [words('<h3>One</h3><p onclick="x">Hi<script>y</script></p>'), { type: 'Photo', photo: { src: 'wabun', alt: 'Singers', shape: 'square', focus: [20, 80] }, width: 50, side: 'center' }] }], two: [{ type: 'Photo', photo: { src: 'u99' } }], four: [words('<p>Hidden column</p>')] }), tone: 'pale', space: 'roomy' },
    { ...section({ type: 'Columns', count: 2, split: 8, middle: true, swap: true, one: [words('<p>T</p>')], two: [{ type: 'Button', label: ' Go <b> ', href: 'javascript:alert(1)', primary: true, side: 'right' }, { type: 'Button', label: 'Songs', href: '/songs?a=1&b=2' }, { type: 'Button', label: ' ', href: '/x' }] }), tone: 'red', space: 'huge' }];
  const got = await checkPage(db, 'home', a), [one] = got.blocks[0].inside, [two] = got.blocks[1].inside;
  assert.deepEqual(got.hero.photo.focus, [10, 100]); assert.equal(one.split, undefined); assert.equal(one.four, undefined); assert.deepEqual(one.two, []); assert.equal(one.one[0].box, 'white'); assert.equal(got.blocks[1].tone, 'light'); assert.equal(got.blocks[1].space, undefined); assert.deepEqual(two.two.map((b) => b.href), ['', '/songs?a=1&b=2']);
  assert.deepEqual(await checkPage(db, 'home', copy(got)), got);
  assert.equal((await wally.save('home', 0, a)).status, 200); const t = await out.text('/');
  assert.match(t, /class="site over tall at-left"/); assert.match(t, /object-position:10% 100%/); assert.match(t, /class="band pale roomy"/); assert.match(t, /class="cols n3"><div class="col"><div class="box box-white"><div class="in"><div class="rich"><h3>One<\/h3><p>Hi<\/p><\/div><div class="pic at-center" style="--wide:50%"><img [^>]*wabun-1100\.webp[^>]*width="1100" height="1467" alt="Singers"[^>]*style="aspect-ratio:1 \/ 1;max-height:none;object-position:20% 80%">/);
  assert.match(t, /class="cols n2 middle swap" style="--cols:8fr 4fr"/); assert.match(t, /<p class="go at-right"><a class="button primary">Go &lt;b&gt;<\/a><\/p><p class="go"><a class="button" href="\/songs\?a=1&amp;b=2">Songs<\/a>/); assert.doesNotMatch(t, /onclick|javascript:|Hidden column/);
});
test('versions saved by the old editor still open, with nothing lost', async () => {
  const { db, person, out } = await setup(), wally = await person('Wally', false, true);
  const old = { hero: FIRST.home.hero, sections: [{ type: 'text', tone: 'dark', side: 'left', split: 8, middle: true, html: '<h2>Hi</h2><p class="center"><a class="button primary" href="/a?b=1&amp;c=2">Go &amp; see</a></p><p>After</p>', photo: { src: 'wabun', alt: 'Us' } },
    { type: 'free', tone: 'light', blocks: [{ x: 0, y: 0, w: 8, h: 2, z: 1, html: '<p>Loose</p>', box: 'gray' }, { x: 9, y: 0, w: 8, h: 2, z: 1, video: 'dQw4w9WgXcQ' }] }, { type: 'tiles', tone: 'pale', space: 'snug', html: '<h2>Tiles</h2>', items: ['A', 'B', 'C', 'D'].map((x) => ({ html: `<p>Tile ${x}</p>` })) }] };
  await db.prepare("INSERT INTO page_versions (page, content, at, who) VALUES ('home', ?, '2026-12-24T00:00:00Z', 'Wally')").bind(JSON.stringify(old)).run();
  const t = await out.text('/'); for (const x of [/Hi<\/h2>/, /<p class="go at-center"><a class="button primary" href="\/a\?b=1&amp;c=2">Go &amp; see<\/a>/, /After/, /class="cols n2 middle swap" style="--cols:4fr 8fr"/, /alt="Us"/, /box-gray"[\s\S]*Loose/, /embed\/dQw4w9WgXcQ/, /band pale snug/, /Tile A[\s\S]*Tile D/]) assert.match(t, x);
  assert.deepEqual(await checkPage(db, 'home', upgrade(old)), upgrade(old)); assert.match(await wally.text('/herd/pages/home/edit'), /"base":1/);
});
test('the editor in public/ was built from the code here, and calls no outside servers', () => {
  assert.equal(readFileSync('public/editor/built-from.txt', 'utf8').trim(), sourceHash(), 'Run: npm run build:editor'); for (const f of ['editor.js', 'editor.css']) assert.doesNotMatch(readFileSync(`public/editor/${f}`, 'utf8'), /cdn\.puck|rsms\.me|fonts\.google/);
});
