import test from 'node:test';
import assert from 'node:assert/strict';
import { readPost } from '../src/import.js';

const POST = `October 13, 2025 Dubliner Shanty Sing
The crowd was huge.  Everyone sang along.
So here is what was sung:
1.      Bonnie Jean MacRae Blow Ye Winds
2.     Mattie  Julianna (London Julie)
3.      Trevor Baines   Rio Grande --- his first time!
4.      Pari Baines     Fisherman’s Lament
5. Nat Cole         Sweet Thames
So to evaluate, I had five and then slipped Nat into the line-up.
2nd Half – started about 8:10 PM
1.      Emmalee                 Being a Pirate
2.      Sam                     Bully in the Alley
Doug led the last song.`;
test('a list lined up in columns is read, with chat left out', () => {
  const r = readPost(POST, new Set(['bonnie-jean macrae', 'nat cole'])), rows = r.build(r.looksSwapped);
  assert.deepEqual(rows.map((x) => x.singer), ['Bonnie Jean MacRae', 'Mattie', 'Trevor Baines', 'Pari Baines', 'Nat Cole', 'Emmalee', 'Sam']);
  assert.deepEqual([rows[0].song, rows[4].song, rows[6].song], ['Blow Ye Winds', 'Sweet Thames', 'Bully in the Alley']);
});
test('double spaces in ordinary writing are not columns', () => {
  const r = readPost(`Great night.  Thanks all.\nWho sang what:\n${['Ann Lee', 'Bo Diaz', 'Cy Young', 'Di Moe', 'Ed Fox', 'Flo Gray', 'Gus Hill'].map((n, i) => `${n}  –  Song ${i}`).join('\n')}`);
  assert.equal(r.build(r.looksSwapped)[0].song, 'Song 0');
});

test('tight hyphens split singer from song, and hyphenated names stay whole', () => {
  const r = readPost(`Here is a list of what everyone sang\n1. Liam-Rivers of texas\n2. carol and doug-a hundred years ago\n3.Ted-eddystone light\n4. Bonnie-Jean MacRae-Judy Drownded\n5. Jeff-the final trawl by Archie fisher\nBreak\n6. Liam-Wellerman\n7. Doug, keith, all-seaman's hymn\n8. Liam-shall we gather by the river\nAfter sing\nPadstow farewell\nThank you all for coming`, new Set(['bonnie-jean macrae', 'nat cole'])), rows = r.build(r.looksSwapped);
  assert.ok(r.sure && !r.guessed); assert.deepEqual(rows.map((x) => x.singer), ['Liam', 'Carol and Doug', 'Ted', 'Bonnie-Jean MacRae', 'Jeff', 'Liam', 'Doug, Keith and Everyone', 'Liam', '']);
  assert.deepEqual([rows[0].song, rows[4].song, rows[4].credit, rows[7].song, rows[8].song], ['Rivers of texas', 'The final trawl', 'Archie Fisher', 'Shall we gather by the river', 'Padstow farewell']);
});
test('lettered rows, names with no dash, and singers with no song', () => {
  const r = readPost(`List of what was sung.\nLarry Rainford The mermaid\nNick J - Old Maui\nHans - Northwest Passage\nSteven Levitt The Man at the Nore - the full version\nAnn Lee Bo Diaz - Two Voices\nHalfway\nA. Sam - Hielan Laddie\nB. Louie - Loch Lomond\nC. Brahm -\nD. Wyrm - Fathom the Bowl\nE. Fiona - Leaving of Liverpool`, new Set(['larry rainford', 'steven levitt', 'ann lee', 'bo diaz'])), rows = r.build(false);
  assert.deepEqual(rows.map((x) => x.singer), ['Larry Rainford', 'Nick J', 'Hans', 'Steven Levitt', 'Ann Lee Bo Diaz', 'Sam', 'Louie', 'Brahm', 'Wyrm', 'Fiona']);
  assert.equal(rows[0].song, 'The mermaid'); assert.equal(rows[3].song, 'The Man at the Nore (the full version)'); assert.equal(rows[7].song, 'Song not noted');
});
