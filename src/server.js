// Serves the app on this machine for the Cloudflare tunnel. Listens on localhost only.
import { startHelper } from './helper.js';
import { songPairsNow } from './pairs.js';
import { unclear } from './who.js';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { setAssetBase } from './assets.js';
import { openDatabase } from './sqlite-d1.js';
import app from './index.js';
import { deliverQueue } from './mail.js';

const { PUBLIC_ORIGIN, HERDER_PASSCODE, SESSION_SECRET, DB_PATH = 'data/pubsings.db', PORT = '8788' } = process.env;
if (!PUBLIC_ORIGIN || !HERDER_PASSCODE || !SESSION_SECRET) throw new Error('Set PUBLIC_ORIGIN, HERDER_PASSCODE and SESSION_SECRET');
const env = { DB: openDatabase(DB_PATH), HERDER_PASSCODE, SESSION_SECRET };
for (const k of ['SMTP2GO_API_KEY', 'SMTP2GO_URL', 'MAIL_FROM', 'MAIL_REPLY_TO', 'MAIL_DAILY_LIMIT', 'MAIL_SIGNUPS', 'CONTACT_EMAIL']) if (process.env[k]) env[k] = process.env[k];

// How many days since a backup last fully worked. Off when BACKUP_DIR isn't set.
if (process.env.BACKUP_DIR) env.backupAge = () => {
  try { return (Date.now() - statSync(`${process.env.BACKUP_DIR}/last-ok`).mtimeMs) / 86_400_000; } catch { return Infinity; }
};

const site = new Hono();
site.use(async (c, next) => {
  if (c.req.header('x-forwarded-proto') === 'http') {
    const { pathname, search } = new URL(c.req.url);
    return c.redirect(PUBLIC_ORIGIN + pathname + search, 308);
  }
  await next();
});
// Files are served under a version made from their contents, which caches may keep for good.
const digest = createHash('sha256');
for (const f of readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`).sort()) digest.update(f).update(readFileSync(f));
const base = `/v-${digest.digest('hex').slice(0, 10)}`;
setAssetBase(base);
site.use(`${base}/*`, serveStatic({ root: './public', rewriteRequestPath: (p) => p.slice(base.length), onFound: (_, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable') }));
site.use(serveStatic({ root: './public', onFound: (_, c) => c.header('Cache-Control', 'no-cache') }));
site.all('*', (c) => {
  // The tunnel arrives as plain http, so restore the public address for cookies, origin checks and RSS links.
  const { pathname, search } = new URL(c.req.url);
  const { method, headers, body } = c.req.raw;
  const hasBody = method !== 'GET' && method !== 'HEAD';
  return app.fetch(new Request(PUBLIC_ORIGIN + pathname + search, { method, headers, ...(hasBody && { body, duplex: 'half' }) }), env);
});
serve({ fetch: site.fetch, hostname: '127.0.0.1', port: Number(PORT) }, (i) => console.log(`Listening on 127.0.0.1:${i.port} for ${PUBLIC_ORIGIN}`));

// Slow lookups run on another core. These two get ready now, so the first songherder to look doesn't wait.
startHelper(env.DB, DB_PATH);
songPairsNow(env.DB).then(() => unclear(env.DB)).catch((e) => console.error(e));

// Picks up anything left queued by a restart, an outage or the daily limit.
const sweep = () => deliverQueue(env, PUBLIC_ORIGIN).catch((e) => console.error(e));
sweep();
setInterval(sweep, 60_000);
