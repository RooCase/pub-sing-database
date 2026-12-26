// Chicago-style capitals for song titles. Only capitals change, never spelling or punctuation.
const LOWER = new Set("a an the and but or nor for to of in on at by from with as into onto upon like vs o' an' n' 'n' 'n o’ an’ n’ ’n’ ’n".split(' '));
// Usually part of a verb ("Burning Down the House"), so they stay capitalized, except as plain prepositions of place.
const PLACE = /^(up|down|over)$/, WHERE = /^(river|road|hill|hills|mountain|mountains|ocean|sea|water|waters|rainbow|stairs|street|lane|line|moor|bay|glen|border|green|coast|lea|track|valley)$/, DET = /^(the|a|my|your|yon|yonder|this|that)$/;
const PRONOUN = /^(i|i'd|we|we'd|you|you'd|they|they'd|would|don't|not|i’d|we’d|you’d|they’d|don’t)$/;
// Other languages have their own rules, so those titles are left alone.
const FOREIGN = /[^\x00-\x7f’‘“”–—…ñ]|\b(ich|und|der|das|ein|nicht|les|des|une|est|sur|avec|dans|je|el|los|las|una|por|qué|che|il|gli|och|det|som|mná|agus|mo|na mban|hej|sé|dona nobis|vive l[ae]|gaudete|gaudeamus|poissons|cent)\b/i;
// "Row On", "Come On Up" and "I Get By" are verbs. "Roll on the River" isn't.
const VERB_ON = /^(row|come|hang|go|shine|roll|carry|sail|march|rolling|hauling|moving|dream)$/, AS_TYPED = /^(la|le|de|du|di|del|y)$/;
const core = (w) => w.replace(/^[^\p{L}\d'’]+|[^\p{L}\d'’]+$/gu, '').toLowerCase();
// "8th", "x4" and "mBan" keep their small letters. "a-comin'" becomes "A-Comin'".
const raise = (w) => (/^[^\p{L}]*(\d|x\d|\p{Ll}+\p{Lu})/u.test(w) ? w : w.replace(/^([^\p{L}]*)(a-)?(\p{L})/iu, (_, p, a, x) => `${p}${a ? 'A-' : ''}${x.toUpperCase()}`));
export function titleCase(title) {
  const text = title.trim(), all = text.split(/\s+/), gaps = text.match(/\s+/g) ?? [];
  if (!text || FOREIGN.test(text) || all.length > 14 || /…$|\.\.\.["”]?$/.test(text) || /^song not noted|^unknown/i.test(text)) return text;
  const shout = !/\p{Ll}/u.test(text) && all.length > 1 && !/-/.test(text), words = all.map((w) => (shout ? w.toLowerCase() : w));
  let note = false;
  return words.map((w, i) => {
    // A note in brackets that starts in lower case is a remark, not part of the title.
    if (/^[([]/.test(w)) note = /^[([]["“]?\p{Ll}/u.test(w);
    const inNote = note; if (/[)\]][,.;:]?$/.test(w)) note = false;
    if (inNote) return w;
    const k = core(w), before = words[i - 1] ?? '', next = core(words[i + 1] ?? '');
    const first = !i || /[:/([–—!?]$|^[-–—/]+$|^#\d+$/.test(before) || /^[-–—/(["“‘]/.test(w), last = i === words.length - 1 || /[,;:/)\]!?–—]$|\.$/.test(w) && k !== 'vs' || /^[-–—/(]/.test(words[i + 1] ?? '');
    // Slips like "SInging" and "TImes".
    let x = /^[^\p{L}]*\p{Lu}{2}\p{Ll}{2,}[^\p{L}]*$/u.test(w) ? w.replace(/(\p{Lu})(\p{Lu})/u, (_, a, b) => a + b.toLowerCase()) : w;
    if (first || last) return raise(x);
    if (AS_TYPED.test(k)) return x;
    if (k === 'au' && core(before) === 'isle') return x.toLowerCase();
    if ((k === 'on' && VERB_ON.test(core(before)) && !DET.test(next) && !LOWER.has(next) && !/^(me|us|you|him|her|it)$/.test(next)) || (k === 'on' && next === 'up') || (k === 'by' && core(before) === 'get') || (k === 'in' && /^(by|good)$/.test(next)) || (k === 'on' && next === 'top' && core(before) === 'of')) return raise(x);
    if (k === 'like') return PRONOUN.test(core(before)) || next === 'to' || /^(i|i'm|i’m|we|they|she|he|it)$/.test(next) ? raise(x) : x.toLowerCase();
    if (LOWER.has(k) || (PLACE.test(k) && DET.test(next) && WHERE.test(core(words[i + 2] ?? '')))) return x === 'O' ? x : x.toLowerCase();
    return raise(x).replace(/\/(\p{Ll})/gu, (_, l) => `/${l.toUpperCase()}`);
  }).reduce((out, w, i) => out + gaps[i - 1] + w);
}
// The way each title is already written on the site, by its lower-case spelling. A hand-picked version there always wins.
export async function titleBook(db, exceptList = 0) {
  const seen = new Map();
  for (const r of (await db.prepare("SELECT t.title song, count(*) n FROM performances p JOIN titles t ON t.id = p.title_id WHERE p.setlist_id <> ? GROUP BY t.id ORDER BY n").bind(exceptList).all()).results) seen.set(r.song.toLowerCase(), r.song);
  return Object.assign((title) => seen.get(title.toLowerCase()) ?? titleCase(title), { known: (title) => seen.has(title.toLowerCase()) });
}
