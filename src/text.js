import { PAUSE_NAMES } from '../public/setlist-text.js';
export { songKey } from '../public/setlist-text.js';
// A song that carries its writer in its title doesn't need the same credit after it.
export const shownCredit = (r) => (r.credit && r.song?.toLowerCase().endsWith(`(${r.credit.toLowerCase()})`) ? '' : r.credit ?? '');

// Setting up a date format is slow, so each one is made once and used for every date on a page.
export const dateFormat = (options) => {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
  return (date) => { const day = new Date(`${date}T12:00:00Z`); return Number.isNaN(day.getTime()) ? 'Invalid Date' : format.format(day); };
};
export const longDate = dateFormat({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

export const chicagoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

export const paragraphs = (s) => s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

export const escapeXml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function facebookText({ intro, rows }) {
  const lines = rows.map((r) => `${r.after_break ? `${PAUSE_NAMES[r.after_break].toUpperCase()}\n\n` : ''}${r.singer ? `${r.singer} – ` : ''}${r.song}${shownCredit(r) ? ` (${r.credit})` : ''}${r.comment ? `\n${r.comment}` : ''}`);
  return [...paragraphs(intro), 'Who sang what was as follows:', ...lines].join('\n\n');
}

export function rssFeed(origin, lists) {
  const items = lists.map((l) => {
    const url = `${origin}/setlists/${l.slug}/${l.date}`;
    const body = paragraphs(l.intro).map((p) => `<p>${escapeXml(p)}</p>`).join('') + '<ol>' +
      l.rows.map((r, i) => `${r.after_break ? `</ol><p>${PAUSE_NAMES[r.after_break]}</p><ol start="${i + 1}">` : ''}<li>${r.singer ? `${escapeXml(r.singer)} – ` : ''}<em>${escapeXml(r.song)}</em>${shownCredit(r) ? ` (${escapeXml(r.credit)})` : ''}${r.comment ? `<br>${escapeXml(r.comment)}` : ''}</li>`).join('') + '</ol>';
    return `<item><title>${escapeXml(l.title)}</title><link>${escapeXml(url)}</link><guid isPermaLink="true">${escapeXml(url)}</guid>` +
      `<pubDate>${new Date(l.published_at).toUTCString()}</pubDate><category>${escapeXml(l.name)}</category><description>${escapeXml(body)}</description></item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Twin Cities Pub Sings: setlists</title><link>${escapeXml(origin)}/</link>
<description>Who sang what at the Twin Cities Pub Sings.</description><language>en-us</language>
<atom:link href="${escapeXml(origin)}/feed.xml" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel></rss>
`;
}

export const place = (venue) => (venue === 'Zoom' ? 'on Zoom' : `at ${venue}`);

// Other sites' searches want a plain title: straight quotes, no notes in brackets, and one song of a medley.
// Places likely to have the words to a newer song. The writer's name helps when a title is common.
export function findWords(song, writer = '') {
  const title = song.replace(/\s*\([^)]*\)\s*$/, '').replace(/["“”]/g, ''), by = /^\s*(trad|anon|unknown)/i.test(writer) ? '' : writer.replace(/^(words|lyrics|poem|by)\b:?\s*(by\s+)?/i, '').split(/[;,(/]| and | & /)[0].trim();
  return [['Genius', `https://genius.com/search?${new URLSearchParams({ q: `${title} ${by}`.trim() })}`], ['the web', `https://duckduckgo.com/?${new URLSearchParams({ q: `"${title}" ${by ? `${by} ` : ''}lyrics` })}`]];
}
export function lookups(song) {
  const plain = song.replace(/[‘’ʼ]/g, "'").replace(/[“”"]/g, '');
  const bare = plain.replace(/\s*[([{][^)\]}]*[)\]}]?/g, ' ').split(/\s*\/\s*/).find((x) => x.trim()) ?? '';
  const title = (bare.replace(/\s+/g, ' ').replace(/^[\s.,;:!?*-]+|[\s.,;:!?*-]+$/g, '') || plain.trim());
  return [
    ['Mudcat', `https://mudcat.org/@NewSSResults.cfm?${new URLSearchParams({ query: title, DTSearch: '1', ForumSearch: '1' })}`],
    ['Mainly Norfolk', `https://mainlynorfolk.info/folk/songs/search.php?${new URLSearchParams({ song: title })}`],
  ];
}
