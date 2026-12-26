import test from 'node:test';
import assert from 'node:assert/strict';
import { titleCase } from '../src/titles.js';
test('titles get Chicago capitals', () => {
  for (const t of ['Roll the Old Chariot Along', 'Leave Her, Johnny', 'My Bonnie Lies over the Ocean', 'Burning Down the House', 'Row On, Row On', 'Row On Row On', 'Come On Up to the House', 'Keep on the Sunny Side', 'I Get By with a Little Help from My Friends', 'The Last Boat In by David Swann',
    'Henry the 8th', '#10 The Cruel Sister', 'Isle au Haut Lullaby', 'Christmas Is A-Comin\'', 'Feel Like I\'m Fixing to Die Rag', 'Fly like an Eagle', 'Aboard a Man o\' War', 'Adieu Adieu/Flash Lad', 'Fathom the Bowl', 'Snoopy vs. the Red Baron', '\'Twas on a Night like This', 'I\'m So Glad, Trouble Don\'t Last Always']) {
    assert.equal(titleCase(t), t); assert.equal(titleCase(t.toLowerCase()), t);
  }
  assert.equal(titleCase('SInging THrough the Hard TImes'), 'Singing Through the Hard Times'); assert.equal(titleCase('ROLLING HOME'), 'Rolling Home');
});
test('names, notes and other languages are left alone', () => {
  for (const t of ['HMCS Sackville', 'Charlie on the MTA', 'Roddy McCorley', 'Soldiers of Cumann na mBan', 'O du Fröhliche', 'Nothin\' but a Humbug (or so they say)', 'M-I-SS-I-SS-I-P-P-I', 'Song not noted', '']) assert.equal(titleCase(t), t);
});
