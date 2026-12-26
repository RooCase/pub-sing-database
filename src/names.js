import { splitSingers } from '../public/setlist-text.js';
import { viewer } from './viewer.js';

export { splitSingers };
export const CHOICES = {
  full: 'Full name',
  initial: 'First name, last initial',
  first: 'First name only',
  hidden: 'Not named',
};
// Used until a singer chooses, everywhere names are shown.
const DEFAULT = 'full';

// Words that stand in for a singer's name but aren't one person.
export const isPerson = (name) => !/^(everyone|everybody|all|unknown|group|friends|family|the (crew|girls|group)|kids|co|et al|_+)$/i.test(name.trim());

function showOne(name, choice) {
  if (choice === 'hidden') return 'A singer';
  if (choice === 'full') return name;
  // "Dan Baker (Duluth)" tells two people apart. What's in brackets isn't part of the name.
  const words = (name.replace(/\s*\([^)]*\)/g, '').trim() || name).split(/\s+/).filter((w, i) => i === 0 || !/^(jr|sr|ii|iii|iv)\.?$/i.test(w));
  if (choice === 'first' || words.length === 1) return words[0];
  return `${words[0]} ${[...words.at(-1)][0].toUpperCase()}.`;
}

// Each singer of a song, as { name, text, page }. `page` is false when there's nobody to link to.
// `choices` is a Map of lowercase name -> choice. The 'herder' channel is a signed-in songherder's own screen: full names, and a page for
// everyone. `short` is always what the public sees. Addresses are built from it, because songherders copy and share them.
export const singerParts = (singer, choices, channel) => splitSingers(singer).map((name) => {
  const herder = channel === 'herder', choice = choices.get(name.toLowerCase()) ?? DEFAULT, short = isPerson(name) ? showOne(name, choice) : name;
  return { name, short, text: herder ? name : short, page: isPerson(name) && (herder || choice !== 'hidden') };
});
export function showSingers(singer, choices, channel) {
  const names = singerParts(singer, choices, channel).map((p) => p.text);
  if (names.length < 3) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

// Public addresses carry the short name and a code, because the full name may be one the singer keeps private.
const codes = new Map();
// It's made from the address a person was first given, so changing their name doesn't change it.
export async function singerCode(name, secret) {
  const key = viewer.getStore()?.addresses?.get(name.toLowerCase()) ?? name.toLowerCase();
  return addressCode(key, secret);
}
export async function addressCode(key, secret) {
  if (!codes.has(key)) {
    const text = new TextEncoder(), hmac = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    codes.set(key, [...new Uint8Array(await crypto.subtle.sign('HMAC', hmac, text.encode(`singer:${key}`)))].slice(0, 5).map((b) => b.toString(16).padStart(2, '0')).join(''));
  }
  return codes.get(key);
}
export const singerPath = async (name, text, secret) => `/singers/${text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'singer'}-${await singerCode(name, secret)}`;
