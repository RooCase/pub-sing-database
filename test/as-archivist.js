// Makes an archivist and returns what they'd type to sign in.
import { addPerson, setPassword, setPerson } from '../src/accounts.js';
let n = 0;
export async function archivist(db) {
  const login = `archivist${++n}`, { id } = await addPerson(db, login, false);
  await setPassword(db, id, login, 'long enough pass'); await setPerson(db, id, { archivist: 1 });
  return { login, password: 'long enough pass' };
}
