// A spinning wheel picker like the iPhone alarm.
// Native scroll + CSS scroll-snap makes it click into place; with loop, the last value wraps to the first.

const ITEM = 40; // Row height in px. Must match .wheel-item height in the CSS.

export function createWheel({ values, loop = false, label = '', format = String, onChange } = {}) {
  const n = values.length;
  const copies = loop ? 15 : 1; // Repeat the list so it feels endless
  const mid = loop ? Math.floor(copies / 2) : 0;

  const col = document.createElement('div');
  col.className = 'wheel-col';
  const spacerTop = document.createElement('div');
  spacerTop.className = 'wheel-spacer';
  col.append(spacerTop);

  const items = [];
  for (let c = 0; c < copies; c++) {
    for (let i = 0; i < n; i++) {
      const it = document.createElement('div');
      it.className = 'wheel-item';
      it.textContent = format(values[i]);
      items.push(it);
      col.append(it);
    }
  }
  const spacerBottom = document.createElement('div');
  spacerBottom.className = 'wheel-spacer';
  col.append(spacerBottom);

  const el = document.createElement('div');
  el.className = 'wheel';
  el.append(col);
  if (label) {
    const lb = document.createElement('div');
    lb.className = 'wheel-label';
    lb.textContent = label;
    el.append(lb);
  }

  const clamp = (i) => Math.max(0, Math.min(items.length - 1, i));
  const centerIndex = () => clamp(Math.round(col.scrollTop / ITEM));
  const valueIndex = (i) => ((i % n) + n) % n;

  let raf = 0;
  let settleTimer = 0;
  let last = -1;

  // Tilt and fade rows the farther they are from the center
  function paint() {
    raf = 0;
    const c = col.scrollTop / ITEM;
    const i0 = clamp(Math.floor(c) - 4);
    const i1 = clamp(Math.ceil(c) + 4);
    for (let i = i0; i <= i1; i++) {
      const d = i - c;
      const s = items[i].style;
      s.transform = `perspective(300px) rotateX(${(-d * 22).toFixed(1)}deg)`;
      s.opacity = Math.max(0.2, 1 - Math.abs(d) * 0.3).toFixed(2);
    }
  }

  // When scrolling stops: with loop, quietly jump back to the middle copy; report a changed value
  function settle() {
    let i = centerIndex();
    if (loop) {
      const target = mid * n + valueIndex(i);
      if (target !== i) {
        col.scrollTop = target * ITEM;
        i = target;
        paint();
      }
    }
    const v = valueIndex(i);
    if (v !== last) {
      last = v;
      onChange?.(values[v]);
    }
  }

  col.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(paint);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 150);
  }, { passive: true });

  // Tapping a number scrolls to it
  col.addEventListener('click', (e) => {
    const idx = items.indexOf(e.target);
    if (idx >= 0) col.scrollTo({ top: idx * ITEM, behavior: 'smooth' });
  });

  return {
    el,
    get value() {
      return values[valueIndex(centerIndex())];
    },
    // Call only after the wheel is attached to the page.
    // A value that is not on the wheel snaps to the closest one.
    setValue(v) {
      let i = values.indexOf(v);
      if (i < 0) {
        i = 0;
        values.forEach((x, k) => { if (Math.abs(x - v) < Math.abs(values[i] - v)) i = k; });
      }
      col.scrollTop = (mid * n + i) * ITEM;
      last = i;
      paint();
    },
  };
}
