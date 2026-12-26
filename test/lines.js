// Fills a test database the way the site does, so songs and people get their IDs.
import { runner } from '../src/sqlite-d1.js';
import * as store from '../src/store.js';
// A test's database is thrown away afterwards, so it doesn't wait for the disk.
const known = new WeakMap(), quick = (raw) => { if (!known.has(raw)) { raw.exec('PRAGMA synchronous = OFF'); known.set(raw, runner(raw)); } return known.get(raw); };
const using = (raw) => (raw.tx ? (work) => raw.tx(work) : (work) => work(quick(raw)));
export const addLine = (raw, setlist, position, singer, song, credit = '') => using(raw)((q) => store.addLine(q, setlist, position, { singer, song, credit }));
export const choose = (raw, name, choice) => using(raw)((q) => q.run('UPDATE people SET shown = ? WHERE id = ?', choice, store.ensurePerson(q, name)));
export const makeGroup = (raw, name, members) => using(raw)((q) => store.setMembers(q, Number(q.run('INSERT INTO groups (name) VALUES (?)', name).lastInsertRowid), members.map((m) => store.ensurePerson(q, m))));
// What the setlists say, for checking that nothing on them changed.
export const LINES = 'SELECT id, setlist_id, position, singer, song, credit, comment, after_break FROM sung ORDER BY id';
