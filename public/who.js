// Counts what's checked, and checks a row when its answer is changed.
import './group.js';

for (const form of document.querySelectorAll('.answers')) {
  const boxes = [...form.querySelectorAll('input[type=checkbox]:not(.extra)')], count = form.querySelector('.count'), likely = form.querySelector('.likely'), all = form.querySelector('.all');
  const show = () => {
    const n = boxes.filter((b) => b.checked).length;
    count.textContent = n ? `(${n})` : '';
    if (all) all.textContent = n ? 'Uncheck all' : 'Check all';
  };
  const box = (e) => e.target.closest('li').querySelector('input[type=checkbox]');
  form.addEventListener('change', (e) => { if (e.target.type === 'radio' || e.target.matches('.lead, .extra')) box(e).checked = true; show(); });
  form.addEventListener('input', (e) => {
    if (!e.target.matches('.other') || !e.target.value.trim()) return;
    e.target.closest('li').querySelector('input[value=other]').checked = true; box(e).checked = true; show();
  });
  const sure = boxes.filter((b) => b.dataset.likely);
  if (likely) { likely.hidden = !sure.length; likely.onclick = () => { for (const b of sure) b.checked = true; show(); }; }
  if (all) { all.hidden = false; all.onclick = () => { const on = !boxes.some((b) => b.checked); for (const b of boxes) b.checked = on; show(); }; }
  show();
}
