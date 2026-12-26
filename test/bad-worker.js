import { parentPort } from 'node:worker_threads';
parentPort.on('message', ({ id, job }) => { if (job === 'crash') process.exit(1); if (job === 'error') parentPort.postMessage({ id, error: 'no good' }); if (job === 'ok') parentPort.postMessage({ id, out: 'fine' }); });
