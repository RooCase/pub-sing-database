// Prints the words in a lyrics PDF, with a blank line between verses: node scripts/pdf-words.mjs <file.pdf>
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const doc = await getDocument({ data: new Uint8Array(readFileSync(process.argv[2])), verbosity: 0 }).promise, out = [];
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n), { items } = await page.getTextContent(), lines = [];
  for (const i of items.filter((x) => x.str?.trim())) {
    const [x, y] = [i.transform[4], i.transform[5]], line = lines.find((l) => Math.abs(l.y - y) < 4);
    line ? line.parts.push({ x, w: i.width, s: i.str }) : lines.push({ y, parts: [{ x, w: i.width, s: i.str }] });
  }
  lines.sort((a, b) => b.y - a.y);
  const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).sort((a, b) => a - b), usual = gaps[Math.floor(gaps.length / 3)] ?? 14;
  lines.forEach((l, i) => {
    if (i && lines[i - 1].y - l.y > usual * 1.5) out.push('');
    let text = '', end = 0;
    for (const p of l.parts.sort((a, b) => a.x - b.x)) { text += (text && p.x - end > 1 && !text.endsWith(' ') && !p.s.startsWith(' ') ? ' ' : '') + p.s; end = p.x + p.w; }
    out.push(text.replace(/\s+/g, ' ').trim());
  });
}
console.log(out.join('\n'));
