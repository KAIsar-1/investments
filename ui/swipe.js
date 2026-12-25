// Удаление строки свайпом влево. Вертикальная прокрутка остаётся у браузера (touch-action: pan-y в стилях).
const START = 10, PART = 0.35;

/** Строка едет за пальцем; отпустили дальше трети ширины — вызываем remove, иначе возвращаем на место. */
export function swipeToDelete(row, remove) {
  let from = null, dx = 0, active = false;
  const move = (x) => row.style.setProperty('--dx', `${x}px`);
  const reset = () => { from = null; active = false; dx = 0; row.classList.remove('swiping', 'ready'); move(0); };
  row.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && e.isPrimary && e.target !== document.activeElement) from = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  row.addEventListener('pointermove', (e) => {
    if (!from || e.pointerId !== from.id) return;
    const x = e.clientX - from.x;
    if (!active) {
      if (Math.abs(e.clientY - from.y) > START || x > START) { from = null; return; }
      if (x > -START) return;
      active = true; row.classList.add('swiping'); row.setPointerCapture(from.id);
    }
    dx = Math.min(x, 0); move(dx);
    row.classList.toggle('ready', -dx > row.offsetWidth * PART);
  });
  row.addEventListener('pointerup', () => { const done = active && -dx > row.offsetWidth * PART; if (done) { row.classList.add('gone'); from = null; active = false; remove(); } else reset(); });
  row.addEventListener('pointercancel', reset);
  return row;
}
