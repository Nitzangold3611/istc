// Home page hero: an app window with bugs crawling in it – visitors click to catch them.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let stop = () => {};
  function ytId(v) {
    v = String(v || '').trim();
    if (/^[\w-]{11}$/.test(v)) return v;
    // embed code (<iframe src=".../embed/ID">) or any text containing a YouTube link
    const any = v.match(/(?:youtube(?:-nocookie)?\.com\/(?:embed|shorts|live|v)\/|youtu\.be\/|[?&]v=)([\w-]{11})/);
    if (any) return any[1];
    try {
      const u = new URL(v);
      if (/youtu\.be$/.test(u.hostname)) return u.pathname.slice(1, 12);
      if (u.searchParams.get('v')) return u.searchParams.get('v').slice(0, 11);
      const m = u.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      return m ? m[1] : '';
    } catch { return ''; }
  }
  document.addEventListener('istc:content', e => {
    const hv = document.getElementById('hero-visual');
    if (!hv) return;
    stop(); hv.innerHTML = '';
    const id = ytId(e.detail.video?.url);
    const gameEl = id ? document.getElementById('about-game') : hv;
    if (id) {
      // video in the hero (same size as the game window), game moves to the "about" section
      const q = `autoplay=1&mute=1&loop=1&playlist=${id}&playsinline=1&rel=0&modestbranding=1`;
      hv.innerHTML = `<div class="hero-video"><iframe src="https://www.youtube-nocookie.com/embed/${id}?${q}" title="${esc(e.detail.video.title || 'ISTC')}"
        allow="autoplay; encrypted-media; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;
    }
    if (gameEl) stop = bugHunt(gameEl, e.detail) || (() => {});
  });

  // ---------- C: bug hunt – catch the bugs in the app window ----------
  const BUG = `<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 12 4 9M10 17H3M10 22l-6 3M22 12l6-3M22 17h7M22 22l6 3M13 7l-2-4M19 7l2-4"/></g><ellipse cx="16" cy="18" rx="7" ry="9" fill="currentColor"/><circle cx="16" cy="8.5" r="4" fill="currentColor"/><path d="M16 11v16" stroke="#fff" stroke-width="1.5" opacity=".6"/></svg>`;
  function bugHunt(el, c) {
    const N = 9;
    const reg = c.registration || {};
    const cta = reg.open ? `<a class="btn btn--primary" href="register.html?year=${encodeURIComponent(reg.year)}">${esc(reg.openText || 'להרשמה')}</a>`
      : `<a class="btn btn--primary" href="#schedule">ללוח הזמנים</a>`;
    el.innerHTML = `
      <div class="bh">
        <div class="bh-bar"><i></i><i></i><i></i><span>istc.org.il</span></div>
        <div class="bh-app" aria-hidden="true">
          <div class="bh-sk bh-sk--nav"></div>
          <div class="bh-sk bh-sk--h"></div><div class="bh-sk bh-sk--p"></div><div class="bh-sk bh-sk--p bh-sk--short"></div>
          <div class="bh-row"><div class="bh-sk bh-sk--card"></div><div class="bh-sk bh-sk--card"></div><div class="bh-sk bh-sk--card"></div></div>
          <div class="bh-sk bh-sk--btn"></div>
        </div>
        <div class="bh-bugs"></div>
        <div class="bh-score"><b data-caught>0</b> מתוך ${N} באגים נתפסו. לחצו על באג כדי לתפוס אותו.</div>
        <div class="bh-done" hidden><strong>כל הבאגים נתפסו!</strong><p>יש לכם עין של בודקים. בואו להוכיח את זה בתחרות.</p>${cta}</div>
      </div>`;
    const box = el.querySelector('.bh-bugs');
    const score = el.querySelector('[data-caught]');
    const done = el.querySelector('.bh-done');
    const rand = Math.random;
    const bugs = Array.from({ length: N }, (_, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'bh-bug'; b.setAttribute('aria-label', `באג ${i + 1}`);
      b.innerHTML = BUG;
      box.append(b);
      return { el: b, x: 0.1 + rand() * 0.8, y: 0.15 + rand() * 0.7, a: rand() * Math.PI * 2, v: 0.0009 + rand() * 0.0012, caught: false };
    });
    let caught = 0, raf, last;
    const place = bg => { bg.el.style.left = `${bg.x * 100}%`; bg.el.style.top = `${bg.y * 100}%`; bg.el.style.transform = `translate(-50%,-50%) rotate(${bg.a + Math.PI / 2}rad)`; };
    bugs.forEach(place);
    bugs.forEach(bg => bg.el.addEventListener('click', () => {
      if (bg.caught) return;
      bg.caught = true; caught++;
      bg.el.classList.add('is-caught'); bg.el.disabled = true;
      bg.el.innerHTML = '<span aria-hidden="true">✓</span>';
      bg.el.style.transform = 'translate(-50%,-50%)';
      score.textContent = caught;
      if (caught === N) { done.hidden = false; }
    }));
    const step = now => {
      const dt = Math.min(50, now - (last ?? now)); last = now;
      bugs.forEach(bg => {
        if (bg.caught) return;
        bg.a += (rand() - 0.5) * 0.35;
        bg.x += Math.cos(bg.a) * bg.v * dt; bg.y += Math.sin(bg.a) * bg.v * dt;
        if (bg.x < 0.06 || bg.x > 0.94) { bg.a = Math.PI - bg.a; bg.x = Math.min(0.94, Math.max(0.06, bg.x)); }
        if (bg.y < 0.12 || bg.y > 0.86) { bg.a = -bg.a; bg.y = Math.min(0.86, Math.max(0.12, bg.y)); }
        place(bg);
      });
      raf = requestAnimationFrame(step);
    };
    if (!reduce) raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }
})();
