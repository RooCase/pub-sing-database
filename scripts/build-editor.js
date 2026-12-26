// Builds the page editor (editor/ and the pieces it shares with the site) into public/editor/. Run it after changing either:
//   npm install && npm run build:editor
// The result is committed, so the site itself needs neither React nor Puck installed.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const SOURCES = ['editor/editor.jsx', 'editor/editor.css', 'src/blocks.js', 'src/text.js', 'public/setlist-text.js', 'package-lock.json'];
export const sourceHash = () => { const h = createHash('sha256'); for (const f of SOURCES) h.update(readFileSync(f)); return h.digest('hex').slice(0, 16); };

if (import.meta.filename === process.argv[1]) {
  const { build } = await import('esbuild');
  const { metafile } = await build({ entryPoints: ['editor/editor.jsx'], outdir: 'public/editor', bundle: true, minify: true, format: 'esm', target: ['es2022', 'safari16', 'firefox115'], jsx: 'transform', legalComments: 'linked', define: { 'process.env.NODE_ENV': '"production"' }, metafile: true, logLevel: 'warning' });
  // Puck carries a link to a font on its own server. Nothing here should call out to it.
  for (const f of ['editor.js', 'editor.css']) writeFileSync(`public/editor/${f}`, readFileSync(`public/editor/${f}`, 'utf8').replace(/@import ["']https:\/\/cdn\.puck\.run[^;]*;/g, ''));
  writeFileSync('public/editor/built-from.txt', `${sourceHash()}\n`);
  for (const [f, o] of Object.entries(metafile.outputs)) console.log(f, `${Math.round(o.bytes / 1024)} KB`);
}
