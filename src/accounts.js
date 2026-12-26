// Songherders' own sign-ins: passwords, invite links and the shared passcode's on/off switch.
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const run = promisify(scrypt);
// How hard each password guess is: 2^17 rounds, which takes 128 MB of memory and close to a second on the Pi. Tests turn it down.
export const strength = { logN: 17 };
// One at a time, so a burst of sign-ins can't use up the Pi's memory.
let line = Promise.resolve();
const derive = (password, salt, logN) => { const next = line.then(() => run(password.normalize('NFKC'), salt, 32, { N: 2 ** logN, r: 8, p: 1, maxmem: 160 * 2 ** logN * 8 })); line = next.catch(() => {}); return next; };
const all = async (stmt) => (await stmt.all()).results;
const sha = (x) => createHash('sha256').update(x).digest('hex');
export const MIN_PASSWORD = 12, INVITE_DAYS = 7, RESET_MINUTES = 60, EMAIL_HOURS = 24;

export async function hashPassword(password) {
  const salt = randomBytes(16), { logN } = strength;
  return `scrypt:${logN}:${salt.toString('hex')}:${(await derive(password, salt, logN)).toString('hex')}`;
}
// Passwords from before December 24, 2026 have no label. They used 2^15 rounds.
const readHash = (stored) => { const [hash, salt, logN = 15] = stored.replace(/^scrypt:/, '').split(':').reverse(); return { hash: Buffer.from(hash, 'hex'), salt: Buffer.from(salt, 'hex'), logN: Number(logN) }; };
export async function checkPassword(password, stored) {
  const { hash, salt, logN } = readHash(stored);
  return timingSafeEqual(await derive(password, salt, logN), hash);
}
// Checked when there's no such person, so a wrong name takes as long as a wrong password.
let nobody;

export async function signIn(db, login, password) {
  const h = await db.prepare("SELECT * FROM herders WHERE login = ? AND active = 1 AND password <> ''").bind(login).first();
  if (!(await checkPassword(password, h?.password ?? await (nobody ??= hashPassword(randomBytes(16).toString('hex'))))) || !h) return null;
  // An older, lighter one is swapped for a stronger one now, while the password is at hand.
  if (readHash(h.password).logN < strength.logN) await db.prepare('UPDATE herders SET password = ?1 WHERE id = ?2 AND password = ?3').bind(await hashPassword(password), h.id, h.password).run();
  await db.prepare('UPDATE herders SET last_in = ? WHERE id = ?').bind(new Date().toISOString(), h.id).run();
  return h;
}
export const sessionFor = (h) => `person:${h.id}:${h.session}`;
export const sharedOn = async (db) => (await db.prepare("SELECT value FROM settings WHERE key = 'shared_passcode'").first())?.value !== 'off';
export const setShared = (db, on) => db.prepare("INSERT INTO settings (key, value) VALUES ('shared_passcode', ?1) ON CONFLICT (key) DO UPDATE SET value = ?1").bind(on ? 'on' : 'off').run();

// Turns a signed cookie back into a person, or null. "yes" is the shared passcode.
export async function whoIs(db, value) {
  if (value === 'yes') return (await sharedOn(db)) ? { id: null, name: 'Shared passcode', admin: false, archivist: false, shared: true } : null;
  const [, id, session] = String(value || '').match(/^person:(\d+):(\d+)$/) ?? [];
  if (!id) return null;
  const h = await db.prepare("SELECT id, name, login, admin, archivist, pages, email FROM herders WHERE id = ? AND session = ? AND active = 1 AND password <> ''").bind(Number(id), Number(session)).first();
  return h ? { ...h, admin: Boolean(h.admin), archivist: Boolean(h.admin || h.archivist), pages: Boolean(h.pages), shared: false } : null;
}

export const people = (db) => all(db.prepare("SELECT id, name, login, admin, archivist, pages, active, password <> '' joined, email <> '' recovers, invite_until, last_in FROM herders ORDER BY active DESC, name"));
// Returns the secret half of a link that works once. Only its fingerprint is stored.
export async function invite(db, id) {
  const token = randomBytes(24).toString('hex');
  await db.prepare('UPDATE herders SET invite_hash = ?, invite_until = ? WHERE id = ?').bind(sha(token), new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString(), id).run();
  return token;
}
export async function addPerson(db, name, admin) {
  const { id } = await db.prepare('INSERT INTO herders (name, admin, created_at) VALUES (?, ?, ?) RETURNING id').bind(name, admin ? 1 : 0, new Date().toISOString()).first();
  return { id, token: await invite(db, id) };
}
export const findInvite = (db, token) => db.prepare('SELECT id, name, login, email FROM herders WHERE invite_hash = ? AND invite_until > ? AND active = 1').bind(sha(token), new Date().toISOString()).first();

