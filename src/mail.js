import { PAUSE_NAMES } from '../public/setlist-text.js';
import { longDate, paragraphs, place, escapeXml as esc, shownCredit } from './text.js';
import { budget, forgetUsage } from './mail-budget.js';

const HOUR = 3600_000;
const BATCH = 50; // Small, because if a reply is lost we can't tell who in the batch got theirs.
const CONFIRM_RESERVE = 10; // Kept back each day so signups still work on a big sending day.
const UNSUBSCRIBE = '{{unsubscribe}}';

export const mailOn = (env) => Boolean(env.SMTP2GO_API_KEY && env.MAIL_FROM);
// Signups stay closed until someone opens them, so email can be tested first.
export const signupsOn = (env) => mailOn(env) && env.MAIL_SIGNUPS === 'on';
const token = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
const ago = (ms) => new Date(Date.now() - ms).toISOString();

const page = (body) => `<!doctype html><html lang="en"><body style="margin:0;padding:24px 16px;background:#fff;color:#1b211e;font:16px/1.55 Georgia,serif"><div style="max-width:560px;margin:0 auto">${body}</div></body></html>`;

// `list.rows` must already carry the names singers want shown.
export function setlistEmail(origin, list) {
  const url = `${origin}/setlists/${list.slug}/${list.date}`, where = `${longDate(list.date)} ${place(list.venue)}`;
  const html = page(`<p style="margin:0;color:#5a655f">${esc(where)}</p><h1 style="font-size:24px;line-height:1.3;margin:4px 0 20px">${esc(list.title)}</h1>
${paragraphs(list.intro).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}
<ol style="padding-left:28px;margin:24px 0">${list.rows.map((r, i) => `${r.after_break ? `</ol><p style="margin:24px 0;color:#5a655f">${PAUSE_NAMES[r.after_break]}</p><ol start="${i + 1}" style="padding-left:28px;margin:24px 0">` : ''}<li style="margin:0 0 12px"><strong>${esc(r.song)}</strong>${r.singer ? `, ${esc(r.singer)}` : ''}${shownCredit(r) ? `<br><span style="color:#5a655f;font-size:14px">${esc(r.credit)}</span>` : ''}${r.comment ? `<br><em style="font-size:14px">${esc(r.comment)}</em>` : ''}</li>`).join('')}</ol>
<p><a href="${esc(url)}" style="color:#213f8f">See this setlist on the website</a></p>
<p style="margin-top:32px;padding-top:16px;border-top:1px solid #ccd3cf;color:#5a655f;font-size:14px">You signed up for Twin Cities Pub Sings setlists. <a href="${UNSUBSCRIBE}" style="color:#5a655f">Unsubscribe</a></p>`);
  const text = [where, list.title, ...paragraphs(list.intro),
    list.rows.map((r, i) => `${r.after_break ? `\n${PAUSE_NAMES[r.after_break]}\n\n` : ''}${i + 1}. ${r.song}${r.singer ? `, ${r.singer}` : ''}${shownCredit(r) ? ` (${r.credit})` : ''}${r.comment ? `\n   ${r.comment}` : ''}`).join('\n'),
    url, `You signed up for Twin Cities Pub Sings setlists.\nUnsubscribe: ${UNSUBSCRIBE}`].join('\n\n');
  return { subject: list.title, html, text };
}

