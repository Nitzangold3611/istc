// A few faint bugs wandering slowly across the page, behind the content.
// Decorative only: no clicks, hidden from screen readers, off when the visitor prefers reduced motion.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const BUG = '<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 12 4 9M10 17H3M10 22l-6 3M22 12l6-3M22 17h7M22 22l6 3M13 7l-2-4M19 7l2-4"/></g><ellipse cx="16" cy="18" rx="7" ry="9" fill="currentColor"/><circle cx="16" cy="8.5" r="4" fill="currentColor"/></svg>';
  const layer = document.createElement('div');
  layer.className = 'bg-bugs';
  layer.setAttribute('aria-hidden', 'true');
  document.body.prepend(layer);

  const count = innerWidth < 700 ? 3 : innerWidth < 1100 ? 6 : 9;
  const bugs = Array.from({ length: count }, (_, i) => {
    const el = document.createElement('span');
    el.innerHTML = BUG;
    const size = 20 + Math.random() * 12;
    el.style.width = el.style.height = size + 'px';
    layer.append(el);
    return {
      el,
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      a: Math.random() * Math.PI * 2,
      v: 0.018 + Math.random() * 0.022,       // px per ms – a slow walk
      pause: 0,
    };
  });

  let last, raf;
  const step = now => {
    const dt = Math.min(64, now - (last ?? now)); last = now;
    const W = innerWidth, H = innerHeight, m = 40;
    for (const b of bugs) {
      if (b.pause > 0) { b.pause -= dt; continue; }
      if (Math.random() < 0.002) b.pause = 600 + Math.random() * 1400; // stop and look around now and then
      b.a += (Math.random() - 0.5) * 0.18;
      b.x += Math.cos(b.a) * b.v * dt;
      b.y += Math.sin(b.a) * b.v * dt;
      if (b.x < -m || b.x > W + m) { b.a = Math.PI - b.a; b.x = Math.max(-m, Math.min(W + m, b.x)); }
      if (b.y < -m || b.y > H + m) { b.a = -b.a; b.y = Math.max(-m, Math.min(H + m, b.y)); }
      b.el.style.transform = `translate(${b.x}px, ${b.y}px) rotate(${b.a + Math.PI / 2}rad)`;
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else { last = undefined; raf = requestAnimationFrame(step); }
  });
})();
