// Zoom and pan for the object photos. The large photo loads on first zoom.
(() => {
  const stage = document.querySelector('[data-zoom]');
  const img = stage.querySelector('img');
  const MAX = +stage.dataset.maxZoom || 6;
  let scale = 1, x = 0, y = 0, loaded = false;
  const points = new Map();

  const button = (text, name, onclick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text; b.onclick = onclick;
    if (name) b.setAttribute('aria-label', name);
    return b;
  };
  const middle = () => [stage.clientWidth / 2, stage.clientHeight / 2];
  const zoomIn = button('+', 'Zoom in', () => zoom(1.6, ...middle()));
  const zoomOut = button('\u2212', 'Zoom out', () => zoom(1 / 1.6, ...middle()));
  const reset = button('Reset view', '', () => { scale = 1; apply(); });
  const hint = document.createElement('span');
  const controls = document.createElement('div');
  controls.className = 'controls';
  controls.append(zoomIn, zoomOut, reset, hint);
  stage.after(controls);

  function apply() {
    const w = stage.clientWidth, h = stage.clientHeight;
    x = Math.min(0, Math.max(w - w * scale, x));
    y = Math.min(0, Math.max(h - h * scale, y));
    img.style.transform = scale === 1 ? '' : `translate(${x}px, ${y}px) scale(${scale})`;
    stage.classList.toggle('zoomed', scale > 1);
    zoomIn.disabled = scale >= MAX;
    zoomOut.disabled = reset.disabled = scale === 1;
    hint.textContent = scale > 1 ? 'Drag to look around' : 'Double-click or pinch to zoom';
  }
  function zoom(factor, cx, cy) {
    let next = Math.max(1, Math.min(MAX, scale * factor));
    if (next < 1.02) next = 1;
    x = cx - (cx - x) * next / scale;
    y = cy - (cy - y) * next / scale;
    scale = next;
    if (scale > 1 && !loaded) {
      loaded = true;
      const large = new Image();
      large.onload = () => { img.src = large.src; };
      large.onerror = () => { loaded = false; };
      large.src = stage.dataset.zoom;
    }
    apply();
  }
  const local = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  stage.addEventListener('dblclick', e => zoom(2, ...local(e)));
  // Plain scrolling still scrolls the page; Ctrl+wheel and trackpad pinch zoom the photo
  stage.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoom(Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * .01), ...local(e));
  }, { passive: false });
  stage.addEventListener('pointerdown', e => {
    points.set(e.pointerId, local(e));
    try { stage.setPointerCapture(e.pointerId); } catch {}
  });
  stage.addEventListener('pointermove', e => {
    const before = points.get(e.pointerId);
    if (!before) return;
    const now = local(e);
    const other = [...points].find(([id]) => id !== e.pointerId)?.[1];
    points.set(e.pointerId, now);
    if (other) {
      const distance = p => Math.max(1, Math.hypot(p[0] - other[0], p[1] - other[1]));
      zoom(distance(now) / distance(before), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
    } else if (scale > 1) {
      x += now[0] - before[0];
      y += now[1] - before[1];
      apply();
    }
  });
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, e => points.delete(e.pointerId));
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'Zoomable photo. Use plus and minus to zoom and the arrow keys to move.');
  stage.addEventListener('keydown', e => {
    const move = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === '+' || e.key === '=') zoom(1.6, ...middle());
    else if (e.key === '-') zoom(1 / 1.6, ...middle());
    else if (move && scale > 1) { e.preventDefault(); x += move[0]; y += move[1]; apply(); }
  });
  let width = stage.clientWidth;
  addEventListener('resize', () => {
    if (!stage.clientWidth) return;   // hidden while another view is open
    const ratio = stage.clientWidth / width;
    width = stage.clientWidth; x *= ratio; y *= ratio; apply();
  });
  apply();
})();
