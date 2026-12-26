const button = document.getElementById('copy'), text = document.getElementById('fb'), status = document.getElementById('copied');
button.addEventListener('click', async () => {
  // The clipboard API needs https or localhost, so fall back to selecting the text.
  let ok = false;
  try { await navigator.clipboard.writeText(text.value); ok = true; } catch { text.focus(); text.select(); ok = document.execCommand('copy'); }
  status.textContent = ok ? 'Copied.' : 'Couldn’t copy. Select the text above and copy it.';
  if (ok && button.dataset.url) window.open(button.dataset.url, '_blank', 'noopener');
});
