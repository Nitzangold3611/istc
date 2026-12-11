// Three design directions for the home page + a floating switcher (preview only).
// After the client picks one, keep only that theme's CSS and visual and remove the switcher.
(() => {
  const SHOW_SWITCHER = true;
  const THEMES = {
    a: { name: 'ריצת בדיקות', mount: runBoard },
    b: { name: 'הגביע', mount: podium },
    c: { name: 'ציד באגים', mount: bugHunt },
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let content = null;
  let stop = () => {};

  const current = () => (/^[abc]$/.test(document.documentElement.dataset.theme) ? document.documentElement.dataset.theme : 'a');

  function apply(t) {
    document.documentElement.dataset.theme = t;
    const link = document.getElementById('theme-css');
    if (link) link.href = `assets/css/theme-${t}.css`;
    try { localStorage.setItem('istc-theme', t); } catch {}
    document.querySelectorAll('.theme-switch button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
    mountVisual();
  }

  function mountVisual() {
    const el = document.getElementById('hero-visual');
    if (!el || !content) return;
    stop(); stop = () => {};
    el.innerHTML = '';
    stop = THEMES[current()].mount(el, content) || (() => {});
  }

  function switcher() {
    if (!SHOW_SWITCHER) return;
    const box = document.createElement('div');
    box.className = 'theme-switch';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'בחירת עיצוב');
    box.innerHTML = `<span>עיצוב:</span>` + Object.entries(THEMES).map(([k, t], i) =>
      `<button type="button" data-t="${k}" aria-pressed="${k === current()}">${i + 1}. ${t.name}</button>`).join('');
    box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) apply(b.dataset.t); });
    document.body.append(box);
  }

  document.addEventListener('istc:content', e => { content = e.detail; mountVisual(); });
  document.addEventListener('DOMContentLoaded', switcher);

  // ---------- helpers ----------
  const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
  function season(c) {
    const cards = c.stats?.cards || [];
    const card = cards.find(x => /2026/.test(x.title)) || cards[cards.length - 1] || {};
    return { title: card.title || 'ISTC', hours: num(card.hours) || 3, teams: Math.min(num(card.teams) || 12, 30), bugs: num(card.bugs) || 100 };
  }
  // deterministic pseudo-random so the board looks the same on every visit
  function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
  function split(total, n, rand) {
    const w = Array.from({ length: n }, () => 0.25 + rand() * 1.75);
    const sum = w.reduce((a, b) => a + b, 0);
    const raw = w.map(x => x / sum * total);
    const out = raw.map(Math.floor);
    let left = total - out.reduce((a, b) => a + b, 0);
    raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => out[i]++);
    return out;
  }
  const clock = s => [s / 3600, (s % 3600) / 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');

  // ---------- A: live test-run board ----------
  function runBoard(el, c) {
    const s = season(c);
    const rand = rng(2026);
    const finals = split(s.bugs, s.teams, rand);
    const curve = finals.map(() => 0.6 + rand() * 1.6);
    const top = [...finals].map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
    el.innerHTML = `
      <div class="rb" role="img" aria-label="${esc(s.title)}: ${s.teams} צוותים מצאו ${s.bugs} תקלות ב-${s.hours} שעות">
        <div class="rb-head">
          <div><div class="rb-title">${esc(s.title)}</div><div class="rb-sub">${s.teams} צוותים בודקים את אותו מוצר</div></div>
          <div class="rb-total"><b data-total>0</b><span>תקלות נמצאו</span></div>
        </div>
        <div class="rb-time"><div class="rb-bar"><i data-bar></i></div><span data-clock>00:00:00</span></div>
        <div class="rb-grid">${finals.map((_, i) => `<div class="rb-cell" data-i="${i}"><span>צוות ${i + 1}</span><b>0</b></div>`).join('')}</div>
      </div>`;
    const cells = [...el.querySelectorAll('.rb-cell')];
    const total = el.querySelector('[data-total]');
    const bar = el.querySelector('[data-bar]');
    const clk = el.querySelector('[data-clock]');
    const DUR = 3800, secs = s.hours * 3600;
    let raf, t0;
    const frame = now => {
      t0 ??= now;
      const p = reduce ? 1 : Math.min(1, (now - t0) / DUR);
      let sum = 0;
      cells.forEach((cell, i) => {
        const v = Math.round(finals[i] * Math.pow(p, curve[i]));
        sum += v;
        const b = cell.lastElementChild;
        if (b.textContent !== String(v)) { b.textContent = v; cell.classList.toggle('is-hot', v > 0); }
      });
      total.textContent = sum;
      bar.style.width = (p * 100).toFixed(1) + '%';
      clk.textContent = clock(Math.round(p * secs));
      if (p < 1) raf = requestAnimationFrame(frame);
      else top.forEach((i, r) => cells[i].classList.add('is-top', `is-top-${r + 1}`));
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { raf = requestAnimationFrame(frame); io.disconnect(); } });
    io.observe(el);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }

  // ---------- B: the cup – logo above a rising podium ----------
  function podium(el, c) {
    const places = c.awards?.places || [];
    const prize = n => { const p = places.find(x => Number(x.place) === n); return p ? String(p.items?.[0] || p.title || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') : ''; };
    const short = t => { t = t.split(/[(:]/)[0].trim(); if (t.length <= 40) return t; const cut = t.slice(0, 40); return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,،]$/, '') + '…'; };
    el.innerHTML = `
      <div class="pd">
        <img class="pd-logo" src="assets/img/istc-logo-new.png" alt="ISTC – Israeli Software Testing Cup" width="1400" height="774">
        <div class="pd-stage" role="list" aria-label="הפרסים">
          ${[3, 1, 2].map(n => `
            <div class="pd-col pd-col--${n}" role="listitem">
              <div class="pd-prize">${esc(short(prize(n)))}</div>
              <div class="pd-block"><span>${n}</span></div>
            </div>`).join('')}
        </div>
      </div>`;
    if (!reduce) requestAnimationFrame(() => el.querySelector('.pd').classList.add('is-in'));
    else el.querySelector('.pd').classList.add('is-in');
  }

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
