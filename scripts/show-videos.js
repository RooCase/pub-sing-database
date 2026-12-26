// Used once, on Roo's OK (Dec 24, 2026): confirms the very likely recordings, read through by hand, and shows recordings to everyone.
import { openDatabase } from '../src/sqlite-d1.js';
import { answerVideo, setVideosPublic, videoList } from '../src/videos.js';
import { record } from '../src/audit.js';
const [path, save] = process.argv.slice(2); if (save !== '--save') { console.log('Usage: node scripts/show-videos.js <db> --save'); process.exit(1); }
// More than one song has these titles, so they wait for someone who knows.
const db = openDatabase(path), me = { name: 'Claude, for Roo' }, wait = new Set(['7hTTQfyU1N4', 'y2QP1Alr5bE']); let n = 0;
for (const v of await videoList(db)) if (v.sure && !v.answer && v.key && !wait.has(v.id)) { await answerVideo(db, v.id, 'yes', v.key, me.name); n++; }
await setVideosPublic(db, true); await record(db, me, `Matched ${n} recordings to songs, and turned on recordings for everyone`); console.log(n, 'confirmed');
