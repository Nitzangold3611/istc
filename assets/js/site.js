// Renders the public pages from the content managed in the admin (/api/content).
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => {
    u = String(u ?? '').trim();
    return /^(https?:|mailto:|tel:|\/|#|[\w-]+\.html|assets\/|api\/)/i.test(u) ? u : '#';
  };
  const ext = u => /^https?:/i.test(u) ? ' target="_blank" rel="noopener"' : '';
  // mini markdown: [text](url) and **bold**
  const md = s => esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => { const url = safeUrl(u.replace(/&amp;/g, '&')); return `<a href="${esc(url)}"${ext(url)}>${t}</a>`; })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const $ = id => document.getElementById(id);
  const set = (id, html) => { const el = $(id); if (el) el.innerHTML = html; };

  const STATUS = { DONE: 'done', CLOSED: 'done', OPEN: 'open', NEXT: 'open', FINAL: 'final', RESULTS: 'final' };

  function hero(c) {
    const h = c.hero, r = c.registration;
    const regBtn = r.open
      ? `<a class="btn btn--primary" href="register.html?year=${esc(r.year)}">${esc(r.openText)}</a>`
      : `<span class="btn is-disabled" aria-disabled="true">${esc(r.closedText)}</span>`;
    set('hero-content', `
      <div>
        <h1>${esc(h.titleStart)} <span class="accent">${esc(h.titleAccent)}</span> ${esc(h.titleEnd)}</h1>
        <p class="lead">${md(h.lead)}</p>
        ${h.prizeText ? `<div class="terminal">
          <div class="terminal-bar"><i></i><i></i><i></i><span>istc — prizes</span></div>
          <div class="terminal-body">
            <div class="cmd"><b>$</b> istc prizes --place 1</div>
            <p><strong>${esc(h.prizeLabel)}</strong> ${md(h.prizeText)}</p>
          </div>
        </div>` : ''}
        <div class="hero-actions">
          ${regBtn}
          <a class="btn btn--blue" href="#results">התחרות במספרים</a>
          ${h.finalDate ? `<div class="hero-final"><strong>${esc(h.finalDate)}</strong><span>${esc(h.finalLabel)}</span></div>` : ''}
        </div>
      </div>
      ${h.badgeImage ? `<div class="hero-badge"><img src="${esc(safeUrl(h.badgeImage))}" alt="ISTC" width="320" height="320"></div>` : ''}`);
  }

  function about(a) {
    set('about-content', `
      <div>
        <span class="eyebrow">about.competition</span>
        <h2>${esc(a.title)}</h2>
        <p>${md(a.intro)}</p>
        ${a.rounds?.length ? `<p><strong>${esc(a.roundsTitle)}</strong></p>
        <ul class="rounds">${a.rounds.map(x => `<li>${x.date ? `<span class="mono">${esc(x.date)}</span>` : ''}<span>${md(x.text)}</span></li>`).join('')}</ul>` : ''}
        ${(a.paragraphs || []).map(p => `<p class="publish-links">${md(p)}</p>`).join('')}
      </div>
      ${a.image ? `<img src="${esc(safeUrl(a.image))}" alt="" loading="lazy" width="1600" height="1200">` : ''}`);
  }

  // YouTube id from any link form: watch?v=, youtu.be/, shorts/, embed/, live/ or a bare id
  function ytId(v) {
    v = String(v || '').trim();
    if (/^[\w-]{11}$/.test(v)) return v;
    try {
      const u = new URL(v);
      if (/youtu\.be$/.test(u.hostname)) return u.pathname.slice(1, 12);
      if (u.searchParams.get('v')) return u.searchParams.get('v').slice(0, 11);
      const m = u.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      return m ? m[1] : '';
    } catch { return ''; }
  }

  function video(v) {
    const sec = $('video');
    const id = ytId(v?.url);
    if (!sec) return;
    sec.hidden = !id;
    if (!id) return;
    set('video-content', `
      <div class="section-head"><span class="eyebrow">video.play()</span><h2>${esc(v.title || 'ISTC בווידאו')}</h2>${v.subtitle ? `<p>${md(v.subtitle)}</p>` : ''}</div>
      <div class="video video--home"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0" title="${esc(v.title || 'ISTC')}" loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`);
  }

  function schedule(s) {
    set('schedule-content', `
      <div class="section-head"><span class="eyebrow">schedule.run()</span><h2>${esc(s.title)}</h2></div>
      <div class="card runlog">
        <div class="runlog-head"><span>istc · schedule</span><b>${s.items.length} steps</b></div>
        <ol>${s.items.map(i => `<li><span class="status status--${STATUS[i.status] || 'open'}">${esc(i.status)}</span>
          <div class="when">${esc(i.date)}${i.time ? `<small>${esc(i.time)}</small>` : ''}</div><div class="what">${md(i.text)}</div></li>`).join('')}</ol>
      </div>`);
  }

  function stats(s) {
    set('stats-content', `
      <div class="section-head"><span class="eyebrow">test.report()</span><h2>${esc(s.title)}</h2></div>
      <div class="stats-grid">${s.cards.map(c => `
        <div class="card stat-card">
          <h3>${esc(c.title)}</h3>
          <div class="stat-row">
            <div><div class="stat-num">${esc(c.hours)}</div><div class="stat-label">שעות</div></div>
            <div><div class="stat-num">${esc(c.teams)}</div><div class="stat-label">צוותי בדיקות</div></div>
            <div><div class="stat-num is-bugs">${esc(c.bugs)}</div><div class="stat-label">תקלות</div></div>
          </div>
          ${c.link ? `<a class="btn btn--outline" href="${esc(safeUrl(c.link))}">${esc(c.linkText || 'לדוח המסכם')}</a>` : ''}
        </div>`).join('')}</div>`);
  }

  function sponsors(s) {
    set('sponsors-content', `
      <div class="section-head"><span class="eyebrow">sponsors.list()</span><h2>${esc(s.title)}</h2>${s.subtitle ? `<p>${esc(s.subtitle)}</p>` : ''}</div>
      <div class="sponsors">${s.items.map(i => `<a class="sponsor" href="${esc(safeUrl(i.url))}"${ext(i.url)} title="${esc(i.name)}"><img src="${esc(safeUrl(i.logo))}" alt="${esc(i.name)}"></a>`).join('')}</div>`);
  }

  function contact(c) {
    set('contact-text', `
      <span class="mono">$ istc contact --new</span>
      <h2>${esc(c.title)}</h2>
      <p>${md(c.text)}</p>
      <ul class="contact-details">
        ${c.address ? `<li><span class="mono">addr</span>${esc(c.address)}</li>` : ''}
        ${c.email ? `<li><span class="mono">mail</span><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>` : ''}
        ${c.phone ? `<li><span class="mono">tel</span><a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a></li>` : ''}
      </ul>`);
    const q = c.mapQuery || c.address;
    const map = $('map');
    if (map) {
      map.hidden = !q;
      if (q) map.innerHTML = `
        <div class="container">
          <div class="map-head"><span class="eyebrow">location.find()</span><h2>${esc(c.mapTitle || 'איך מגיעים')}</h2>${c.address ? `<p>${esc(c.address)}</p>` : ''}</div>
          <div class="card map-frame"><iframe title="מפה – ${esc(c.address || q)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
            src="https://maps.google.com/maps?q=${encodeURIComponent(q)}&hl=iw&z=15&output=embed"></iframe></div>
          <p class="map-link"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" target="_blank" rel="noopener">פתיחה ב-Google Maps</a> ·
          <a href="https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes" target="_blank" rel="noopener">ניווט ב-Waze</a></p>
        </div>`;
    }
  }

  function footer(f) {
    set('footer-about', md(f.about));
    const s = { youtube: f.youtube, facebook: f.facebook, x: f.x };
    document.querySelectorAll('.social a[data-social]').forEach(a => {
      const u = s[a.dataset.social];
      if (u) a.href = safeUrl(u); else a.remove();
    });
  }

  function pageHero(t, sub) {
    set('page-title', esc(t));
    set('page-subtitle', esc(sub));
  }

  function rules(r) {
    pageHero(r.title, r.subtitle);
    set('rules-content', `
      <div>
        <h2>${esc(r.sectionTitle)}</h2>
        <p>${md(r.intro)}</p>
        <ul class="rounds">${r.items.map(i => `<li><span><strong>${esc(i.label)}</strong> ${md(i.text)}</span></li>`).join('')}</ul>
      </div>
      <img src="assets/img/schedule.jpg" alt="" loading="lazy" width="1600" height="900">`);
    set('rules-doc', `
      <div class="section-head"><span class="eyebrow">rules.pdf</span><h2>${esc(r.docTitle)}</h2></div>
      ${r.pdf ? `<iframe class="pdf-frame" src="${esc(safeUrl(r.pdf))}" title="${esc(r.docTitle)}"></iframe>
        <p style="text-align:center;margin-top:18px"><a class="btn btn--blue" href="${esc(safeUrl(r.pdf))}" target="_blank" rel="noopener">פתיחת התקנון (PDF)</a></p>`
        : `<div class="notice"><p style="margin:0">${md(r.noPdfText)}</p></div>`}`);
  }

  function podium(places) {
    const order = [3, 1, 2];
    return `<div class="podium">${order.map(n => places.find(p => Number(p.place) === n)).filter(Boolean).map(p => `
      <article class="prize prize--${p.place}">
        <div class="place">#${esc(p.place)}</div>
        <h3>${esc(p.title)}</h3>
        <ul>${(p.items || []).map(i => `<li>${md(i)}</li>`).join('')}</ul>
      </article>`).join('')}</div>`;
  }

  function awards(a) {
    pageHero(a.title, a.subtitle);
    set('awards-content', podium(a.places) + (a.image ? `<img class="awards-img" src="${esc(safeUrl(a.image))}" alt="${esc(a.subtitle)}" loading="lazy">` : ''));
    set('past-awards', a.past?.length ? `
      <div class="section-head"><span class="eyebrow">archive.awards()</span><h2>${esc(a.pastTitle)}</h2></div>${podium(a.past)}` : '');
  }

  function archive(a) {
    pageHero(a.title, a.subtitle);
    const yt = ytId;
    set('archive-content', `<div class="years">${a.years.map(y => `
      <article class="card year" id="y${esc(y.year)}">
        <div class="year-label">ISTC ${esc(y.year)}${y.subtitle ? `<small>${esc(y.subtitle)}</small>` : ''}</div>
        <div class="reports">${(y.reports || []).map(r => r.url
          ? `<a class="btn btn--outline report-btn" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.label)} (PDF)</a>`
          : `<span class="btn report-btn is-disabled" aria-disabled="true">${esc(r.label)} – בקרוב</span>`).join('')}</div>
        ${y.note || y.video ? `<div class="year-extra">
          ${y.note ? `<p class="note">${md(y.note)}</p>` : ''}
          ${y.video && yt(y.video) ? `<div class="video" style="margin-top:12px"><iframe src="https://www.youtube-nocookie.com/embed/${yt(y.video)}" title="ISTC ${esc(y.year)}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>` : ''}
        </div>` : ''}
      </article>`).join('')}</div>`);
    if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
  }

  function nav(c) {
    const navEl = document.querySelector('.nav');
    if (!navEl || !c.registration.open || navEl.querySelector('[data-reg]')) return;
    const a = document.createElement('a');
    a.href = `register.html?year=${encodeURIComponent(c.registration.year)}`;
    a.textContent = 'הרשמה';
    a.dataset.reg = '1';
    if (location.pathname.endsWith('register.html')) a.setAttribute('aria-current', 'page');
    navEl.insertBefore(a, navEl.querySelector('.nav-ext'));
  }

  async function load() {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    try {
      const r = await fetch('/api/content', { signal: ctrl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch {
      return (await fetch('data/default-content.json')).json();
    } finally { clearTimeout(t); }
  }

  load().then(c => {
    window.ISTC_CONTENT = c;
    const page = document.body.dataset.page;
    nav(c);
    footer(c.footer);
    if (page === 'home') { hero(c); about(c.about); video(c.video); schedule(c.schedule); stats(c.stats); sponsors(c.sponsors); contact(c.contact); }
    if (page === 'rules') rules(c.rules);
    if (page === 'awards') awards(c.awards);
    if (page === 'archive') archive(c.archive);
    document.body.classList.add('is-ready');
    document.dispatchEvent(new CustomEvent('istc:content', { detail: c }));
  });
})();
