// Words for songs that are in the public domain. Check a song's copyright before adding it, including any newer verses.
// Most were typed up for the Minnesota Shanty & Pub Sings lyrics app: https://github.com/paf0186/pub_song_lyric_manager
import { keep } from './keep.js';
import { songKey } from './text.js';
import { viewer } from './viewer.js';

const WORDS = [
  {
    titles: ["Amazing Grace"],
    about: "John Newton, 1779.",
    words: `Amazing grace, how sweet the sound
That saved a wretch like me
I once was lost, but now am found
Was blind, but now I see

'Twas grace that taught my heart to fear
And grace my fears relieved
How precious did that grace appear
The hour I first believed

Through many dangers, toils and snares
I have already come
'Tis grace has brought me safe thus far
And grace will lead me home

The Lord has promised good to me
His word my hope secures
He will my shield and portion be
As long as life endures

Yes, when this flesh and heart shall fail
And mortal life shall cease
I shall possess, within the veil
A life of joy and peace

Amazing grace, how sweet the sound
That saved a wretch like me
I once was lost, but now am found
Was blind, but now I see`,
  },
  {
    titles: ["Apple Tree Wassail"],
    about: "Traditional.",
    words: `O lily-white lily, o lily-white pin,
Please to come down and let us come in!
Lily-white lily, o lily-white smock,
Please to come down and pull back the lock!

Chorus:
(It's) Our wassail jolly wassail!
Joy come to our jolly wassail!
How well they may bloom, how well they may bear
So we may have apples and cider next year.

O master and mistress, o are you within?
Please to come down and pull back the pin

Chorus

There was an old farmer and he had an old cow,
But how to milk her he didn't know how.
He put his old cow down in his old barn.
And a little more liquor won't do us no harm.

Harm me boys harm, harm me boys harm,
A little more liquor won't do us no harm.

Chorus

O the ringles and the jingles and the tenor of the song goes
Merrily merrily merrily.
O the tenor of the song goes merrily.

Spoken: Hatfuls, capfuls, three-bushel bagfuls,
Little heaps under the stairs.
Hip hip hooray!`,
  },
  {
    titles: ["Shepherds Arise"],
    about: "Traditional.",
    words: `Shepherds arise, be not afraid, with hasty steps prepare
To David's city, sin on earth,
With our blest Infant—with our blest Infant there,
With our blest Infant there, with our blest Infant there.

Sing, sing, all earth, sing, sing, all earth eternal praises sing
To our Redeemer, to our Redeemer and our heavenly King.

Laid in a manger viewed a Child, humility Divine,
Sweet innocence sounds meek and mild.
Grace in his features—grace in his features shine,
Grace in his features shine, grace in his features shine.

Sing, sing, all earth, sing, sing, all earth eternal praises sing
To our Redeemer, to our Redeemer and our heavenly King.

For us the Saviour came on earth, for us his life he gave,
To save us from eternal death
And to raise us from—and to raise us from the grave
To raise us from the grave and to raise us from the grave

Sing, sing, all earth, sing, sing, all earth eternal praises sing
To our Redeemer, to our Redeemer and our heavenly King.`,
  },
  {
    titles: ["We Shall Overcome"],
    about: "Traditional, shaped by the civil rights movement. Its publisher gave up its copyright claim in 2018.",
    words: `We shall overcome
We shall overcome
We shall overcome, some day

Oh, deep in my heart
I do believe
We shall overcome, some day

We'll walk hand in hand
We'll walk hand in hand
We'll walk hand in hand, some day

We shall live in peace
We shall live in peace
We shall live in peace, some day

We shall all be free
We shall all be free
We shall all be free, some day

We are not afraid
We are not afraid
We are not afraid, TODAY

We shall overcome
We shall overcome
We shall overcome, some day`,
  },
  {
    titles: ["Down by the Riverside", "Study War No More"],
    about: "Traditional spiritual.",
    words: `I'm gonna lay down my heavy load
Down by the riverside
Down by the riverside
Down by the riverside
I'm gonna lay down my heavy load
Down by the riverside
Gonna study war no more

I ain't gonna study war no more
I ain't gonna study war no more
I ain't gonna study war no more
I ain't gonna study war no more

I'm gonna lay down my sword and shield...

I'm gonna talk with that Prince of Peace...

I'm gonna lay down my gun and belt...

I'm gonna put on my long white robe...`,
  },
  {
    titles: ["We Shall Not Be Moved"],
    about: "Traditional spiritual, with verses added by unions and the civil rights movement. Singers often add their own.",
    words: `We shall not, we shall not be moved
We shall not, we shall not be moved
Just like a tree that's standing by the water
We shall not be moved

We're on the road to freedom, we shall not be moved...

We're on the road to justice, we shall not be moved...

The union is behind us, we shall not be moved...

We will stand and fight together, we shall not be moved...

We're fighting for our children, we shall not be moved...

We're young and old together, we shall not be moved...

We're women and men together, we shall not be moved...

We are Black and White together, we shall not be moved...`,
  },
  {
    titles: ["Solidarity Forever"],
    about: "Ralph Chaplin, 1915.",
    words: `When the union's inspiration through the workers' blood shall run
There can be no power greater anywhere beneath the sun
Yet what force on earth is weaker than the feeble strength of one
But the union makes us strong

Solidarity forever
Solidarity forever
Solidarity forever
For the union makes us strong!

Is there aught we hold in common with the greedy parasite
Who would lash us into serfdom and would crush us with his might
Is there anything left to us but to organize and fight?
For the union makes us strong

It is we who plowed the prairies; built the cities where they trade
Dug the mines and built the workshops, endless miles of railroad laid
Now we stand outcast and starving midst the wonders we have made
But the union makes us strong

All the world that's owned by idle drones is ours and ours alone
We have laid the wide foundations; built it skyward stone by stone
It is ours, not to slave in, but to master and to own
While the union makes us strong

They have taken untold millions that they never toiled to earn
But without our brain and muscle not a single wheel can turn
We can break their haughty power, gain our freedom when we learn
That the union makes us strong

In our hands is placed a power greater than their hoarded gold
Greater than the might of armies, magnified a thousandfold
We can bring to birth a new world from the ashes of the old
For the union makes us strong`,
  },
  {
    titles: ["Johnny I Hardly Knew Ye"],
    about: "First published in 1867, credited to Joseph B. Geoghegan. Many singers add a newer last verse.",
    words: `When on the road to sweet Athy, hurroo hurroo (x2)
When on the road to sweet Athy, a stick in the hand, a drop in the eye
A doleful damsel I heard cry
Johnny I hardly knew ya

Where are your eyes that looked so mild, hurroo hurroo (x2)
Where are your eyes that looked so mild when my poor heart you first beguiled
Why did ya run from me and the child
Johnny I hardly knew ya

With your guns and drums and drums and guns, hurroo hurroo (x2)
With your guns and drums and drums and guns the enemy nearly slew ya
My darling dear you look so queer
Johnny I hardly knew ya

Where are the legs with which you run, hurroo hurroo (x2)
Where are the legs with which you run when first you went to carry a gun
Indeed your dancing days are done
Johnny I hardly knew ya

You haven't an arm, you haven't a leg, hurroo hurroo (x2)
You haven't an arm, you haven't a leg, you're a spineless, boneless, chickenless egg
You'll have to be put with the bowl to beg
Johnny I hardly knew ya

I'm happy for to see ya home, hurroo hurroo (x2)
I'm happy for to see ya home, all from the Isle of Ceylon
So low in flesh, so high in bone
Johnny I hardly knew ya`,
  },
  {
    titles: ["Bread and Roses"],
    about: "James Oppenheim, 1911. These are the words as first published; many singers use newer lines.",
    words: `As we come marching, marching, in the beauty of the day,
A million darkened kitchens, a thousand mill-lofts gray
Are touched with all the radiance that a sudden sun discloses,
For the people hear us singing, "Bread and Roses, Bread and Roses."

As we come marching, marching, we battle, too, for men,
For they are women's children and we mother them again.
Our days shall not be sweated from birth until life closes;
Hearts starve as well as bodies: Give us Bread, but give us Roses.

As we come marching, marching, unnumbered women dead
Go crying through our singing their ancient song of Bread;
Small art and love and beauty their trudging spirits knew.
Yes, it is Bread we fight for, but we fight for Roses, too.

As we come marching, marching, we bring the Greater Days;
The rising of the women means the rising of the race.
No more the drudge and idler, ten that toil where one reposes,
But a sharing of life's glories: Bread and Roses, Bread and Roses.`,
  },
];
const byKey = new Map(WORDS.flatMap((w) => w.titles.map((t) => [songKey(t), w])));
// Words added on the site come first. They're read once for each page, before anything asks for them.
// An empty entry means someone took the words down, which also hides the built-in ones.
export const wordsFor = (key) => { const own = viewer.getStore()?.words?.get(key); return own ? (own.words ? own : undefined) : byKey.get(key); };
export const ownWords = (db) => keep(db, 'words', () => readWords(db));
async function readWords(db) {
  const { results } = await db.prepare("SELECT s.address song_key, w.words, w.about FROM song_words w JOIN songs s ON s.id = w.song_id WHERE w.id IN (SELECT max(id) FROM song_words GROUP BY song_id)").all();
  const own = new Map(results.map((w) => [w.song_key, { words: w.words, about: w.about, own: true }]));
  // Built-in words follow a song to its lead title.
  for (const a of (await db.prepare('SELECT DISTINCT t.key song_key, s.address main_key FROM titles t JOIN songs s ON s.id = t.song_id WHERE t.key <> s.address').all()).results) if (byKey.has(a.song_key) && !byKey.has(a.main_key) && !own.has(a.main_key)) own.set(a.main_key, byKey.get(a.song_key));
  return own;
}
export const songsWithWords = () => [...byKey.keys()];
