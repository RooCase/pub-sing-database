// Adds videos from a saved list, with a guess at the song. Safe to run again: known videos are left alone.
//   node scripts/load-videos.js data/videos/<list>.json <db> --save
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/sqlite-d1.js';
import { addVideos } from '../src/videos.js';
const [file, path, save] = process.argv.slice(2); if (save !== '--save') { console.log('Usage: node scripts/load-videos.js <list.json> <db> --save'); process.exit(1); }
const db = openDatabase(path), { channel, videos } = JSON.parse(readFileSync(file, 'utf8'));
console.log(await addVideos(db, videos, channel), 'videos added.', JSON.stringify(await db.prepare("SELECT count(*) total, count(song_id) matched, sum(sure) sure FROM videos").first()));