const passwordProblem = (password) => (password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters for the password.` : password.length > 200 ? 'That password is too long.' : '');
// Returns the person, or a message saying what to fix. Setting a password signs out everywhere else, and ends any links.
export async function setPassword(db, id, login, password) {
  if (!login) return 'Choose a sign-in name.';
  const weak = passwordProblem(password); if (weak) return weak;
  if (await db.prepare('SELECT 1 FROM herders WHERE login = ? AND id <> ?').bind(login, id).first()) return 'Someone already uses that sign-in name. Pick another.';
  return db.prepare('UPDATE herders SET login = ?, password = ?, session = session + 1, invite_hash = NULL, invite_until = NULL, reset_hash = NULL, last_in = ? WHERE id = ? RETURNING *')
    .bind(login, await hashPassword(password), new Date().toISOString(), id).first();
}

const admins = async (db) => (await db.prepare("SELECT count(*) n FROM herders WHERE admin = 1 AND active = 1 AND password <> ''").first()).n;
// Someone always has to be able to manage people, so the last admin can't be removed.
export async function setPerson(db, id, change) {
  const h = await db.prepare('SELECT * FROM herders WHERE id = ?').bind(id).first();
  if (!h) return 'That person isn’t on the list any more.';
  const losing = (change.active === 0 || change.admin === 0) && h.admin && h.active && h.password;
  if (losing && await admins(db) < 2) return 'There has to be at least one admin. Make someone else an admin first.';
  // Turning someone off also signs them out and cancels their link.
  if ('active' in change) await db.prepare('UPDATE herders SET active = ?, session = session + 1, invite_hash = NULL, invite_until = NULL, reset_hash = NULL, email_hash = NULL WHERE id = ?').bind(change.active, id).run();
  if ('pages' in change) await db.prepare('UPDATE herders SET pages = ? WHERE id = ?').bind(change.pages, id).run();
  if ('archivist' in change) await db.prepare('UPDATE herders SET archivist = ? WHERE id = ?').bind(change.archivist, id).run();
  if ('admin' in change) await db.prepare('UPDATE herders SET admin = ? WHERE id = ?').bind(change.admin, id).run();
  return h;
}

// Recovery by email. As with invites, only a link's fingerprint is stored, so a copy of the database can't be used to get in.
const secretToken = () => randomBytes(32).toString('base64url'), ago = (ms) => new Date(Date.now() - ms).toISOString();

// Takes a sign-in name or a confirmed address. Returns null when there's nobody to write to, or they were sent a link just now.
export async function startReset(db, typed, allowed = () => true) {
  const h = typed && await db.prepare("SELECT id, name, login, email FROM herders WHERE active = 1 AND password <> '' AND email <> '' AND (login = ?1 OR lower(email) = lower(?1)) AND (reset_hash IS NULL OR reset_at < ?2) ORDER BY login = ?1 DESC LIMIT 1").bind(typed, ago(5 * 60_000)).first();
  if (!h || !allowed(h)) return null;
  const token = secretToken();
  await db.prepare('UPDATE herders SET reset_hash = ?, reset_at = ? WHERE id = ?').bind(sha(token), new Date().toISOString(), h.id).run();
  return { ...h, token };
}
export const findReset = (db, token) => db.prepare("SELECT id, name, login FROM herders WHERE reset_hash = ? AND reset_at > ? AND active = 1 AND password <> ''").bind(sha(token), ago(RESET_MINUTES * 60_000)).first();
// Returns the person, a message saying what to fix, or null when the link is no good. The link is used up before anything changes.
export async function finishReset(db, token, password) {
  const weak = passwordProblem(password); if (weak && await findReset(db, token)) return weak;
  const h = await db.prepare("UPDATE herders SET reset_hash = NULL WHERE reset_hash = ? AND reset_at > ? AND active = 1 AND password <> '' RETURNING id, login").bind(sha(token), ago(RESET_MINUTES * 60_000)).first();
  return h ? setPassword(db, h.id, h.login, password) : null;
}

// A new address waits until someone opens the link sent there. An empty one takes the address off right away.
export async function startEmail(db, id, email) {
  if (!email) { await db.prepare("UPDATE herders SET email = '', email_new = '', email_hash = NULL, reset_hash = NULL WHERE id = ?").bind(id).run(); return ''; }
  const token = secretToken();
  await db.prepare('UPDATE herders SET email_new = ?, email_hash = ?, email_until = ? WHERE id = ?').bind(email, sha(token), new Date(Date.now() + EMAIL_HOURS * 3600_000).toISOString(), id).run();
  return token;
}
export const findEmail = (db, token) => db.prepare('SELECT id, name, login, email, email_new FROM herders WHERE email_hash = ? AND email_until > ? AND active = 1').bind(sha(token), new Date().toISOString()).first();
// Returns who they were before the change, or a message, or null when the link is no good.
export async function finishEmail(db, token) {
  const h = await findEmail(db, token); if (!h) return null;
  if (await db.prepare('SELECT 1 FROM herders WHERE lower(email) = lower(?) AND id <> ?').bind(h.email_new, h.id).first()) return 'Another songherder already uses that address. Each person needs their own.';
  await db.prepare("UPDATE herders SET email = email_new, email_new = '', email_hash = NULL, reset_hash = NULL WHERE id = ?").bind(h.id).run();
  return h;
}
