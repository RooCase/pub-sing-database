// Saves the channel's full public video list to data/videos. It changes nothing on the site; load-videos.js does that.
//   node --env-file=.env.youtube scripts/fetch-videos.js [file]
import { writeFileSync } from 'node:fs';
import { readChannel } from '../src/youtube.js';
const read = new Date().toISOString().slice(0, 10), file = process.argv[2] ?? `data/videos/saltydogshanty-full-${read}.json`, { count, videos } = await readChannel('@Saltydogshanty', process.env.YOUTUBE_API_KEY, process.env.YOUTUBE_URL);
writeFileSync(file, JSON.stringify({ channel: 'https://www.youtube.com/@Saltydogshanty', read, videos }, null, 1));
console.log(`${videos.length} videos saved to ${file}. YouTube counts ${count} on the channel.`);
