// Remembers something worked out from the database until anything in it changes, so a page doesn't reread every credit.
const books = new WeakMap();
export async function keep(db, name, make) {
  const at = db.stamp();
  if (books.get(db)?.at !== at) books.set(db, { at, made: new Map() });
  const { made } = books.get(db);
  if (!made.has(name)) made.set(name, make());
  try { return await made.get(name); } catch (e) { made.delete(name); throw e; }
}
