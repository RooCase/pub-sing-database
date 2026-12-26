// Hands slow lookups to the background worker, when there is one, so other people's pages don't wait for them.
// Without a worker, or if it fails, the work is done right here instead.
const helpers = new WeakMap();
export const useHelper = (db, helper) => helpers.set(db, helper);
export const hasHelper = (db) => helpers.has(db);
export async function aside(db, job, args, here) {
  const helper = helpers.get(db);
  if (!helper) return here();
  try { return await helper.ask(job, args); } catch (e) { console.error(`Background worker, ${job}: ${e.message}. Doing it here.`); return here(); }
}
