// Remembers what a function that only depends on its text gave last time. Starts over if it ever holds too many.
export function memo(work, most = 30000) {
  let kept = new Map();
  return (text) => {
    let out = kept.get(text);
    if (out === undefined) { out = work(text); if (kept.size >= most) kept = new Map(); kept.set(text, out); }
    return out;
  };
}
