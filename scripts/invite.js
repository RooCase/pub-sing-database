// Makes an invite link for a songherder: npm run invite -- "Full Name" [archivist|admin]
// Run it again for someone already on the list to give them a fresh link.
import { openDatabase } from '../src/sqlite-d1.js';
import { addPerson, invite, INVITE_DAYS } from '../src/accounts.js';

const [name, role] = process.argv.slice(2), { DB_PATH = 'data/pubsings.db', PUBLIC_ORIGIN } = process.env;
if (!name?.trim() || !PUBLIC_ORIGIN) { console.error('Usage: npm run invite -- "Full Name" [archivist|admin]'); process.exit(1); }
const db = openDatabase(DB_PATH), known = await db.prepare('SELECT id FROM herders WHERE name = ? COLLATE NOCASE').bind(name.trim()).first();
if (known && role === 'admin') await db.prepare('UPDATE herders SET admin = 1, active = 1 WHERE id = ?').bind(known.id).run();
const token = known ? await invite(db, known.id) : (await addPerson(db, name.trim(), role === 'admin')).token;
if (role === 'archivist') await db.prepare('UPDATE herders SET archivist = 1 WHERE name = ? COLLATE NOCASE').bind(name.trim()).run();
console.log(`Open this once, within ${INVITE_DAYS} days, to choose a password:\n${PUBLIC_ORIGIN}/invite/${token}`);
