import test from 'node:test';
import assert from 'node:assert/strict';
import { aside } from '../src/aside.js';
import { batched } from '../src/batch.js';
import { startHelper } from '../src/helper.js';

const rest = (ms) => new Promise((go) => setTimeout(go, ms));
// Tests share a busy computer, so these wait for something to happen rather than for a set time.
const until = async (ready, most = 20_000) => { const end = Date.now() + most; while (!(await ready())) { assert.ok(Date.now() < end, 'took too long'); await rest(25); } };
const quiet = async (work) => { const was = console.error; console.error = () => {}; try { return await work(); } finally { console.error = was; } };
const bad = (o) => { const db = {}; return { db, helper: startHelper(db, '', { file: new URL('./bad-worker.js', import.meta.url), ...o }) }; };

test('with no worker, the work is done in place', async () => assert.equal(await aside({}, 'x', [], () => 'here'), 'here'));
test('a worker that crashes, errors or goes quiet is covered for, then replaced', () => quiet(async () => {
  const { db, helper } = bad({ patience: 4000, rest: 50 }), works = async () => (await aside(db, 'ok', [], () => 'here')) === 'fine';
  await until(works);
  assert.equal(await aside(db, 'error', [], () => 'here'), 'here');
  for (const job of ['crash', 'silent']) {
    assert.equal(await aside(db, job, [], () => 'here'), 'here');
    await until(works);
  }
  await helper.stop();
}));
test('fixes made one after another share one recalculation', () => quiet(async () => {
  const { db, helper } = bad({}); let version = 1, runs = 0; db.stamp = () => version;
  const ask = (o) => batched(db, 'list', async () => { runs++; return [`v${version}`]; }, (l) => [...l, 'trimmed'], { pause: 1000, longest: 2500, ...o });
  assert.deepEqual(await ask(), ['v1']); assert.deepEqual(await ask(), ['v1']); assert.equal(runs, 1);
  version = 2; assert.deepEqual(await ask(), ['v1', 'trimmed']); version = 3; assert.deepEqual(await ask(), ['v1', 'trimmed']); assert.equal(runs, 1);
  await until(() => runs === 2); assert.deepEqual(await ask(), ['v3']);
  // Steady work can't put it off for good.
  await until(async () => { version++; await ask(); return runs >= 3; });
  version++; assert.deepEqual(await ask({ fresh: true }), [`v${version}`]);
  await helper.stop();
}));
test('with no worker, a list is never out of date', async () => { let n = 0; const db = {}; const ask = () => batched(db, 'list', async () => ++n, () => 'old'); assert.deepEqual([await ask(), await ask()], [1, 2]); });
