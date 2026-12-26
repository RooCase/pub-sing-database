// Says which song will lead before a pair is saved, on every card that links two songs.
import './group.js';

const HOW = { parody: 'is a parody of it', tune: 'uses its tune', answer: 'answers it, or carries on from it', story: 'tells the same story', other: 'is related to it' };
function sentence(form) {
  const f = new FormData(form), a = f.get('a'), b = f.get('b'), q = (x) => `“${x}”`;
  if (f.get('answer') === 'same') {
    const t = f.get('title') ?? 'a', lead = t === 'a' ? a : t === 'b' ? b : t === 'other' ? (f.get('other') ?? '').trim() : t.slice(1), rest = [a, b].filter((x) => x !== lead), many = rest.length > 1;
    if (!lead) return 'Type the title that should lead.';
    return `${q(lead)} leads. ${rest.map(q).join(' and ')} ${f.get('old') === 'fix' ? `${many ? 'are' : 'is'} corrected to it everywhere` : `${many ? 'stay as other names' : 'stays as another name'} for it`}.`;
  }
  const first = f.get('first'), how = f.get('how');
  if (first !== 'a' && first !== 'b') return 'Neither song leads.';
  return `${q(first === 'a' ? a : b)} leads${how ? `, and ${q(first === 'a' ? b : a)} ${HOW[how]}` : ''}.`;
}
const show = (e) => { const form = e.target.closest?.('form.pairing'); if (form?.querySelector('.leads')) { const text = sentence(form); for (const p of form.querySelectorAll('.leads')) if (p.textContent !== text) p.textContent = text; } };
addEventListener('change', show); addEventListener('input', show);
