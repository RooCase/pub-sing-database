import { readPdf } from './pdf-text.js';

const input = document.getElementById('pdf'), state = document.getElementById('pdf-state');
input.addEventListener('change', async () => {
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  state.textContent = 'Opening the PDF…';
  try {
    const pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
    const text = await readPdf(pdfjs, new Uint8Array(await file.arrayBuffer()), (n, all) => { state.textContent = `Reading page ${n} of ${all}…`; });
    if (text.length < 200) throw new Error('empty');
    state.textContent = 'Finding setlists…';
    document.getElementById('page').value = text;
    document.getElementById('import').submit();
  } catch (e) {
    console.error(e);
    state.textContent = e.message === 'empty' ? 'That PDF has no readable text. Print the Facebook page again and choose “Save as PDF”.' : 'That PDF couldn’t be read. Try printing the page again.';
    input.disabled = false; input.value = '';
  }
});
