// Used once, right after migration 0028:  node scripts/bring-back-addresses.js data/pubsings.db
import { existsSync } from 'node:fs';
import { bringBack } from '../src/addresses.js';
import { openDatabase } from '../src/sqlite-d1.js';
if (!process.argv[2] || !existsSync(process.argv[2])) throw new Error('Say which database, like data/pubsings.db');
const n = await bringBack(openDatabase(process.argv[2]));
console.log(`${n.songs} old song addresses and ${n.singers} old singer addresses lead somewhere again. ${n.credits} old names now lead to their singer from a credit. ${n.writers} writers joined the list of people.`);
