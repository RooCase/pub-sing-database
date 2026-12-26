// Starts the background worker and passes it jobs. If it stops, whoever was waiting is told, and a new one starts.
import { Worker } from 'node:worker_threads';
import { useHelper } from './aside.js';

export function startHelper(db, path, { file = new URL('./worker.js', import.meta.url), patience = 20_000, rest = 5000 } = {}) {
  let worker = null, last = 0, closed = false; const waiting = new Map();
  const failAll = (why) => { for (const { no, timer } of waiting.values()) { clearTimeout(timer); no(new Error(why)); } waiting.clear(); };
  const start = () => {
    if (closed) return;
    const mine = worker = new Worker(file, { workerData: { path } }); mine.unref();
    mine.on('message', ({ id, out, error }) => { const w = waiting.get(id); if (!w) return; waiting.delete(id); clearTimeout(w.timer); if (error) w.no(new Error(error)); else w.yes(out); });
    mine.on('error', (e) => console.error('Background worker stopped:', e));
    mine.on('exit', () => { if (worker !== mine) return; worker = null; failAll('it stopped'); setTimeout(start, rest).unref(); });
  };
  const helper = {
    ask: (job, args) => new Promise((yes, no) => {
      if (!worker) { no(new Error('not running')); return; }
      const id = ++last;
      // One that has gone quiet is replaced.
      const timer = setTimeout(() => { waiting.delete(id); no(new Error('took too long')); worker?.terminate(); }, patience);
      waiting.set(id, { yes, no, timer }); worker.postMessage({ id, job, args });
    }),
    stop: () => { closed = true; return worker?.terminate(); },
  };
  start(); useHelper(db, helper);
  return helper;
}
