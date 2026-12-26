// Batches slow lists. While someone is making fix after fix, they get the last list with `trim` taking out what's settled,
// and the full list is worked out again in the background after a pause, or once a minute. Fixes themselves are saved straight away.
import { hasHelper } from './aside.js';

export const PAUSE = 10_000, LONGEST = 60_000;
const lists = new WeakMap();
export async function batched(db, name, make, trim, { fresh = false, pause = PAUSE, longest = LONGEST } = {}) {
  // Without the background worker there's no spare core to catch up on, so always work it out.
  if (!hasHelper(db)) return make();
  if (!lists.has(db)) lists.set(db, new Map());
  const mine = lists.get(db); if (!mine.has(name)) mine.set(name, {});
  const e = mine.get(name), redo = async () => { clearTimeout(e.timer); e.timer = e.since = null; const at = db.stamp(), value = await make(); e.value = value; e.at = at; return value; };
  if (fresh || !e.value) return redo();
  if (e.at === db.stamp()) return e.value;
  e.since ??= Date.now(); clearTimeout(e.timer);
  e.timer = setTimeout(() => redo().catch((x) => console.error(x)), Math.max(0, Math.min(pause, e.since + longest - Date.now()))); e.timer.unref();
  return trim(e.value);
}
