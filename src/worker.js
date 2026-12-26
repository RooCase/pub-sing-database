// The background worker. It has its own connection to the database, for looking only, and answers the jobs below.
import { parentPort, workerData } from 'node:worker_threads';
import { songMatches, songPairs } from './pairs.js';
import { openDatabase } from './sqlite-d1.js';
import { singerPairs } from './tidy.js';
import { unclear, unclearFor } from './who.js';

const db = openDatabase(workerData.path, { lookOnly: true });
const JOBS = { songPairs, songMatches, singerPairs, unclear, unclearFor };
parentPort.on('message', async ({ id, job, args }) => {
  try { parentPort.postMessage({ id, out: await JOBS[job](db, ...args) }); } catch (e) { parentPort.postMessage({ id, error: e.message || String(e) }); }
});
