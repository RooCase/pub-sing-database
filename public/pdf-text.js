// Turns a PDF printed from a Facebook page back into lines of text. Runs in the browser, so the PDF never leaves it.

// `pages` is [[{ x, y, w, h, text }]] with y measured down the page.
// One person's page prints with its right side cut off. `cropped` marks those lines with ⋯ and never joins them to the next,
// because what follows the edge is unknown.
export function pdfLines(pages, cropped = false) {
  const edge = Math.max(0, ...pages.flat().filter((i) => i.text.trim()).map((i) => i.x + i.w));
  const all = pages.map((items, page) => {
    const lines = [];
    for (const it of items.filter((i) => i.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const line = lines.findLast((l) => Math.abs(l.y - it.y) < 4);
      line ? line.items.push(it) : lines.push({ y: it.y, items: [it] });
    }
    return lines.map(({ y, items: parts }) => {
      parts.sort((a, b) => a.x - b.x);
      let text = '', end = parts[0].x;
      for (const p of parts) {
        const gap = p.x - end;
        // A lone number far to the right is a reaction count beside the post.
        if (gap > 40 && /^\d+$/.test(p.text.trim())) break;
        text += (text && gap > 1.2 && !text.endsWith(' ') && !p.text.startsWith(' ') ? ' ' : '') + p.text;
        end = p.x + p.w;
      }
      return { page, x: parts[0].x, end, y, h: parts[0].h, text: text.replace(/\u02bc/g, '’').replace(/\s+/g, ' ').trim() };
    });
  });
  // A line sliced by a page edge is printed on both pages, sometimes with letters missing. Keep the fuller one.
  const squash = (s) => s.replace(/\s/g, '');
  const within = (a, b) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };
  for (let p = 1; p < all.length; p++) {
    const tail = all[p - 1].slice(-3), head = all[p].slice(0, 3);
    for (const a of tail) for (const b of head) {
      if (a.drop || b.drop) continue;
      const [x, y] = [squash(a.text), squash(b.text)];
      if (within(y, x)) b.drop = true; else if (within(x, y)) a.drop = true;
    }
  }
  const lines = all.flat().filter((l) => !l.drop);
  // Rejoin wrapped lines. They sit closer together than separate rows do, and the next line's first word
  // wouldn't have fitted on this one.
  const right = new Map();
  for (const l of lines) { const k = Math.round(l.x); right.set(k, Math.max(right.get(k) ?? 0, l.end)); }
  const out = [];
  let prev = null;
  for (const l of lines) {
    const word = l.text.split(' ')[0], width = (word.length * (l.end - l.x)) / Math.max(l.text.length, 1);
    const close = prev && (prev.page !== l.page || (l.y - prev.y) / l.h < 1.6);
    const wraps = !cropped && close && Math.abs(prev.x - l.x) < 1.5 && prev.end + width + 3 > right.get(Math.round(prev.x)) && !/see (less|more)$/i.test(prev.text);
    if (wraps) out[out.length - 1] += ` ${l.text}`; else out.push(cropped && l.end > edge - 9 && !/see (less|more)$/i.test(l.text) ? `${l.text}⋯` : l.text);
    prev = l;
  }
  return out.join('\n');
}

// The helper's own box prints on top of the page, and one person's page can have a column of other things beside the posts.
const BOX = /^(scroll down slowly\b.*|setlists? kept\b.*|with dates\..*|\d+ (more )?(posts?|setlists?) .*(kept|open).*|copy setlists|copied \d+|close|all copied\.?|still opening.*)$/i;
export function clean(pages) {
  const start = pages.slice(0, 2).flat().map((i) => i.text.trim()), person = start.includes('Group posts') && start.some((t) => /^View profile$/i.test(t));
  let kept = pages.map((p) => p.filter((i) => !BOX.test(i.text.trim())));
  if (person) {
    const at = new Map();
    for (const i of kept.flat()) if (i.text.trim()) at.set(Math.round(i.x), (at.get(Math.round(i.x)) ?? 0) + 1);
    const left = [...at].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    kept = kept.map((p) => p.filter((i) => i.x > left - 6));
  }
  return [kept, person];
}

export async function readPdf(pdfjs, data, progress = () => {}) {
  const task = pdfjs.getDocument({ data, verbosity: 0 }), doc = await task.promise, pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    progress(n, doc.numPages);
    const page = await doc.getPage(n), height = page.getViewport({ scale: 1 }).height;
    pages.push((await page.getTextContent()).items.filter((i) => 'str' in i).map((i) => ({ x: i.transform[4], y: height - i.transform[5], w: i.width, h: i.height || 10, text: i.str })));
    page.cleanup();
  }
  await task.destroy();
  return pdfLines(...clean(pages));
}