// SMTP2GO has no way to say "only if you haven't already", so the answer matters: `lost` means it may have gone out.
async function post(env, path, body, wait = 20_000) {
  let res;
  try {
    res = await fetch(`${env.SMTP2GO_URL ?? 'https://api.smtp2go.com/v3'}${path}`, {
      method: 'POST', signal: AbortSignal.timeout(wait),
      headers: { 'X-Smtp2go-Api-Key': env.SMTP2GO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
    });
  } catch (e) { return { status: 0, lost: !['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(e?.cause?.code), why: 'network' }; }
  const reply = await res.json().catch(() => null), data = reply?.data, bad = data?.error_code || data?.error ? data : reply ?? {}, status = res.status;
  if (status === 200 && data && !data.error_code) return { status, data };
  const text = `${bad.error_code ?? ''} ${bad.error ?? ''}`, field = String(bad.field_validation_errors?.fieldname ?? '');
  const why = status === 200 || status >= 500 ? 'unclear' : status === 429 || /quota|limit/i.test(text) ? 'quota' : (field && !/sender/i.test(field)) || (!field && /NON_VALIDATING/.test(text)) ? 'content' : 'refused';
  return { status, lost: why === 'unclear', why, code: bad.error_code ?? '' };
}
const message = (env, to, mail, headers = {}) => ({ sender: env.MAIL_FROM, to: [to], subject: mail.subject, html_body: mail.html, text_body: mail.text,
  custom_headers: Object.entries({ ...(env.MAIL_REPLY_TO && { 'Reply-To': env.MAIL_REPLY_TO }), ...headers }).map(([header, value]) => ({ header, value })) });
// One email, right away.
async function sendOne(env, to, mail, headers) {
  const res = await post(env, '/email/send', message(env, to, mail, headers)), ok = res.status === 200 && !(res.data.failed > 0);
  if (ok) await logSent(env, 1).run(); else console.error(`Email not sent: status ${res.status} ${res.why ?? ''} ${res.code ?? ''}`);
  return { ok, ...res };
}
const roomNow = (env) => budget(env, post);
const logSent = (env, count) => env.DB.prepare('INSERT INTO mail_log (at, count) VALUES (?, ?)').bind(new Date().toISOString(), count);
async function sentToday(env) {
  return (await env.DB.prepare('SELECT coalesce(sum(count), 0) n FROM mail_log WHERE at > ?').bind(ago(24 * HOUR)).first()).n;
}
const dailyLimit = (env) => Number(env.MAIL_DAILY_LIMIT ?? 150);

// Signing up

export const looksLikeEmail = (s) => s.length <= 254 && /^[^\s@<>"(),:;\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s);

// The page says the same thing whatever happens here, so it can't reveal who's on the list.
export async function requestSignup(env, origin, email) {
  await env.DB.prepare(`DELETE FROM subscribers WHERE status = 'pending' AND confirm_sent_at < ?`).bind(ago(72 * HOUR)).run();
  const existing = await env.DB.prepare('SELECT * FROM subscribers WHERE email = ?').bind(email).first();
  if (existing && (existing.status === 'active' || existing.confirm_sent_at > ago(HOUR / 6))) return true;
  if (await sentToday(env) >= dailyLimit(env) || !(await roomNow(env)).room) return false;
  const confirm = token();
  await env.DB.prepare(`INSERT INTO subscribers (email, confirm_token, unsubscribe_token, confirm_sent_at) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT (email) DO UPDATE SET confirm_token = ?2, confirm_sent_at = ?4 WHERE status = 'pending'`).bind(email, confirm, token(), new Date().toISOString()).run();
  const url = `${origin}/confirm/${confirm}`;
  const { ok } = await sendOne(env, email, {
    subject: 'Confirm your Twin Cities Pub Sings signup',
    html: page(`<p>Someone, hopefully you, asked to get Twin Cities Pub Sings setlists at this address.</p><p><a href="${url}" style="color:#213f8f">Confirm your signup</a></p><p style="color:#5a655f;font-size:14px">The link works for 3 days. If this wasn’t you, ignore this email and you won’t hear from us again.</p>`),
    text: `Someone, hopefully you, asked to get Twin Cities Pub Sings setlists at this address.\n\nConfirm your signup: ${url}\n\nThe link works for 3 days. If this wasn’t you, ignore this email and you won’t hear from us again.`,
  });
  if (ok) return true;
  await env.DB.prepare(`DELETE FROM subscribers WHERE confirm_token = ? AND status = 'pending'`).bind(confirm).run();
  return false;
}
export const findSignup = (db, t) => db.prepare(`SELECT * FROM subscribers WHERE confirm_token = ? AND (status = 'active' OR confirm_sent_at > ?)`).bind(t, ago(72 * HOUR)).first();
export const confirmSignup = (db, t) => db.prepare(`UPDATE subscribers SET status = 'active', confirmed_at = ? WHERE confirm_token = ? AND status = 'pending' AND confirm_sent_at > ?`).bind(new Date().toISOString(), t, ago(72 * HOUR)).run();
export const unsubscribe = (db, t) => db.prepare('DELETE FROM subscribers WHERE unsubscribe_token = ?').bind(t).run();

// Sending setlists

export async function queueMailing(env, setlistId, mail) {
  const mine = 'SELECT id FROM mailings WHERE setlist_id = ?';
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO mailings (setlist_id, subject, html, text, created_at) SELECT id, ?, ?, ?, ? FROM setlists WHERE id = ? AND status = 'published' ON CONFLICT DO NOTHING`)
      .bind(mail.subject, mail.html, mail.text, new Date().toISOString(), setlistId),
    // Only fills a new mailing, so pressing send twice can't add people or repeat anything.
    env.DB.prepare(`INSERT INTO deliveries (mailing_id, subscriber_id) SELECT m.id, s.id FROM (${mine}) m, subscribers s WHERE s.status = 'active' AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.mailing_id = m.id)`).bind(setlistId),
  ]);
}

// Who gets messages from the contact page.
export const MAX_CONTACTS = 8;
export const contactPeople = async (db) => (await db.prepare('SELECT id, name, email FROM contact_people ORDER BY name COLLATE NOCASE').all()).results;
// Returns a sentence when something's wrong.
export async function addContact(db, name, email) {
  if (!name) return 'Fill in a name.';
  if (!looksLikeEmail(email)) return 'That doesn’t look like an email address. Check it and try again.';
  const list = await contactPeople(db);
  if (list.some((p) => p.email.toLowerCase() === email.toLowerCase())) return 'That address is already on the list.';
  if (list.length >= MAX_CONTACTS) return `The list can have up to ${MAX_CONTACTS} people. Remove someone first.`;
  await db.prepare('INSERT INTO contact_people (name, email, added_at) VALUES (?, ?, ?)').bind(name, email, new Date().toISOString()).run();
}
export async function removeContact(db, id) {
  const p = await db.prepare('SELECT name FROM contact_people WHERE id = ?').bind(id).first();
  if (p) await db.prepare('DELETE FROM contact_people WHERE id = ?').bind(id).run();
  return p;
}
// Passes on a message to everyone on that list, each in their own email. Replying answers the person who wrote. True once anyone has been sent it.
export async function sendContact(env, { name, email, message: words }) {
  const list = await contactPeople(env.DB);
  if (!list.length || await sentToday(env) + list.length > dailyLimit(env) || (await roomNow(env)).room < list.length) return false;
  const names = list.map((p) => p.name), who = names.length > 1 ? `This went to ${names.slice(0, -1).join(', ')} and ${names.at(-1)}. ` : '';
  const text = `${name} (${email}) wrote on the Pub Sings website:\n\n${words}\n\n${who}Reply to this email to answer ${name}.`;
  const mail = { subject: `Pub Sings question from ${name}`, text, html: page(paragraphs(text).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')) };
  let sent = false;
  for (const p of list) if ((await sendOne(env, p.email, mail, { 'Reply-To': email })).ok) sent = true;
  return sent;
}
// Sends one copy to one address, so a songherder can see it in a real inbox. It isn't a mailing: nobody else gets it, and the night can still be emailed.
export async function sendTest(env, origin, mail, email) {
  if (await sentToday(env) >= dailyLimit(env) || !(await roomNow(env)).room) return 'limit';
  const url = `${origin}/unsubscribe/test`, { ok, why } = await sendOne(env, email, { subject: `Test: ${mail.subject}`, html: mail.html.replaceAll(UNSUBSCRIBE, url), text: mail.text.replaceAll(UNSUBSCRIBE, url) });
  return ok ? 'sent' : why === 'quota' ? 'limit' : why === 'refused' ? 'refused' : 'failed';
}

export async function mailingStatus(env, setlistId) {
  const active = (await env.DB.prepare(`SELECT count(*) n FROM subscribers WHERE status = 'active'`).first()).n;
  const mailing = await env.DB.prepare('SELECT * FROM mailings WHERE setlist_id = ?').bind(setlistId).first();
  const counts = { queued: 0, sent: 0, failed: 0, unknown: 0 };
  if (mailing) for (const r of (await env.DB.prepare('SELECT status, count(*) n FROM deliveries WHERE mailing_id = ? GROUP BY status').bind(mailing.id).all()).results) counts[r.status] = r.n;
  return { on: mailOn(env), active, mailing, counts, ...(mailOn(env) && { budget: await roomNow(env) }), error: (await env.DB.prepare('SELECT error FROM mail_state').first()).error };
}

// Tries again for the people an earlier send may have missed. Only a songherder can decide that, since some could get two.
export const sendAgain = (db, setlistId) => db.prepare(`UPDATE deliveries SET status = 'queued', batch_key = NULL, batched_at = NULL WHERE status IN ('unknown', 'failed') AND subscriber_id IS NOT NULL AND mailing_id IN (SELECT id FROM mailings WHERE setlist_id = ?)`).bind(setlistId).run();

let running = false;
// Sends whatever is queued, up to the daily limit. Safe to call at any time.
export async function deliverQueue(env, origin) {
  if (!mailOn(env) || running) return;
  running = true;
  try { while (await deliverBatch(env, origin)); } finally { running = false; }
}

async function deliverBatch(env, origin) {
  const db = env.DB, now = new Date().toISOString();
  if ((await db.prepare('SELECT retry_at FROM mail_state').first()).retry_at > now) return false;
  // `batched_at` is set only while a batch is with the mail service. Still set here means the site stopped mid-send, so it may have gone out.
  await db.prepare(`UPDATE deliveries SET status = 'unknown', batched_at = NULL WHERE status = 'queued' AND batched_at IS NOT NULL`).run();
  // Someone who left while queued is dropped.
  await db.prepare(`DELETE FROM deliveries WHERE status = 'queued' AND subscriber_id IS NULL`).run();

  const live = `status = 'queued' AND mailing_id IN (SELECT m.id FROM mailings m JOIN setlists l ON l.id = m.setlist_id WHERE l.status = 'published')`;
  const next = await db.prepare(`SELECT * FROM deliveries WHERE ${live} ORDER BY batch_key IS NULL, id LIMIT 1`).first();
  if (!next) return false;
  const month = await roomNow(env), room = Math.min(BATCH, dailyLimit(env) - CONFIRM_RESERVE - await sentToday(env), month.lists);
  if (room <= 0 || month.resumes) return false;
  // A key left from last time marks someone to be sent on their own.
  const key = next.batch_key ?? `setlist-${token()}`;
  await db.prepare(`UPDATE deliveries SET batch_key = ?1, batched_at = ?2 WHERE id = ?3 OR (?4 AND id IN (SELECT id FROM deliveries WHERE ${live} AND mailing_id = ?5 AND batch_key IS NULL ORDER BY id LIMIT ?6))`)
    .bind(key, now, next.id, next.batch_key ? 0 : 1, next.mailing_id, room).run();
  const mail = await db.prepare('SELECT * FROM mailings WHERE id = ?').bind(next.mailing_id).first();
  const people = (await db.prepare(`SELECT d.id, s.email, s.unsubscribe_token t FROM deliveries d JOIN subscribers s ON s.id = d.subscriber_id WHERE d.batch_key = ? AND d.status = 'queued' ORDER BY d.id`).bind(key).all()).results;
  const each = (list, set) => list.map((p) => db.prepare(`UPDATE deliveries SET ${set}, batched_at = NULL WHERE id = ?`).bind(p.id)), clear = db.prepare(`UPDATE mail_state SET error = '', retry_at = ''`);

  const res = await post(env, '/email/batch', { emails: people.map((p) => {
    const url = `${origin}/unsubscribe/${p.t}`;
    return message(env, p.email, { subject: mail.subject, html: mail.html.replaceAll(UNSUBSCRIBE, url), text: mail.text.replaceAll(UNSUBSCRIBE, url) }, { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  }) });
  forgetUsage(env);

  // The answer lists one id for each email, in the same order.
  if (res.status === 200 && Array.isArray(res.data) && res.data.length === people.length) {
    const took = people.filter((p, i) => res.data[i]?.email_id), not = people.filter((p) => !took.includes(p));
    await db.batch([...each(took, "status = 'sent'"), ...each(not, "status = 'failed'"), logSent(env, took.length), clear]);
    return true;
  }
  if (res.why === 'content') {
    // One bad address rejects the whole batch, so go one at a time.
    await db.batch(people.length === 1 ? each(people, "status = 'failed'") : people.map((p) => db.prepare('UPDATE deliveries SET batch_key = ?, batched_at = NULL WHERE id = ?').bind(`setlist-${token()}`, p.id)));
    return true;
  }
  const lost = res.lost || res.status === 200, wait = lost || res.why === 'network' ? HOUR / 60 : res.why === 'quota' ? HOUR : HOUR / 4;
  const error = lost ? 'The mail service’s answer got lost partway, so we can’t tell whether some people got this.' : res.why === 'quota' ? 'The mail service’s limit is reached. The rest will go out later.'
    : res.why === 'network' ? 'The mail service isn’t responding. Trying again soon.' : 'The mail service refused our key or sending address. Someone needs to check the settings.';
  console.error(`Setlist batch not sent: status ${res.status} ${res.why ?? ''} ${res.code ?? ''}`);
  // Lost ones count as sent, so the limits hold either way.
  await db.batch([...(lost ? [...each(people, "status = 'unknown'"), logSent(env, people.length)] : each(people, 'batch_key = NULL')), db.prepare('UPDATE mail_state SET error = ?, retry_at = ?').bind(error, new Date(Date.now() + wait).toISOString())]);
  return false;
}

// Emails about someone's own sign-in: a reset link, an address to confirm, or word that something changed.
const ACCOUNT = {
  reset: (o, h) => ({ subject: 'Reset your Pub Sings password', say: [`Someone, hopefully you, asked to reset the password for “${h.login}” on the Twin Cities Pub Sings website.`], link: ['Choose a new password', `${o}/reset/${h.token}`], end: 'The link works once, for an hour. If this wasn’t you, ignore this email. Your password hasn’t changed.' }),
  confirm: (o, h) => ({ subject: 'Confirm your address for Pub Sings', say: [`${h.name} asked to use this address to recover their songherder sign-in on the Twin Cities Pub Sings website.`], link: ['Confirm this address', `${o}/recovery/${h.token}`], end: 'The link works for a day. If this wasn’t you, ignore this email and nothing will change.' }),
  password: (o, h) => ({ subject: 'Your Pub Sings password was changed', say: [`The password for “${h.login}” on the Twin Cities Pub Sings website was just changed.`], link: ['If this wasn’t you, reset it now', `${o}/forgot`], end: 'If it was you, there’s nothing to do.' }),
  moved: (o, h) => ({ subject: 'Your Pub Sings recovery address was changed', say: [`This address will no longer get password reset links for “${h.login}” on the Twin Cities Pub Sings website.`], link: ['Go to the website', `${o}/login`], end: 'If this wasn’t you, reply to this email right away.' }),
};
export async function accountMail(env, origin, kind, to, h) {
  if (!mailOn(env) || !to || await sentToday(env) >= dailyLimit(env) || !(await roomNow(env)).room) { if (to) console.error(`Account email (${kind}) not sent: email is off or at its limit`); return false; }
  const { subject, say, link: [label, url], end } = ACCOUNT[kind](origin, h);
  return (await sendOne(env, to, { subject, text: [...say, `${label}: ${url}`, end].join('\n\n'),
    html: page(`${say.map((p) => `<p>${esc(p)}</p>`).join('')}<p><a href="${esc(url)}" style="color:#213f8f">${esc(label)}</a></p><p style="color:#5a655f;font-size:14px">${esc(end)}</p>`) })).ok;
}
