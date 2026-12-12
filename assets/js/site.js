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
  const STATUS_HE = { DONE: 'הסתיים', CLOSED: 'נסגר', OPEN: 'פתוח', NEXT: 'הבא', FINAL: 'גמר', RESULTS: 'תוצאות' };

  function hero(c) {
    const h = c.hero, r = c.registration;
    const regBtn = r.open
      ? `<a class="btn btn--primary" href="register.html?year=${esc(r.year)}">${esc(r.openText)}</a>`
      : `<span class="btn is-disabled" aria-disabled="true">${esc(r.closedText)}</span>`;
    set('hero-content', `
        <h1>${esc(h.titleStart)} ${esc(h.titleAccent)} ${esc(h.titleEnd)}</h1>
        <p class="lead">${md(h.lead)}</p>
        ${h.prizeText ? `<div class="hero-prize"><span class="hero-prize-label">${esc(h.prizeLabel)}</span><p>${md(h.prizeText)}</p></div>` : ''}
        <div class="hero-actions">
          ${regBtn}
          <a class="btn btn--ghost" href="#results">התחרות במספרים</a>
        </div>
        ${h.finalDate ? `<div class="hero-final"><strong>${esc(h.finalDate)}</strong><span>${esc(h.finalLabel)}</span></div>` : ''}`);
  }

  function about(a) {
    set('about-content', `
      <div>
        
        <h2>${esc(a.title)}</h2>
        <p>${md(a.intro)}</p>
        ${a.rounds?.length ? `<p><strong>${esc(a.roundsTitle)}</strong></p>
        <ul class="rounds">${a.rounds.map(x => `<li>${x.date ? `<span class="round-date">${esc(x.date)}</span>` : ''}<span>${md(x.text)}</span></li>`).join('')}</ul>` : ''}
        ${(a.paragraphs || []).map(p => `<p class="publish-links">${md(p)}</p>`).join('')}
      </div>
      ${heroVideoId ? '<div class="about-game" id="about-game" aria-live="polite"></div>'
        : a.image ? `<img src="${esc(safeUrl(a.image))}" alt="" loading="lazy" width="1600" height="1200">` : ''}`);
  }

  let heroVideoId = '';
  // YouTube id from any link form: watch?v=, youtu.be/, shorts/, embed/, live/ or a bare id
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

  function video(v) {
    const sec = $('video');
    const id = ytId(v?.url);
    if (!sec) return;
    if (document.body.dataset.page === 'home') { sec.hidden = true; return; } // shown in the hero instead
    sec.hidden = !id;
    if (!id) return;
    set('video-content', `
      <div class="section-head"><h2>${esc(v.title || 'ISTC בווידאו')}</h2>${v.subtitle ? `<p>${md(v.subtitle)}</p>` : ''}</div>
      <div class="video video--home"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0" title="${esc(v.title || 'ISTC')}" loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`);
  }

  function schedule(s) {
    set('schedule-content', `
      <div class="section-head"><h2>${esc(s.title)}</h2></div>
      <div class="runlog">
        <ol>${s.items.map(i => `<li class="is-${STATUS[i.status] || 'open'}"><span class="status status--${STATUS[i.status] || 'open'}">${esc(STATUS_HE[i.status] || i.status)}</span>
          <div class="when">${esc(i.date)}${i.time ? `<small>${esc(i.time)}</small>` : ''}</div><div class="what">${md(i.text)}</div></li>`).join('')}</ol>
      </div>`);
  }

  function stats(s) {
    set('stats-content', `
      <div class="section-head"><h2>${esc(s.title)}</h2></div>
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
      <div class="section-head"><h2>${esc(s.title)}</h2>${s.subtitle ? `<p>${esc(s.subtitle)}</p>` : ''}</div>
      <div class="sponsors">${s.items.map(i => `<a class="sponsor" href="${esc(safeUrl(i.url))}"${ext(i.url)} title="${esc(i.name)}"><img src="${esc(safeUrl(i.logo))}" alt="${esc(i.name)}"></a>`).join('')}</div>`);
  }

  const SOCIAL = {
    linkedin: ['LinkedIn', '<svg viewBox="0 0 24 24"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3zM9.5 9.5h3.8v1.6h.05c.53-1 1.84-2.05 3.79-2.05 4.05 0 4.8 2.67 4.8 6.14V21h-4v-5.2c0-1.24-.02-2.84-1.73-2.84-1.73 0-2 1.35-2 2.75V21h-4z"/></svg>'],
    facebook: ['Facebook', '<svg viewBox="0 0 24 24"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>'],
    instagram: ['Instagram', '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm5.3-3.6a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z"/></svg>'],
    tiktok: ['TikTok', '<svg viewBox="0 0 24 24"><path d="M16.6 2c.4 2.6 1.9 4.2 4.4 4.4v3.3a7.6 7.6 0 0 1-4.3-1.3v6.8A6.3 6.3 0 1 1 10.4 9v3.4a3 3 0 1 0 2.9 3V2z"/></svg>'],
    website: ['אתר', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5s1.3-6.7 3.9-9.5z"/></svg>'],
  };
  function judges(j) {
    const sec = $('judges');
    const list = (j?.items || []).filter(x => x.name);
    if (!sec) return;
    sec.hidden = !list.length;
    if (!list.length) return;
    const initials = n => esc(String(n).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(''));
    set('judges-content', `
      <div class="section-head"><h2>${esc(j.title || 'שופטי התחרות')}</h2>${j.subtitle ? `<p>${md(j.subtitle)}</p>` : ''}</div>
      <div class="judges">${list.map(x => {
        const url = u => { u = String(u || '').trim(); return !u ? '' : /^https?:\/\//i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}/i.test(u) ? `https://${u}` : ''; };
        const links = Object.entries(SOCIAL).filter(([k]) => url(x[k]))
          .map(([k, [label, icon]]) => `<a href="${esc(url(x[k]))}" target="_blank" rel="noopener" aria-label="${label} – ${esc(x.name)}" title="${label}">${icon}</a>`).join('');
        return `<article class="judge">
          ${x.photo ? `<img class="judge-photo" src="${esc(safeUrl(x.photo))}" alt="${esc(x.name)}" loading="lazy">` : `<div class="judge-photo judge-photo--empty" aria-hidden="true">${initials(x.name)}</div>`}
          <h3>${esc(x.name)}</h3>
          ${x.role || x.company ? `<p class="judge-role">${esc(x.role || '')}${x.role && x.company ? '<br>' : ''}${x.company ? `<span>${esc(x.company)}</span>` : ''}</p>` : ''}
          ${x.bio ? `<div class="judge-bio">${String(x.bio).trim().split(/\n\s*\n/).map(p => `<p>${md(p).replace(/\n/g, '<br>')}</p>`).join('')}</div>` : ''}
          ${links ? `<div class="judge-social">${links}</div>` : ''}
        </article>`;
      }).join('')}</div>`);
  }

  function contact(c) {
    set('contact-text', `
      <h2>${esc(c.title)}</h2>
      <p>${md(c.text)}</p>
      <ul class="contact-details">
        ${c.address ? `<li><span class="cd-label">כתובת</span>${esc(c.address)}</li>` : ''}
        ${c.email ? `<li><span class="cd-label">מייל</span><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>` : ''}
        ${c.phone ? `<li><span class="cd-label">טלפון</span><a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a></li>` : ''}
      </ul>
      <img class="contact-art" src="assets/img/contact-illustration.svg" alt="" width="480" height="340" loading="lazy">`);
    const q = c.mapQuery || c.address;
    const map = $('map');
    if (map) {
      map.hidden = !q;
      if (q) map.innerHTML = `
        <div class="container">
          <div class="map-head"><h2>${esc(c.mapTitle || 'איך מגיעים')}</h2>${c.address ? `<p>${esc(c.address)}</p>` : ''}</div>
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
      <div class="section-head"><h2>${esc(r.docTitle)}</h2></div>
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
    navEl.append(a);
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
    if (page === 'home') { heroVideoId = ytId(c.video?.url); hero(c); about(c.about); video(c.video); schedule(c.schedule); stats(c.stats); sponsors(c.sponsors); judges(c.judges); contact(c.contact); }
    if (page === 'rules') rules(c.rules);
    if (page === 'awards') awards(c.awards);
    if (page === 'archive') archive(c.archive);
    document.body.classList.add('is-ready');
    document.dispatchEvent(new CustomEvent('istc:content', { detail: c }));
  });
})();
