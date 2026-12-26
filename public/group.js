// Updates the page as soon as a choice is made. Without this script, the form's own button does it.
for (const button of document.querySelectorAll('.group-by button, .go button')) button.hidden = true;
for (const choice of document.querySelectorAll('.group-by select, .search select, .search input[type=checkbox]')) {
  choice.addEventListener('change', () => choice.form.submit());
}
// Enter in a writer's box on a pair saves just the writers, whatever else is chosen.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('form[action="/herd/match"] input[name^=w]')) return;
  e.preventDefault(); e.target.closest('details').querySelector('button[value=writers]').click();
});
// Sections stay the way they were left while you work, and a link to a closed one opens it.
const kept = (id) => `part:${location.pathname}:${id}`;
for (const part of document.querySelectorAll('details.part')) {
  try { const was = sessionStorage.getItem(kept(part.id)); if (was && 'keep' in part.dataset) part.open = was === 'open'; } catch {}
  part.addEventListener('toggle', () => { try { sessionStorage.setItem(kept(part.id), part.open ? 'open' : 'closed'); } catch {} });
}
const openTarget = () => { const part = document.getElementById(location.hash.slice(1)); if (part?.matches('details.part')) { part.open = true; part.scrollIntoView(); } };
addEventListener('hashchange', openTarget); openTarget();
