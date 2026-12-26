// Reads a channel's public videos through YouTube's official API, 50 at a time. The key goes in a header, never in an address.
const API = 'https://www.googleapis.com/youtube/v3';
export async function ask(path, query, key, base = API) {
  const r = await fetch(`${base}/${path}?${new URLSearchParams(query)}`, { headers: { 'X-Goog-Api-Key': key }, signal: AbortSignal.timeout(20000) }), d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`YouTube said: ${String(d.error?.message ?? `status ${r.status}`).replace(/<[^>]*>/g, '')}`);
  return d;
}
// YouTube's times are in UTC. A video posted late on a Monday night here should say Monday.
const localDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
async function pages(path, query, key, base) {
  const out = []; let pageToken = '';
  do { const d = await ask(path, { ...query, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, key, base); out.push(...(d.items ?? [])); pageToken = d.nextPageToken ?? ''; } while (pageToken);
  return out;
}
export async function readChannel(handle, key, base = API) {
  const [ch] = (await ask('channels', { part: 'contentDetails,statistics', forHandle: handle }, key, base)).items ?? []; if (!ch) throw new Error(`No channel called ${handle}.`);
  const videos = new Map();
  for (const { snippet: s, contentDetails: d } of await pages('playlistItems', { part: 'snippet,contentDetails', playlistId: ch.contentDetails.relatedPlaylists.uploads }, key, base))
    if (d?.videoPublishedAt) videos.set(d.videoId, { id: d.videoId, title: s.title, posted: localDay(d.videoPublishedAt), about: s.description ?? '', lists: [] });
  // Playlists can hint at the venue. They can also hold other people's videos, which are left out.
  for (const p of await pages('playlists', { part: 'snippet', channelId: ch.id }, key, base)) for (const x of await pages('playlistItems', { part: 'contentDetails', playlistId: p.id }, key, base)) videos.get(x.contentDetails.videoId)?.lists.push(p.snippet.title);
  return { count: Number(ch.statistics?.videoCount ?? 0), videos: [...videos.values()] };
}
