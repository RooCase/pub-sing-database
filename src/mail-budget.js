// How many setlist emails can go out now. The SMTP2GO account is shared with the Morris roster, so its share is kept back.
import { chicagoToday } from './text.js';

// Its quarterly mailing has gone out on the 1st or 2nd, about 165 emails in a day. Setlists wait those days and one more.
export const MORRIS = { usual: 100, mailing: 250, starts: ['01-01', '04-01', '07-01', '10-01'], days: 3 };
const FREE_MONTH = 1000; // Only used until SMTP2GO tells us what the plan allows.
export const SIGNUPS_A_MONTH = 20; // Kept back so people can still sign up when setlists have used the rest.

const today = (env) => env.MAIL_TODAY ?? chicagoToday();
const plus = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mailings = (from, to) => { const list = []; for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) for (const d of MORRIS.starts) if (`${y}-${d}` >= from && `${y}-${d}` <= to) list.push(`${y}-${d}`); return list; };

// The plan's month: when it starts and ends, and what the whole account has sent. Asked for at most every few minutes.
const kept = new WeakMap();
async function usage(env, ask) {
  const had = kept.get(env.DB);
  if (had && had.until > Date.now()) return had.value;
  const { status, data } = await ask(env, '/stats/email_cycle', {}, 5000), n = (x) => Number.isFinite(Number(x)) ? Number(x) : null;
  const value = status === 200 && data?.cycle_start && data.cycle_end && n(data.cycle_max) ? { start: String(data.cycle_start), end: String(data.cycle_end).slice(0, 10), used: n(data.cycle_used) ?? 0, max: n(data.cycle_max) } : null;
  kept.set(env.DB, { value, until: Date.now() + (value ? 300_000 : 60_000) });
  return value;
}
export const forgetUsage = (env) => kept.delete(env.DB);

export async function budget(env, ask) {
  const now = today(env), u = await usage(env, ask), from = u ? new Date(/(Z|[+-]\d\d:?\d\d)$/.test(u.start) ? u.start.replace(' ', 'T') : `${u.start.replace(' ', 'T')}Z`).toISOString() : `${plus(now, -31)}T00:00:00.000Z`;
  const ours = (await env.DB.prepare('SELECT coalesce(sum(count), 0) n FROM mail_log WHERE at >= ?').bind(from).first()).n;
  // Without the real month, a mailing up to a month either way might fall in it.
  const reserve = mailings(u ? from.slice(0, 10) : plus(now, -31), u ? u.end : plus(now, 31)).length ? MORRIS.mailing : MORRIS.usual;
  const morris = u ? Math.max(0, u.used - ours) : 0, room = Math.max(0, (u?.max ?? FREE_MONTH) - ours - Math.max(reserve, morris));
  const [busy] = mailings(plus(now, 1 - MORRIS.days), now);
  return { room, lists: Math.max(0, room - SIGNUPS_A_MONTH), reserve, ends: u?.end ?? '', resumes: busy ? plus(busy, MORRIS.days) : '' };
}
