// ISTC admin – content editor, registration forms, registrants, messages, users.
(() => {
  // ---------- helpers ----------
  const $ = s => document.querySelector(s);
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && k !== 'list' && k !== 'type') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(c));
    return el;
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const fmtDate = iso => { try { return new Date(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }); } catch { return iso; } };

  let toastTimer;
  function toast(msg, err = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('is-error', err);
    t.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-show'), 3200);
  }

  async function api(method, path, body, raw) {
    const opts = { method, headers: { 'x-requested-with': 'istc-admin' }, credentials: 'same-origin' };
    if (raw) { opts.body = raw.body; opts.headers['Content-Type'] = raw.type; opts.headers['x-filename'] = encodeURIComponent(raw.name); }
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    const res = await fetch('/api' + path, opts);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.endsWith('/login')) { showLogin(); throw new Error('נדרשת התחברות'); }
    if (!res.ok) throw new Error(data.error || `שגיאה (${res.status})`);
    return data;
  }

  // ---------- state ----------
  const S = { me: null, content: null, saved: '', forms: [], dirty: false, regsCache: {} };
  const setDirty = () => {
    S.dirty = JSON.stringify(S.content) !== S.saved;
    const d = $('#dirty');
    if (d) d.hidden = !S.dirty;
  };
  window.addEventListener('beforeunload', e => { if (S.dirty || S.formDirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- auth ----------
  function showLogin() {
    $('#app-view').hidden = true;
    $('#login-view').hidden = false;
    $('#l-email').focus();
  }
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    $('#login-error').textContent = '';
    try {
      await api('POST', '/admin/login', { email: $('#l-email').value, password: $('#l-pw').value });
      $('#l-pw').value = '';
      boot();
    } catch (err) { $('#login-error').textContent = err.message; }
  });
  $('#logout').addEventListener('click', async () => {
    if ((S.dirty || S.formDirty) && !confirm('יש שינויים שלא נשמרו. לצאת בכל זאת?')) return;
    await api('POST', '/admin/logout').catch(() => {});
    S.dirty = S.formDirty = false;
    showLogin();
  });
  $('#admin-menu').addEventListener('click', () => $('.side').classList.toggle('is-open'));

  async function boot() {
    try { S.me = await api('GET', '/admin/me'); } catch { return showLogin(); }
    $('#login-view').hidden = true;
    $('#app-view').hidden = false;
    $('#me-email').textContent = S.me.email;
    $('#mail-warning').hidden = S.me.mail;
    S.content = await api('GET', '/content');
    S.saved = JSON.stringify(S.content);
    await loadForms();
    route();
  }

  async function loadForms() { S.forms = await api('GET', '/admin/forms'); }

  // ---------- router ----------
  const TITLES = { home: 'דף הבית', rules: 'כללי התחרות', awards: 'הפרסים', archive: 'ארכיון', forms: 'טפסי הרשמה', registrants: 'נרשמים', messages: 'פניות מהאתר', users: 'משתמשים', tasks: 'משימות' };
  window.addEventListener('hashchange', () => {
    if (S.formDirty && !confirm('יש שינויים בטופס שלא נשמרו. לעזוב בלי לשמור?')) { history.back(); return; }
    S.formDirty = false;
    route();
  });
  function route() {
    let [tab, arg] = location.hash.slice(1).split('/');
    tab ||= 'home';
    document.querySelectorAll('#side-nav a').forEach(a => a.classList.toggle('is-active', a.dataset.tab === tab));
    $('.side').classList.remove('is-open');
    $('#view-title').textContent = TITLES[tab] || '';
    $('#top-actions').innerHTML = '';
    const view = $('#view');
    view.innerHTML = '';
    if (['home', 'rules', 'awards', 'archive'].includes(tab)) return contentView(tab, view);
    if (tab === 'forms') return arg ? formEditor(arg, view) : loadForms().then(() => formsList(view));
    if (tab === 'registrants') return loadForms().then(() => registrants(arg, view));
    if (tab === 'messages') return messages(view);
    if (tab === 'tasks') return tasks(view);
    if (tab === 'users') return users(view);
  }

  // ---------- generic editors ----------
  function field(label, input, hint) {
    return h('div', { class: 'field' }, h('label', {}, label), input, hint ? h('small', { class: 'hint' }, hint) : null);
  }

  function uploadInput(obj, key, accept, onChange) {
    const text = h('input', { type: 'text', value: obj[key] || '', dir: 'ltr', placeholder: accept.includes('pdf') ? 'קישור לקובץ PDF' : 'קישור לתמונה',
      oninput: e => { obj[key] = e.target.value; refreshThumb(); onChange(); } });
    const thumb = h('img', { class: 'thumb', alt: '' });
    const refreshThumb = () => {
      const isImg = obj[key] && !/\.pdf($|\?)/i.test(obj[key]) && !accept.includes('pdf');
      thumb.hidden = !isImg;
      if (isImg) thumb.src = obj[key];
    };
    refreshThumb();
    const file = h('input', { type: 'file', accept, onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        toast('מעלה קובץ…');
        const r = await api('POST', '/admin/upload', undefined, { body: f, type: f.type, name: f.name });
        obj[key] = r.url; text.value = r.url; refreshThumb(); onChange();
        toast('הקובץ הועלה. לא לשכוח לשמור.');
      } catch (err) { toast(err.message, true); }
      e.target.value = '';
    } });
    const btn = h('label', { class: 'btn btn--outline' }, accept.includes('pdf') ? 'העלאת PDF' : 'העלאת תמונה', file);
    const open = h('a', { class: 'btn btn--outline btn-sm', target: '_blank', rel: 'noopener', onclick: e => { if (!obj[key]) e.preventDefault(); else e.currentTarget.href = obj[key]; } }, 'צפייה');
    return h('div', { class: 'upload' }, thumb, text, btn, open);
  }

  // spec: {k, l, t, hint, options, item (list), title (list item title key), add (default item)}
  function editor(obj, specs, onChange) {
    const wrap = h('div', { class: 'grid2' });
    const full = [];
    for (const s of specs) {
      let el;
      const v = obj[s.k];
      switch (s.t) {
        case 'bool':
          el = h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: Boolean(v), onchange: e => { obj[s.k] = e.target.checked; onChange(s.k); } }), s.l);
          full.push(el); continue;
        case 'textarea': case 'md':
          el = field(s.l, h('textarea', { value: v ?? '', rows: s.rows || 3, oninput: e => { obj[s.k] = e.target.value; onChange(s.k); } }),
            s.hint || (s.t === 'md' ? 'קישור: [טקסט](https://...) · הדגשה: **טקסט**' : ''));
          full.push(el); continue;
        case 'select':
          el = field(s.l, h('select', { onchange: e => { obj[s.k] = e.target.value; onChange(s.k); } },
            ...s.options.map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return h('option', { value: val, selected: String(v) === String(val) }, lab); })), s.hint);
          break;
        case 'date':
          el = field(s.l, h('input', { type: 'date', value: v ?? '', dir: 'ltr', onchange: e => { obj[s.k] = e.target.value; onChange(s.k); } }), s.hint);
          break;
        case 'number':
          el = field(s.l, h('input', { type: 'number', value: v ?? '', dir: 'ltr', oninput: e => { obj[s.k] = e.target.value === '' ? '' : Number(e.target.value); onChange(s.k); } }), s.hint);
          break;
        case 'image': case 'pdf':
          el = field(s.l, uploadInput(obj, s.k, s.t === 'pdf' ? 'application/pdf' : 'image/png,image/jpeg,image/webp,image/gif', () => onChange(s.k)), s.hint);
          full.push(el); continue;
        case 'list':
          obj[s.k] = Array.isArray(v) ? v : [];
          full.push(listEditor(s, obj[s.k], () => onChange(s.k)));
          continue;
        case 'strings':
          obj[s.k] = Array.isArray(v) ? v : [];
          full.push(stringsEditor(s, obj[s.k], () => onChange(s.k)));
          continue;
        default:
          el = field(s.l, h('input', { type: 'text', value: v ?? '', dir: s.ltr ? 'ltr' : null, oninput: e => { obj[s.k] = e.target.value; onChange(s.k); } }), s.hint);
      }
      wrap.append(el);
    }
    return h('div', { class: 'list' }, wrap.children.length ? wrap : null, ...full);
  }

  function moveBtns(arr, i, rerender, onChange) {
    return [
      h('button', { type: 'button', class: 'icon-btn', title: 'למעלה', disabled: i === 0, onclick: () => { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; onChange(); rerender(); } }, '↑'),
      h('button', { type: 'button', class: 'icon-btn', title: 'למטה', disabled: i === arr.length - 1, onclick: () => { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; onChange(); rerender(); } }, '↓'),
      h('button', { type: 'button', class: 'icon-btn danger', title: 'מחיקה', onclick: () => { if (confirm('למחוק את הפריט?')) { arr.splice(i, 1); onChange(); rerender(); } } }, '✕'),
    ];
  }

  function listEditor(s, arr, onChange) {
    const box = h('div', { class: 'list' });
    const render = () => {
      box.innerHTML = '';
      box.append(h('strong', {}, s.l));
      arr.forEach((item, i) => {
        const title = h('span', { class: 'item-title' }, (s.title && item[s.title]) || `${s.itemName || 'פריט'} ${i + 1}`);
        box.append(h('div', { class: 'item' },
          h('div', { class: 'item-bar' }, title, ...moveBtns(arr, i, render, onChange)),
          editor(item, s.item, k => { if (k === s.title) title.textContent = item[s.title] || `${s.itemName || 'פריט'} ${i + 1}`; onChange(); })));
      });
      box.append(h('button', { type: 'button', class: 'add-btn', onclick: () => { arr.push(clone(s.add || {})); onChange(); render(); } }, `+ הוספת ${s.itemName || 'פריט'}`));
    };
    render();
    return box;
  }

  function stringsEditor(s, arr, onChange) {
    const box = h('div', { class: 'list' });
    const render = () => {
      box.innerHTML = '';
      box.append(h('strong', {}, s.l));
      arr.forEach((txt, i) => {
        box.append(h('div', { class: 'item' },
          h('div', { class: 'item-bar' }, h('span', { class: 'item-title' }, `${s.itemName || 'שורה'} ${i + 1}`), ...moveBtns(arr, i, render, onChange)),
          h('textarea', { value: txt, rows: 2, oninput: e => { arr[i] = e.target.value; onChange(); } })));
      });
      box.append(h('small', { class: 'hint' }, 'קישור: [טקסט](https://...) · הדגשה: **טקסט**'));
      box.append(h('button', { type: 'button', class: 'add-btn', onclick: () => { arr.push(''); onChange(); render(); } }, `+ הוספת ${s.itemName || 'שורה'}`));
    };
    render();
    return box;
  }

  // Who gets an email for each new contact message / registration
  function notifyPanel(kind, title, hint) {
    const input = h('input', { type: 'text', dir: 'ltr', placeholder: 'name@example.com, other@example.com' });
    const status = h('small', { class: 'hint' });
    const show = n => {
      input.value = (n[kind] || []).join(', ');
      status.textContent = n[kind]?.length ? '' : n.envFallback?.length ? `כרגע נשלח לכתובת מההגדרות ב-Netlify: ${n.envFallback.join(', ')}` : 'כרגע לא נשלחות התראות במייל.';
    };
    api('GET', '/admin/notify').then(show).catch(() => {});
    const save = h('button', { class: 'btn btn--blue', style: 'justify-self:start', onclick: async () => {
      try {
        const cur = await api('GET', '/admin/notify');
        const n = await api('PUT', '/admin/notify', { contact: cur.contact, registration: cur.registration, [kind]: input.value });
        show({ ...n, envFallback: cur.envFallback }); toast('נשמר');
      } catch (e) { toast(e.message, true); }
    } }, 'שמירה');
    const note = S.me.mail ? null : h('p', { class: 'note' }, '⚠️ שליחת מיילים עדיין לא מחוברת, ולכן ההתראות יתחילו להישלח רק אחרי החיבור. בינתיים הכול נשמר כאן באזור הניהול.');
    return panel(title, 'אפשר כמה כתובות, מופרדות בפסיק', h('div', { class: 'list' }, field('כתובות מייל', input, hint), status, note, save));
  }

  function panel(title, sub, body, open = false) {
    return h('details', { class: 'panel', open }, h('summary', {}, title, sub ? h('small', {}, sub) : null), h('div', { class: 'panel-body' }, body));
  }

  // ---------- content schema ----------
  const STATUS = ['DONE', 'CLOSED', 'OPEN', 'NEXT', 'FINAL', 'RESULTS'];
  const SCHEMA = {
    home: [
      ['registration', 'כפתור ההרשמה', 'מופיע בראש העמוד ובתפריט', null],
      ['hero', 'ראש העמוד', 'כותרת, פרס ראשון ותאריך הגמר', [
        { k: 'titleStart', l: 'כותרת – התחלה' }, { k: 'titleAccent', l: 'כותרת – החלק הצבעוני' }, { k: 'titleEnd', l: 'כותרת – סוף' },
        { k: 'finalDate', l: 'תאריך הגמר', ltr: true }, { k: 'finalLabel', l: 'כיתוב מתחת לתאריך' }, { k: 'prizeLabel', l: 'כותרת הפרס' },
        { k: 'lead', l: 'שורת פתיחה', t: 'md' }, { k: 'prizeText', l: 'הפרס הראשון', t: 'md' }]],
      ['about', 'התחרות', 'הסבר על התחרות ושלבי המוקדמות', [
        { k: 'title', l: 'כותרת' }, { k: 'roundsTitle', l: 'כותרת שלבי המוקדמות' },
        { k: 'intro', l: 'פסקת פתיחה', t: 'md', rows: 4 },
        { k: 'rounds', l: 'שלבי המוקדמות', t: 'list', itemName: 'סבב', title: 'text', add: { date: '', text: '' },
          item: [{ k: 'date', l: 'תאריך קצר (למשל 12.04)', ltr: true }, { k: 'text', l: 'תיאור', t: 'md', rows: 2 }] },
        { k: 'paragraphs', l: 'פסקאות נוספות', t: 'strings', itemName: 'פסקה' },
        { k: 'image', l: 'תמונה', t: 'image' }]],
      ['video', 'סרטון בדף הבית', 'קישור מיוטיוב, מופיע אחרי "התחרות"', null],
      ['schedule', 'לוחות זמנים', 'רשימת השלבים והתאריכים', [
        { k: 'title', l: 'כותרת' },
        { k: 'items', l: 'שלבים', t: 'list', itemName: 'שלב', title: 'text', add: { status: 'OPEN', date: '', time: '', text: '' },
          item: [{ k: 'date', l: 'תאריך' }, { k: 'time', l: 'שעות', ltr: true },
            { k: 'status', l: 'סטטוס (תווית)', t: 'select', options: STATUS, hint: 'DONE/CLOSED ירוק · OPEN/NEXT כחול · FINAL/RESULTS כתום' },
            { k: 'text', l: 'תיאור', t: 'md', rows: 2 }] }]],
      ['stats', 'התחרות במספרים', 'כרטיסי סיכום', [
        { k: 'title', l: 'כותרת' },
        { k: 'cards', l: 'כרטיסים', t: 'list', itemName: 'כרטיס', title: 'title', add: { title: '', hours: '', teams: '', bugs: '', link: '', linkText: 'לדוח המסכם' },
          item: [{ k: 'title', l: 'כותרת' }, { k: 'hours', l: 'שעות', ltr: true }, { k: 'teams', l: 'צוותי בדיקות', ltr: true }, { k: 'bugs', l: 'תקלות', ltr: true },
            { k: 'link', l: 'קישור', ltr: true, hint: 'למשל archive.html#y2026' }, { k: 'linkText', l: 'טקסט הכפתור' }] }]],
      ['sponsors', 'נותני החסות', 'לוגואים וקישורים', [
        { k: 'title', l: 'כותרת' }, { k: 'subtitle', l: 'תת-כותרת' },
        { k: 'items', l: 'נותני חסות', t: 'list', itemName: 'נותן חסות', title: 'name', add: { name: '', url: '', logo: '' },
          item: [{ k: 'name', l: 'שם' }, { k: 'url', l: 'קישור לאתר', ltr: true }, { k: 'logo', l: 'לוגו', t: 'image' }] }]],
      ['judges', 'שופטים', 'מוצג מתחת לנותני החסות, 4 בשורה', [
        { k: 'title', l: 'כותרת' }, { k: 'subtitle', l: 'תת-כותרת' },
        { k: 'items', l: 'שופטים', t: 'list', itemName: 'שופט/ת', title: 'name', add: { name: '', role: '', company: '', photo: '', bio: '', linkedin: '', facebook: '', instagram: '', tiktok: '', website: '' },
          item: [{ k: 'name', l: 'שם מלא' }, { k: 'role', l: 'טייטל (תפקיד)' }, { k: 'company', l: 'מקום עבודה' },
            { k: 'photo', l: 'תמונה', t: 'image', hint: 'מומלץ תמונה ריבועית' }, { k: 'bio', l: 'ביוגרפיה', t: 'md', rows: 4 },
            { k: 'linkedin', l: 'LinkedIn', ltr: true }, { k: 'facebook', l: 'Facebook', ltr: true }, { k: 'instagram', l: 'Instagram', ltr: true },
            { k: 'tiktok', l: 'TikTok', ltr: true }, { k: 'website', l: 'אתר אינטרנט', ltr: true, hint: 'רק רשתות שימולאו יוצגו באתר' }] }]],
      ['contact', 'צור קשר, כתובת ומפה', 'מופיע בתחתית העמוד', null],
      ['footer', 'תחתית האתר', 'טקסט ורשתות חברתיות', [
        { k: 'youtube', l: 'YouTube', ltr: true }, { k: 'facebook', l: 'Facebook', ltr: true }, { k: 'x', l: 'X (Twitter)', ltr: true },
        { k: 'about', l: 'טקסט בתחתית', t: 'md' }]],
    ],
    rules: [['rules', 'כללי התחרות', '', [
      { k: 'title', l: 'כותרת העמוד' }, { k: 'subtitle', l: 'תת-כותרת' }, { k: 'sectionTitle', l: 'כותרת החלק הראשון' }, { k: 'docTitle', l: 'כותרת התקנון' },
      { k: 'intro', l: 'פתיחה', t: 'md' },
      { k: 'items', l: 'סעיפים', t: 'list', itemName: 'סעיף', title: 'label', add: { label: '', text: '' },
        item: [{ k: 'label', l: 'כותרת הסעיף' }, { k: 'text', l: 'תוכן', t: 'md', rows: 2 }] },
      { k: 'pdf', l: 'קובץ התקנון המלא (PDF)', t: 'pdf' },
      { k: 'noPdfText', l: 'טקסט כשאין קובץ', t: 'md' }]]],
    awards: [['awards', 'הפרסים', '', [
      { k: 'title', l: 'כותרת העמוד' }, { k: 'subtitle', l: 'תת-כותרת' },
      { k: 'places', l: 'הפרסים השנה', t: 'list', itemName: 'מקום', title: 'title', add: { place: 1, title: '', items: [] },
        item: [{ k: 'place', l: 'מקום', t: 'select', options: ['1', '2', '3'] }, { k: 'title', l: 'כותרת' }, { k: 'items', l: 'פרסים', t: 'strings', itemName: 'פרס' }] },
      { k: 'image', l: 'תמונת הפרסים', t: 'image' }]]],
    archive: [['archive', 'ארכיון התחרות', 'שנים, דוחות וסרטונים', [
      { k: 'title', l: 'כותרת העמוד' }, { k: 'subtitle', l: 'תת-כותרת' },
      { k: 'years', l: 'שנים', t: 'list', itemName: 'שנה', title: 'year', add: { year: '', subtitle: '', note: '', video: '', reports: [{ label: 'דוח מוקדמות', url: '' }, { label: 'דוח גמר', url: '' }] },
        item: [{ k: 'year', l: 'שנה', ltr: true }, { k: 'subtitle', l: 'תת-כותרת' }, { k: 'video', l: 'סרטון YouTube (קישור או מזהה)', ltr: true },
          { k: 'note', l: 'הערה / נתונים', t: 'md', rows: 2 },
          { k: 'reports', l: 'דוחות', t: 'list', itemName: 'דוח', title: 'label', add: { label: '', url: '' },
            item: [{ k: 'label', l: 'שם הדוח' }, { k: 'url', l: 'קובץ', t: 'pdf' }] }] }]]],
  };

  function saveButtons() {
    const dirty = h('span', { id: 'dirty', class: 'dirty-dot', hidden: !S.dirty }, '● שינויים לא שמורים');
    const save = h('button', { class: 'btn btn--blue', onclick: saveContent }, 'שמירה');
    const view = h('a', { class: 'btn btn--outline', href: 'index.html', target: '_blank', rel: 'noopener' }, 'צפייה באתר');
    const undo = h('button', { class: 'btn btn--outline', onclick: () => {
      if (!S.dirty || confirm('לבטל את כל השינויים שלא נשמרו?')) { S.content = JSON.parse(S.saved); setDirty(); route(); }
    } }, 'ביטול שינויים');
    $('#top-actions').append(dirty, undo, view, save);
  }

  async function saveContent() {
    try {
      await api('PUT', '/admin/content', S.content);
      S.saved = JSON.stringify(S.content);
      setDirty();
      toast('נשמר! השינויים כבר באתר.');
    } catch (e) { toast(e.message, true); }
  }

  function contentView(tab, view) {
    saveButtons();
    const onChange = () => setDirty();
    SCHEMA[tab].forEach(([key, title, sub, specs], idx) => {
      S.content[key] ||= {};
      let body;
      if (key === 'registration') body = registrationEditor(S.content.registration, onChange);
      else if (key === 'contact') body = contactEditor(S.content.contact, onChange);
      else if (key === 'video') body = videoEditor(S.content.video, onChange);
      else body = editor(S.content[key], specs, onChange);
      view.append(panel(title, sub, body, tab !== 'home' || idx === 0));
    });
  }

  function registrationEditor(r, onChange) {
    const years = S.forms.map(f => [f.year, f.year]);
    if (r.year && !S.forms.some(f => f.year === String(r.year))) years.unshift([String(r.year), `${r.year} (לא נוצר טופס)`]);
    const status = h('p', { class: 'note' });
    const refresh = () => {
      const f = S.forms.find(x => x.year === String(r.year));
      if (!f) { status.textContent = `⚠️ עדיין לא נוצר טופס הרשמה לשנת ${r.year}. `; status.append(h('a', { href: '#forms', class: 'add-btn' }, 'ליצירת טופס חדש')); }
      else if (r.open && !f.isOpenNow) status.textContent = `⚠️ הכפתור פתוח, אבל טופס ההרשמה של ${r.year} סגור. כדאי לפתוח גם את הטופס (בטפסי הרשמה).`;
      else status.textContent = `טופס ${r.year}: ${f.isOpenNow ? 'פתוח להרשמה' : 'סגור'} · ${f.count} נרשמים`;
    };
    refresh();
    const ed = editor(r, [
      { k: 'open', l: 'ההרשמה פתוחה – להציג כפתור "הרשמה" בראש העמוד ובתפריט', t: 'bool' },
      { k: 'year', l: 'טופס ההרשמה (שנה)', t: 'select', options: years.length ? years : [String(new Date().getFullYear())] },
      { k: 'openText', l: 'טקסט הכפתור כשההרשמה פתוחה' },
      { k: 'closedText', l: 'טקסט כשההרשמה סגורה' },
    ], () => { onChange(); refresh(); });
    return h('div', { class: 'list' }, ed, status);
  }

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

  function videoEditor(v, onChange) {
    const frame = h('iframe', { title: 'תצוגת הסרטון', allowfullscreen: true });
    const note = h('p', { class: 'note' });
    const wrap = h('div', { class: 'map-preview video-preview' }, frame);
    let t;
    const upd = () => {
      const id = ytId(v.url);
      wrap.hidden = !id;
      if (id) { const src = `https://www.youtube-nocookie.com/embed/${id}?rel=0`; if (frame.src !== src) frame.src = src; }
      note.textContent = !v.url ? 'אין קישור: החלק של הסרטון לא מוצג בדף הבית.'
        : id ? '✓ הסרטון יוצג בדף הבית אחרי החלק "התחרות".' : '⚠️ לא זיהיתי קישור יוטיוב. הדביקו קישור כמו https://www.youtube.com/watch?v=…';
    };
    upd();
    const ed = editor(v, [
      { k: 'url', l: 'קישור לסרטון ביוטיוב', ltr: true, hint: 'עובד עם קישור רגיל, קישור שיתוף (youtu.be) או Shorts' },
      { k: 'title', l: 'כותרת' },
      { k: 'subtitle', l: 'טקסט מתחת לכותרת (לא חובה)', t: 'md' },
    ], k => { onChange(); if (k === 'url') { clearTimeout(t); t = setTimeout(upd, 400); } });
    return h('div', { class: 'list' }, ed, note, wrap);
  }

  function contactEditor(c, onChange) {
    const frame = h('iframe', { title: 'תצוגת מפה', loading: 'lazy' });
    let t;
    const upd = () => { const q = c.mapQuery || c.address; frame.src = q ? `https://maps.google.com/maps?q=${encodeURIComponent(q)}&hl=iw&z=15&output=embed` : 'about:blank'; };
    upd();
    const ed = editor(c, [
      { k: 'title', l: 'כותרת' }, { k: 'mapTitle', l: 'כותרת המפה' },
      { k: 'address', l: 'כתובת (מוצגת באתר)' }, { k: 'mapQuery', l: 'חיפוש במפה', hint: 'מה לחפש ב-Google Maps. ריק = לפי הכתובת. ריק בשניהם = בלי מפה' },
      { k: 'email', l: 'מייל ליצירת קשר', ltr: true }, { k: 'phone', l: 'טלפון', ltr: true },
      { k: 'text', l: 'טקסט', t: 'md' },
    ], k => { onChange(); if (k === 'address' || k === 'mapQuery') { clearTimeout(t); t = setTimeout(upd, 700); } });
    return h('div', { class: 'list' }, ed, h('div', { class: 'map-preview' }, frame));
  }

  // ---------- registration forms ----------
  function formsList(view) {
    $('#top-actions').append(h('button', { class: 'btn btn--blue', onclick: () => { newFormBox.scrollIntoView({ behavior: 'smooth' }); yearIn.focus(); } }, '+ טופס לשנה חדשה'));
    const max = Math.max(new Date().getFullYear(), ...S.forms.map(f => Number(f.year)));
    const yearIn = h('input', { type: 'number', value: S.forms.length ? max + 1 : new Date().getFullYear() + 1, dir: 'ltr', min: 2000, max: 2100 });
    const copy = h('select', {}, h('option', { value: '' }, 'טופס בסיסי חדש'), ...S.forms.map(f => h('option', { value: f.year }, `העתקה מטופס ${f.year}`)));
    const newFormBox = h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, 'יצירת טופס הרשמה לשנה חדשה'),
      h('div', { class: 'panel-body' },
        h('div', { class: 'grid2' }, field('שנה', yearIn), field('על בסיס', copy)),
        h('button', { class: 'btn btn--blue', style: 'justify-self:start', onclick: async () => {
          try {
            await api('POST', '/admin/forms', { year: yearIn.value, copyFrom: copy.value });
            await loadForms();
            toast(`נוצר טופס ${yearIn.value}`);
            location.hash = `forms/${yearIn.value}`;
          } catch (e) { toast(e.message, true); }
        } }, 'יצירת הטופס')));
    view.append(S.forms.length ? h('div', { class: 'year-cards' }, ...S.forms.map(f => h('div', { class: 'card year-card' },
      h('div', { class: 'item-bar' }, h('h3', { class: 'item-title' }, `ISTC ${f.year}`), h('span', { class: `pill ${f.isOpenNow ? 'pill--open' : 'pill--closed'}` }, f.isOpenNow ? 'OPEN' : 'CLOSED')),
      h('div', { class: 'note' }, `${f.count} נרשמים · ${f.fields} שדות`),
      String(S.content.registration?.year) === f.year ? h('div', { class: 'note' }, '★ הטופס שמקושר מדף הבית') : null,
      h('div', { class: 'actions' },
        h('a', { class: 'btn btn--blue btn-sm', href: `#forms/${f.year}` }, 'עריכת הטופס'),
        h('a', { class: 'btn btn--outline btn-sm', href: `#registrants/${f.year}` }, 'נרשמים'),
        h('a', { class: 'btn btn--outline btn-sm', href: `register.html?year=${f.year}`, target: '_blank', rel: 'noopener' }, 'צפייה')))))
      : h('div', { class: 'card empty' }, 'עדיין אין טפסי הרשמה. צרו את הטופס הראשון למטה.'));
    view.append(newFormBox, notifyPanel('registration', 'מייל להתראות על נרשמים חדשים', 'על כל הרשמה חדשה יישלח מייל עם פרטי הנרשם לכתובות האלה.'));
  }

  const TYPES = [['text', 'טקסט קצר'], ['textarea', 'טקסט ארוך'], ['email', 'מייל'], ['tel', 'טלפון'], ['number', 'מספר'], ['date', 'תאריך'],
    ['select', 'רשימה נפתחת'], ['radio', 'בחירה אחת (כפתורים)'], ['checkboxes', 'בחירה מרובה'], ['checkbox', 'תיבת סימון אחת (אישור)']];
  const CHOICE = ['select', 'radio', 'checkboxes'];

  async function formEditor(year, view) {
    let form;
    try { form = await api('GET', `/admin/forms/${year}`); } catch (e) { view.append(h('div', { class: 'card empty' }, e.message)); return; }
    $('#view-title').textContent = `טופס הרשמה ${year}`;
    let saved = JSON.stringify(form);
    const dirty = h('span', { class: 'dirty-dot', hidden: true }, '● שינויים לא שמורים');
    const mark = () => { S.formDirty = JSON.stringify(form) !== saved; dirty.hidden = !S.formDirty; };
    const save = async () => {
      if (form.fields.some(f => CHOICE.includes(f.type) && !f.options.length)) return toast('יש שדה בחירה בלי אפשרויות', true);
      try {
        form = await api('PUT', `/admin/forms/${year}`, form);
        saved = JSON.stringify(form); mark(); await loadForms();
        toast('הטופס נשמר');
        renderFields();
      } catch (e) { toast(e.message, true); }
    };
    $('#top-actions').append(dirty,
      h('a', { class: 'btn btn--outline', href: '#forms' }, 'חזרה'),
      h('a', { class: 'btn btn--outline', href: `register.html?year=${year}`, target: '_blank', rel: 'noopener' }, 'צפייה בטופס'),
      h('button', { class: 'btn btn--blue', onclick: save }, 'שמירה'));

    const settings = editor(form, [
      { k: 'open', l: 'הטופס פתוח להרשמה', t: 'bool' },
      { k: 'preventDuplicateEmail', l: 'לחסום הרשמה כפולה עם אותו מייל', t: 'bool' },
      { k: 'title', l: 'כותרת הטופס' },
      { k: 'closeDate', l: 'תאריך סגירה אוטומטי (לא חובה)', t: 'date', hint: 'אחרי התאריך הזה הטופס נסגר לבד' },
      { k: 'maxRegistrations', l: 'מספר נרשמים מקסימלי (לא חובה)', t: 'number' },
      { k: 'intro', l: 'הסבר בראש הטופס', t: 'textarea', rows: 3 },
      { k: 'successMessage', l: 'הודעה אחרי הרשמה', t: 'textarea', rows: 2 },
    ], mark);
    form.confirmation ||= { enabled: false, subject: '', body: '', html: '' };
    const confHead = editor(form.confirmation, [
      { k: 'enabled', l: 'לשלוח לנרשם מייל אישור (למייל שבשדה מסוג "מייל")', t: 'bool' },
      { k: 'subject', l: 'נושא המייל', hint: 'אפשר להכניס פרטי הנרשם עם {{שם השדה}}' },
    ], mark);
    const confBox = h('div');
    const startHtml = form.confirmation.html ||
      (form.confirmation.body || '').split(/\n{2,}/).map(par => `<p>${par.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\n/g, '<br>')}</p>`).join('');
    const confEd = RichEditor(confBox, { placeholders: placeholdersOf(form), upload: uploadImage, html: startHtml, label: 'תוכן מייל האישור' });
    if (!form.confirmation.html && startHtml) { form.confirmation.html = confEd.getHTML(); saved = JSON.stringify(form); }
    confEd.onChange = html => { form.confirmation.html = html; mark(); };
    const conf = h('div', { class: 'list' }, confHead, h('strong', {}, 'תוכן המייל'), confBox);

    const fieldsBox = h('div', { class: 'list' });
    function renderFields() {
      fieldsBox.innerHTML = '';
      form.fields.forEach((f, i) => {
        const opts = h('div', { hidden: !CHOICE.includes(f.type) }, field('אפשרויות (שורה לכל אפשרות)',
          h('textarea', { rows: 3, value: f.options.join('\n'), oninput: e => { f.options = e.target.value.split('\n').map(x => x.trim()).filter(Boolean); mark(); } })));
        const title = h('span', { class: 'item-title' }, f.label || `שדה ${i + 1}`);
        const typeTag = h('span', { class: 'fb-type' }, f.type);
        fieldsBox.append(h('div', { class: 'item fb-field' },
          h('div', { class: 'item-bar' }, title, typeTag, f.required ? h('span', { class: 'req' }, '*') : null, ...moveBtns(form.fields, i, renderFields, mark)),
          h('div', { class: 'fb-row' },
            field('שם השדה', h('input', { value: f.label, oninput: e => { f.label = e.target.value; title.textContent = f.label || `שדה ${i + 1}`; mark(); } })),
            field('סוג', h('select', { onchange: e => { f.type = e.target.value; typeTag.textContent = f.type; opts.hidden = !CHOICE.includes(f.type); mark(); } },
              ...TYPES.map(([v, l]) => h('option', { value: v, selected: f.type === v }, l)))),
            h('label', { class: 'toggle', style: 'padding-bottom:10px' }, h('input', { type: 'checkbox', checked: f.required, onchange: e => { f.required = e.target.checked; mark(); renderFields(); } }), 'חובה')),
          h('div', { class: 'grid2' },
            field('טקסט עזר בתוך השדה', h('input', { value: f.placeholder, oninput: e => { f.placeholder = e.target.value; mark(); } })),
            field('הסבר מתחת לשם השדה', h('input', { value: f.help, oninput: e => { f.help = e.target.value; mark(); } }))),
          opts));
      });
      fieldsBox.append(h('button', { type: 'button', class: 'add-btn', onclick: () => {
        form.fields.push({ id: 'f' + Date.now().toString(36), label: '', type: 'text', required: false, placeholder: '', help: '', options: [] });
        mark(); renderFields();
        fieldsBox.querySelectorAll('.item')[form.fields.length - 1]?.querySelector('input')?.focus();
      } }, '+ הוספת שדה'));
    }
    renderFields();

    const isHome = String(S.content.registration?.year) === String(year);
    const linkHome = h('div', { class: 'list' },
      h('p', { class: 'note' }, isHome ? `★ זה הטופס שמקושר מכפתור ההרשמה בדף הבית (הכפתור ${S.content.registration.open ? 'מוצג' : 'מוסתר'}).`
        : 'הטופס הזה לא מקושר מדף הבית.'),
      h('div', { class: 'dialog-actions' },
        h('button', { class: 'btn btn--outline', onclick: async () => {
          S.content.registration.year = Number(year);
          S.content.registration.open = true;
          if (!form.open) { form.open = true; await save(); }
          await saveContent(); route();
        } }, isHome && S.content.registration.open ? 'הטופס פתוח ומקושר ✓' : 'לפתוח את הטופס ולהציג כפתור הרשמה בדף הבית'),
        h('a', { class: 'btn btn--outline', href: `#registrants/${year}` }, 'לרשימת הנרשמים'),
        h('button', { class: 'btn btn--danger', onclick: async () => {
          if (!confirm(`למחוק את טופס ${year}? אפשר רק כשאין נרשמים.`)) return;
          try { await api('DELETE', `/admin/forms/${year}`); S.formDirty = false; await loadForms(); toast('הטופס נמחק'); location.hash = 'forms'; } catch (e) { toast(e.message, true); }
        } }, 'מחיקת הטופס')));

    view.append(
      panel('הגדרות הטופס', '', settings, true),
      panel('שדות הטופס', `${form.fields.length} שדות`, fieldsBox, true),
      panel('מייל אישור לנרשם', form.confirmation.enabled ? 'פעיל' : 'כבוי', conf),
      panel('קישור מדף הבית', '', linkHome, true));
  }

  // ---------- registrants ----------
  const cell = v => Array.isArray(v) ? v.join(', ') : v === true ? 'כן' : v === false ? 'לא' : (v ?? '');

  async function registrants(year, view) {
    if (!S.forms.length) { view.append(h('div', { class: 'card empty' }, 'אין עדיין טפסי הרשמה. ', h('a', { href: '#forms' }, 'ליצירת טופס חדש'))); return; }
    year ||= String(S.content.registration?.year && S.forms.some(f => f.year === String(S.content.registration.year)) ? S.content.registration.year : S.forms[0].year);
    $('#view-title').textContent = `נרשמים ${year}`;
    const [form, regs] = await Promise.all([api('GET', `/admin/forms/${year}`), api('GET', `/admin/registrations/${year}`)]);
    const selected = new Set();
    let filtered = regs;
    const cols = [...form.fields];
    // values of fields that were removed from the form are still exported
    const extra = [...new Set(regs.flatMap(r => Object.keys(r.values)))].filter(k => !cols.some(c => c.id === k));
    extra.forEach(k => cols.push({ id: k, label: k }));

    const yearSel = h('select', { onchange: e => { location.hash = `registrants/${e.target.value}`; } },
      ...S.forms.map(f => h('option', { value: f.year, selected: f.year === String(year) }, `ISTC ${f.year} (${f.count})`)));
    const search = h('input', { type: 'search', placeholder: 'חיפוש לפי שם, מייל, צוות…', oninput: () => render() });
    const count = h('span', { class: 'count' });
    const delSel = h('button', { class: 'btn btn--danger btn-sm', onclick: async () => {
      if (!selected.size || !confirm(`להסיר ${selected.size} נרשמים מהרשימה? אי אפשר לבטל.`)) return;
      try { await api('POST', `/admin/registrations/${year}/delete`, { ids: [...selected] }); toast(`הוסרו ${selected.size} נרשמים`); await loadForms(); route(); } catch (e) { toast(e.message, true); }
    } }, 'הסרת המסומנים');
    $('#top-actions').append(
      h('button', { class: 'btn btn--outline', onclick: () => exportCsv(year, cols, filtered) }, 'ייצוא לאקסל (CSV)'),
      h('button', { class: 'btn btn--blue', onclick: () => openMail(year, form, () => (selected.size ? regs.filter(r => selected.has(r.id)) : filtered)) }, 'שליחת מייל'));

    const tbody = h('tbody');
    const all = h('input', { type: 'checkbox', title: 'סימון הכל', onchange: e => { filtered.forEach(r => e.target.checked ? selected.add(r.id) : selected.delete(r.id)); render(); } });
    const table = h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, h('th', {}, all), h('th', {}, '#'), h('th', {}, 'תאריך'), ...cols.map(c => h('th', {}, c.label)), h('th', {}, ''))), tbody);

    function render() {
      const q = search.value.trim().toLowerCase();
      filtered = q ? regs.filter(r => Object.values(r.values).some(v => String(cell(v)).toLowerCase().includes(q))) : regs;
      count.textContent = `${filtered.length} מתוך ${regs.length} נרשמים` + (selected.size ? ` · ${selected.size} מסומנים` : '');
      delSel.hidden = !selected.size;
      all.checked = filtered.length > 0 && filtered.every(r => selected.has(r.id));
      tbody.innerHTML = '';
      if (!filtered.length) tbody.append(h('tr', {}, h('td', { colSpan: cols.length + 4, class: 'empty' }, regs.length ? 'אין תוצאות לחיפוש' : 'עדיין אין נרשמים לשנה זו')));
      filtered.forEach((r, i) => tbody.append(h('tr', {},
        h('td', {}, h('input', { type: 'checkbox', checked: selected.has(r.id), onchange: e => { e.target.checked ? selected.add(r.id) : selected.delete(r.id); render(); } })),
        h('td', { class: 'nowrap mono' }, i + 1),
        h('td', { class: 'nowrap' }, fmtDate(r.createdAt)),
        ...cols.map(c => { const v = String(cell(r.values[c.id])); return h('td', { class: v.length < 22 && !v.includes('\n') ? 'nowrap' : null }, v); }),
        h('td', {}, h('button', { class: 'icon-btn danger', title: 'הסרה מהרשימה', onclick: async () => {
          const who = cell(r.values[form.fields.find(f => f.type === 'email')?.id]) || cell(r.values[form.fields[0]?.id]);
          if (!confirm(`להסיר את ${who} מרשימת הנרשמים?`)) return;
          try { await api('DELETE', `/admin/registrations/${year}/${r.id}`); regs.splice(regs.indexOf(r), 1); selected.delete(r.id); await loadForms(); render(); toast('הנרשם הוסר'); } catch (e) { toast(e.message, true); }
        } }, '✕')))));
    }
    render();
    view.append(h('div', { class: 'toolbar' }, yearSel, search, count, delSel), h('div', { class: 'table-wrap' }, table));
  }

  function exportCsv(year, cols, rows) {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['תאריך הרשמה', ...cols.map(c => c.label)].map(q).join(',')];
    rows.forEach(r => lines.push([fmtDate(r.createdAt), ...cols.map(c => cell(r.values[c.id]))].map(q).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `istc-${year}-registrants.csv` });
    document.body.append(a); a.click(); a.remove();
    toast(`יוצאו ${rows.length} נרשמים`);
  }

  // Upload for the email editor: images need an absolute URL to show in email clients
  async function uploadImage(file) {
    const r = await api('POST', '/admin/upload', undefined, { body: file, type: file.type, name: file.name });
    return location.origin + r.url;
  }
  const placeholdersOf = form => form.fields.filter(f => !['checkbox', 'checkboxes'].includes(f.type)).map(f => f.label);
  const loadDraft = year => { try { return JSON.parse(localStorage.getItem(`istc-mail-draft-${year}`) || 'null'); } catch { return null; } };
  const saveDraft = (year, d) => { try { localStorage.setItem(`istc-mail-draft-${year}`, JSON.stringify(d)); } catch {} };

  function openMail(year, form, getRecipients) {
    const dlg = $('#mail-dialog');
    const rec = getRecipients();
    const emailField = form.fields.find(f => f.type === 'email');
    if (!emailField) return toast('בטופס הזה אין שדה מסוג "מייל"', true);
    const withMail = rec.filter(r => r.values[emailField.id]);
    const ids = withMail.map(r => r.id);
    $('#mail-to').textContent = `המייל יישלח ל-${withMail.length} נרשמים (המסומנים, או כל הרשימה המוצגת אם לא סימנתם)` + (rec.length > withMail.length ? ` · ${rec.length - withMail.length} בלי מייל` : '');
    $('#m-status').textContent = '';

    // editor (rebuilt per form so the personal-details menu matches its fields)
    const draft = loadDraft(year) || {};
    const box = $('#m-editor');
    box.innerHTML = '';
    box.className = '';
    const ed = RichEditor(box, { placeholders: placeholdersOf(form), upload: uploadImage, html: draft.html || '', label: 'תוכן המייל' });
    const subject = $('#m-subject');
    subject.value = draft.subject || '';
    const keep = () => saveDraft(year, { subject: subject.value, html: ed.getHTML() });
    ed.onChange = keep;
    subject.oninput = keep;

    // edit / preview tabs
    const showPreview = async on => {
      $('#m-tab-edit').classList.toggle('is-on', !on);
      $('#m-tab-preview').classList.toggle('is-on', on);
      box.hidden = on;
      $('#m-preview').hidden = !on;
      if (!on) return;
      $('#m-preview-note').textContent = 'טוען…';
      try {
        const p = await api('POST', '/admin/email/preview', { year, subject: subject.value, html: ed.getHTML(), ids });
        $('#m-preview-note').textContent = `נושא: ${p.subject || '(ללא נושא)'}` + (p.sample ? ` · כך זה ייראה אצל ${p.sample}` : '');
        $('#m-preview-frame').srcdoc = p.html;
      } catch (e) { $('#m-preview-note').textContent = e.message; }
    };
    $('#m-tab-edit').onclick = () => showPreview(false);
    $('#m-tab-preview').onclick = () => showPreview(true);
    showPreview(false);

    const content = () => {
      const html = ed.getHTML();
      if (!subject.value.trim() || !html) { toast('יש למלא נושא ותוכן', true); return null; }
      return { year, subject: subject.value, html, ids };
    };
    const testTo = $('#m-test-to');
    try { testTo.value = localStorage.getItem('istc-mail-test-to') || S.me.email; } catch { testTo.value = S.me.email; }
    $('#m-test').onclick = async () => {
      const c = content(); if (!c) return;
      const to = testTo.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) { toast('כתובת לבדיקה לא תקינה', true); testTo.focus(); return; }
      try { localStorage.setItem('istc-mail-test-to', to); } catch {}
      $('#m-status').textContent = 'שולח בדיקה…';
      try { await api('POST', '/admin/email', { ...c, test: to }); $('#m-status').textContent = `נשלח מייל בדיקה אל ${to}`; }
      catch (e) { $('#m-status').textContent = e.message; }
    };
    $('#mail-form').onsubmit = async e => {
      if (e.submitter?.value !== 'send') return;
      e.preventDefault();
      const c = content(); if (!c) return;
      if (!confirm(`לשלוח את המייל ל-${withMail.length} נרשמים?`)) return;
      $('#m-send').disabled = true;
      $('#m-status').textContent = 'שולח…';
      try {
        const r = await api('POST', '/admin/email', c);
        $('#m-status').textContent = `נשלחו ${r.sent} מיילים` + (r.failed?.length ? ` · נכשלו ${r.failed.length}` : '');
        toast(`נשלחו ${r.sent} מיילים`);
        if (!r.failed?.length) saveDraft(year, null);
      } catch (err) { $('#m-status').textContent = err.message; }
      finally { $('#m-send').disabled = false; }
    };
    dlg.showModal();
  }

  // ---------- messages ----------
  async function messages(view) {
    view.append(notifyPanel('contact', 'מייל לקבלת פניות מצור קשר', 'כל פנייה חדשה תישלח לכתובות האלה. "השב" במייל עונה ישירות לפונה.'));
    const list = await api('GET', '/admin/messages');
    if (!list.length) return view.append(h('div', { class: 'card empty' }, 'אין פניות חדשות מטופס צור קשר.'));
    list.forEach(m => view.append(h('div', { class: 'card msg' },
      h('div', { class: 'msg-head' }, h('strong', {}, m.name), h('a', { href: `mailto:${m.email}?subject=${encodeURIComponent('Re: ' + (m.subject || 'פנייה מאתר ISTC'))}` }, m.email), h('span', { class: 'mono' }, fmtDate(m.createdAt))),
      m.subject ? h('div', {}, h('strong', {}, 'נושא: '), m.subject) : null,
      h('p', {}, m.message),
      h('div', {}, h('button', { class: 'btn btn--danger btn-sm', onclick: async e => {
        if (!confirm('למחוק את הפנייה?')) return;
        await api('DELETE', `/admin/messages/${m.id}`); e.target.closest('.msg').remove(); toast('נמחק');
      } }, 'מחיקה')))));
  }

  // ---------- tasks ----------
  const TASK_STATUS = { todo: 'לביצוע', doing: 'בתהליך', done: 'בוצעה' };
  const heDate = d => d ? d.split('-').reverse().join('.') : '';
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  async function tasks(view) {
    const data = await api('GET', '/admin/tasks');
    const F = { status: 'open', person: '' };
    const fileIn = h('input', { type: 'file', accept: '.xlsx,.xls,.csv', hidden: true, onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) importTasks(f); } });
    $('#top-actions').append(fileIn,
      h('button', { class: 'btn btn--outline', onclick: () => fileIn.click() }, 'ייבוא מקובץ'),
      h('button', { class: 'btn btn--outline', onclick: () => exportTasks() }, 'ייצוא לאקסל'),
      h('button', { class: 'btn btn--blue', onclick: () => taskDialog(null) }, '+ משימה חדשה'));

    // people list
    const peopleIn = h('textarea', { rows: 4, value: data.people.join('\n'), placeholder: 'שם אחד בכל שורה' });
    const peoplePanel = panel('רשימת אחראים', `${data.people.length} שמות · מהם בוחרים אחראי לכל משימה`, h('div', { class: 'list' },
      field('שמות', peopleIn, 'שם אחד בכל שורה'),
      h('button', { class: 'btn btn--blue', style: 'justify-self:start', onclick: async () => {
        try { const r = await api('PUT', '/admin/task-people', { people: peopleIn.value }); data.people = r.people; toast('הרשימה נשמרה'); route(); } catch (e) { toast(e.message, true); }
      } }, 'שמירת הרשימה')), !data.people.length);

    const statusSel = h('select', { onchange: e => { F.status = e.target.value; render(); } },
      h('option', { value: 'open', selected: true }, 'משימות פתוחות'), h('option', { value: '' }, 'כל המשימות'),
      ...Object.entries(TASK_STATUS).map(([k, v]) => h('option', { value: k }, v)));
    const personSel = h('select', { onchange: e => { F.person = e.target.value; render(); } },
      h('option', { value: '' }, 'כל האחראים'), ...data.people.map(p => h('option', { value: p }, p)));
    const count = h('span', { class: 'count' });
    const tbody = h('tbody');
    const table = h('table', { class: 'data tasks-table' },
      h('thead', {}, h('tr', {}, ...['סטטוס', 'אחראי', 'משימה', 'תאריך ביצוע', 'תזכורת', ''].map(t => h('th', {}, t)))), tbody);

    function render() {
      const today = todayIso();
      const list = data.tasks
        .filter(t => !F.status || (F.status === 'open' ? t.status !== 'done' : t.status === F.status))
        .filter(t => !F.person || t.assignee === F.person)
        .sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
      count.textContent = `${list.length} משימות`;
      tbody.replaceChildren(...(list.length ? list.map(t => {
        const late = t.status !== 'done' && t.dueDate && t.dueDate < today;
        return h('tr', { class: `task task--${t.status}` },
          h('td', {}, h('select', { class: `task-status task-status--${t.status}`, onchange: async e => {
            try { Object.assign(t, await api('PUT', `/admin/tasks/${t.id}`, { ...t, status: e.target.value })); toast('הסטטוס עודכן'); render(); } catch (err) { toast(err.message, true); }
          } }, ...Object.entries(TASK_STATUS).map(([k, v]) => h('option', { value: k, selected: t.status === k }, v)))),
          h('td', { class: 'nowrap' }, t.assignee || '—'),
          h('td', { class: 'task-content' }, t.content),
          h('td', { class: 'nowrap' + (late ? ' is-late' : '') }, t.dueDate ? heDate(t.dueDate) + (late ? ' · באיחור' : '') : '—'),
          h('td', { class: 'nowrap' }, t.reminderDate ? [heDate(t.reminderDate), h('br'), h('small', { class: 'mono' }, t.reminderEmail),
            t.reminderSentAt === 'skipped-on-import' ? [h('br'), h('small', { class: 'muted' }, 'לא נשלחה (התאריך עבר בייבוא)')]
              : t.reminderSentAt ? [h('br'), h('small', { class: 'sent' }, '✓ נשלחה')] : null] : '—'),
          h('td', { class: 'nowrap' },
            h('button', { class: 'btn btn--outline btn-sm', onclick: () => taskDialog(t) }, 'עריכה'), ' ',
            h('button', { class: 'btn btn--outline btn-sm', onclick: async () => {
              try { const c = await api('POST', '/admin/tasks', { ...t, status: 'todo' }); data.tasks.push(c); toast('המשימה שוכפלה'); render(); taskDialog(c); } catch (e) { toast(e.message, true); }
            } }, 'שכפול'), ' ',
            h('button', { class: 'icon-btn danger', title: 'מחיקה', style: 'display:inline-grid;vertical-align:middle', onclick: async () => {
              if (!confirm('למחוק את המשימה?')) return;
              try { await api('DELETE', `/admin/tasks/${t.id}`); data.tasks = data.tasks.filter(x => x.id !== t.id); toast('נמחק'); render(); } catch (e) { toast(e.message, true); }
            } }, '✕')));
      }) : [h('tr', {}, h('td', { colspan: 6, class: 'empty' }, data.tasks.length ? 'אין משימות שמתאימות לסינון.' : 'אין עדיין משימות. לחצו על "+ משימה חדשה".'))]));
    }

    function taskDialog(t) {
      const isNew = !t;
      const f = t ? { ...t } : { assignee: data.people[0] || '', content: '', dueDate: '', reminderDate: '', reminderEmail: localStorage.getItem('istc-task-email') || S.me.email, status: 'todo' };
      const people = f.assignee && !data.people.includes(f.assignee) ? [f.assignee, ...data.people] : data.people;
      const dlg = h('dialog', { class: 'dialog' });
      const form = h('form', { onsubmit: async e => {
        e.preventDefault();
        try {
          const saved = isNew ? await api('POST', '/admin/tasks', f) : await api('PUT', `/admin/tasks/${t.id}`, f);
          if (f.reminderEmail) try { localStorage.setItem('istc-task-email', f.reminderEmail); } catch {}
          if (isNew) data.tasks.push(saved); else Object.assign(t, saved);
          dlg.close(); toast(isNew ? 'המשימה נוספה' : 'המשימה עודכנה'); render();
        } catch (err) { toast(err.message, true); }
      } },
        h('div', { class: 'dialog-head' }, h('h2', {}, isNew ? 'משימה חדשה' : 'עריכת משימה')),
        people.length ? field('אחראי לביצוע', h('select', { onchange: e => { f.assignee = e.target.value; } },
          h('option', { value: '' }, '— בחירה —'), ...people.map(p => h('option', { value: p, selected: p === f.assignee }, p))))
          : h('p', { class: 'note' }, '⚠️ רשימת האחראים ריקה. אפשר להוסיף שמות בפאנל "רשימת אחראים".'),
        field('תוכן המשימה', h('textarea', { rows: 4, required: true, value: f.content, oninput: e => { f.content = e.target.value; } })),
        h('div', { class: 'grid2' },
          field('תאריך לביצוע', h('input', { type: 'date', dir: 'ltr', value: f.dueDate, onchange: e => { f.dueDate = e.target.value; } })),
          field('סטטוס', h('select', { onchange: e => { f.status = e.target.value; } }, ...Object.entries(TASK_STATUS).map(([k, v]) => h('option', { value: k, selected: f.status === k }, v)))),
          field('תאריך תזכורת', h('input', { type: 'date', dir: 'ltr', value: f.reminderDate, onchange: e => { f.reminderDate = e.target.value; } }), 'התזכורת נשלחת במייל ב-08:00 בבוקר של התאריך'),
          field('מייל לתזכורת', h('input', { type: 'email', dir: 'ltr', value: f.reminderEmail, oninput: e => { f.reminderEmail = e.target.value; } }))),
        S.me.mail ? null : h('p', { class: 'note' }, '⚠️ שליחת מיילים עדיין לא מחוברת. התזכורות יישלחו רק אחרי החיבור.'),
        t?.reminderSentAt ? h('p', { class: 'note' }, `התזכורת כבר נשלחה. שינוי של תאריך התזכורת או של המייל ישלח אותה שוב.`) : null,
        h('div', { class: 'dialog-actions' },
          h('button', { type: 'button', class: 'btn btn--outline', onclick: () => dlg.close() }, 'ביטול'),
          h('button', { type: 'submit', class: 'btn btn--blue' }, isNew ? 'הוספה' : 'שמירה')));
      dlg.append(form);
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    }

    // ----- Excel / CSV export and import (SheetJS, loaded only when needed) -----
    const COLS = [['status', 'סטטוס'], ['assignee', 'אחראי'], ['content', 'משימה'], ['dueDate', 'תאריך ביצוע'], ['reminderDate', 'תאריך תזכורת'], ['reminderEmail', 'מייל לתזכורת']];
    const loadXlsx = () => import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs');

    async function exportTasks() {
      try {
        const XLSX = await loadXlsx();
        const rows = data.tasks.map(t => Object.fromEntries(COLS.map(([k, l]) =>
          [l, k === 'status' ? TASK_STATUS[t.status] : /Date$/.test(k) ? heDate(t[k]) : t[k] || ''])));
        const ws = XLSX.utils.json_to_sheet(rows, { header: COLS.map(c => c[1]) });
        ws['!cols'] = [10, 18, 60, 14, 14, 28].map(wch => ({ wch }));
        ws['!views'] = [{ RTL: true }];
        const wb = XLSX.utils.book_new();
        wb.Workbook = { Views: [{ RTL: true }] };
        XLSX.utils.book_append_sheet(wb, ws, 'משימות');
        XLSX.writeFile(wb, `istc-tasks-${todayIso()}.xlsx`);
      } catch (e) { toast('הייצוא נכשל: ' + e.message, true); }
    }

    // header synonyms (Hebrew / English) -> field
    const HEAD = {
      status: /^(סטטוס|מצב|status|state)$/i,
      assignee: /^(אחראי|אחראית|שם אחראי|אחראי לביצוע|מבצע|assignee|owner|responsible|assigned to)$/i,
      content: /^(משימה|המשימה|תוכן|תוכן המשימה|תיאור|פירוט|task|tasks|description|content|title)$/i,
      dueDate: /^(תאריך ביצוע|תאריך לביצוע|תאריך יעד|דדליין|יעד|תאריך|due|due date|deadline|date)$/i,
      reminderDate: /^(תאריך תזכורת|תזכורת|תאריך תזכור|reminder|reminder date)$/i,
      reminderEmail: /^(מייל|מייל לתזכורת|אימייל|דוא"ל|דואל|email|e-mail|reminder email)$/i,
    };
    const pad = n => String(n).padStart(2, '0');
    function toIso(v) {
      if (v === null || v === undefined || v === '') return '';
      if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
      const s = String(v).trim();
      let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
      m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/); // Israeli day.month.year
      if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(m[2])}-${pad(m[1])}`;
      return s; // left as is – the server reports it as an invalid date
    }
    function toStatus(v) {
      const s = String(v || '').trim().toLowerCase();
      if (/^(בוצע|בוצעה|הושלם|הושלמה|סגור|סגורה|done|completed|complete|closed)$/.test(s)) return 'done';
      if (/^(בתהליך|בטיפול|בעבודה|doing|in progress|started)$/.test(s)) return 'doing';
      return 'todo';
    }

    async function importTasks(file) {
      let rows;
      try {
        const XLSX = await loadXlsx();
        const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
        const headIdx = grid.findIndex(r => r.some(c => Object.values(HEAD).some(re => re.test(String(c).trim()))));
        if (headIdx < 0) throw new Error('לא נמצאה שורת כותרות. צריכה להיות עמודה בשם "משימה" (וגם, אם יש: אחראי, סטטוס, תאריך ביצוע, תאריך תזכורת, מייל).');
        const map = {};
        grid[headIdx].forEach((c, i) => { for (const [k, re] of Object.entries(HEAD)) if (!(k in map) && re.test(String(c).trim())) map[k] = i; });
        if (!('content' in map)) throw new Error('לא נמצאה עמודה של תוכן המשימה (למשל "משימה").');
        rows = grid.slice(headIdx + 1).map((r, i) => ({
          _row: headIdx + i + 2,
          status: toStatus(r[map.status]),
          assignee: String(r[map.assignee] ?? '').trim(),
          content: String(r[map.content] ?? '').trim(),
          dueDate: toIso(r[map.dueDate]),
          reminderDate: toIso(r[map.reminderDate]),
          reminderEmail: String(r[map.reminderEmail] ?? '').trim(),
        })).filter(r => r.content);
        rows.forEach(r => { if (r.reminderDate && !r.reminderEmail) r.reminderEmail = S.me.email; });
        if (!rows.length) throw new Error('לא נמצאו משימות בקובץ.');
      } catch (e) { return toast(e.message, true); }

      const replace = h('input', { type: 'checkbox' });
      const found = Object.keys(HEAD).filter(k => rows.some(r => r[k] && !(k === 'status' && r[k] === 'todo')));
      const dlg = h('dialog', { class: 'dialog dialog--wide' });
      const preview = h('div', { class: 'table-wrap', style: 'max-height:300px' }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ...COLS.map(c => h('th', {}, c[1])))),
        h('tbody', {}, ...rows.slice(0, 8).map(r => h('tr', {}, ...COLS.map(([k]) => h('td', {}, k === 'status' ? TASK_STATUS[r[k]] : /Date$/.test(k) ? heDate(r[k]) : r[k])))))));
      dlg.append(h('form', { onsubmit: async e => {
        e.preventDefault();
        if (replace.checked && data.tasks.length && !confirm(`למחוק את ${data.tasks.length} המשימות הקיימות ולהחליף אותן במשימות מהקובץ?`)) return;
        try {
          const r = await api('POST', '/admin/tasks/import', { tasks: rows, replace: replace.checked });
          dlg.close();
          toast(`יובאו ${r.added} משימות` + (r.errors.length ? `, ${r.errors.length} שורות דולגו` : ''));
          if (r.errors.length) alert('שורות שלא יובאו:\n' + r.errors.map(x => `שורה ${x.row}: ${x.error}`).join('\n'));
          route();
        } catch (err) { toast(err.message, true); }
      } },
        h('div', { class: 'dialog-head' }, h('h2', {}, `ייבוא משימות מ-${file.name}`)),
        h('p', {}, `נמצאו ${rows.length} משימות. עמודות שזוהו: ${found.map(k => COLS.find(c => c[0] === k)[1]).join(', ') || 'משימה'}.`),
        preview,
        rows.length > 8 ? h('p', { class: 'hint' }, `מוצגות 8 הראשונות מתוך ${rows.length}.`) : null,
        h('p', { class: 'note' }, 'שמות אחראים חדשים יתווספו לרשימת האחראים. תזכורות שהתאריך שלהן כבר עבר לא יישלחו. לתזכורת בלי מייל בקובץ יוגדר המייל שלך.'),
        h('label', { class: 'check' }, replace, ' להחליף את כל המשימות הקיימות (אחרת המשימות יתווספו לקיימות)'),
        h('div', { class: 'dialog-actions' },
          h('button', { type: 'button', class: 'btn btn--outline', onclick: () => dlg.close() }, 'ביטול'),
          h('button', { type: 'submit', class: 'btn btn--blue' }, `ייבוא ${rows.length} משימות`))));
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg); dlg.showModal();
    }

    view.append(peoplePanel, h('div', { class: 'toolbar' }, statusSel, personSel, count), h('div', { class: 'table-wrap' }, table));
    render();
  }

  // ---------- users ----------
  async function users(view) {
    const list = await api('GET', '/admin/users');
    const tbody = h('tbody', {}, ...list.map(u => h('tr', {},
      h('td', { class: 'mono' }, u.email), h('td', {}, u.name || ''), h('td', { class: 'nowrap' }, fmtDate(u.createdAt)),
      h('td', { class: 'nowrap' }, u.email === S.me.email ? h('span', { class: 'note' }, 'את/ה') : [
        h('button', { class: 'btn btn--outline btn-sm', onclick: () => resetPassword(u) }, 'איפוס סיסמה'), ' ',
        h('button', { class: 'icon-btn danger', title: 'מחיקה', style: 'display:inline-grid;vertical-align:middle', onclick: async () => {
          if (!confirm(`למחוק את המשתמש ${u.email}?`)) return;
          try { await api('DELETE', `/admin/users/${encodeURIComponent(u.email)}`); toast('המשתמש נמחק'); route(); } catch (e) { toast(e.message, true); }
        } }, '✕')]))));
    const resetBox = h('div', { class: 'card reset-box', hidden: true });
    function resetPassword(u) {
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
      const rnd = crypto.getRandomValues(new Uint32Array(12));
      const gen = 'Istc-' + [...rnd].map(n => abc[n % abc.length]).join('');
      const input = h('input', { type: 'text', value: gen, dir: 'ltr', autocomplete: 'off' });
      const status = h('p', { class: 'note' });
      resetBox.innerHTML = '';
      resetBox.append(
        h('h3', {}, `איפוס סיסמה ל-${u.email}`),
        h('p', { class: 'note' }, 'הצעתי סיסמה אקראית, ואפשר לשנות אותה. אחרי האיפוס המשתמש ינותק מכל המכשירים ויצטרך להיכנס עם הסיסמה החדשה.'),
        field('סיסמה חדשה (8 תווים לפחות)', input),
        h('div', { class: 'dialog-actions' },
          h('button', { class: 'btn btn--blue', onclick: async () => {
            try {
              await api('POST', `/admin/users/${encodeURIComponent(u.email)}/password`, { password: input.value });
              status.textContent = '';
              status.append('✓ הסיסמה אופסה. שלחו למשתמש את הסיסמה החדשה ',
                h('button', { class: 'btn btn--outline btn-sm', onclick: () => navigator.clipboard?.writeText(input.value).then(() => toast('הסיסמה הועתקה')) }, 'העתקת הסיסמה'));
              toast('הסיסמה אופסה');
            } catch (e) { status.textContent = e.message; }
          } }, 'איפוס'),
          h('button', { class: 'btn btn--outline', onclick: () => { resetBox.hidden = true; } }, 'סגירה')),
        status);
      resetBox.hidden = false;
      resetBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input.focus(); input.select();
    }
    const nu = { email: '', name: '', password: '' };
    const add = editor(nu, [{ k: 'email', l: 'מייל', ltr: true }, { k: 'name', l: 'שם' }, { k: 'password', l: 'סיסמה ראשונית (8 תווים לפחות)', ltr: true }], () => {});
    const pw = { current: '', password: '' };
    const pwEd = h('div', { class: 'grid2' },
      field('סיסמה נוכחית', h('input', { type: 'password', autocomplete: 'current-password', dir: 'ltr', oninput: e => pw.current = e.target.value })),
      field('סיסמה חדשה', h('input', { type: 'password', autocomplete: 'new-password', dir: 'ltr', oninput: e => pw.password = e.target.value })));
    view.append(
      h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'מייל'), h('th', {}, 'שם'), h('th', {}, 'נוצר'), h('th', {}, ''))), tbody)),
      resetBox,
      panel('הוספת משתמש', 'לשלוח לו את הסיסמה בנפרד', h('div', { class: 'list' }, add, h('button', { class: 'btn btn--blue', style: 'justify-self:start', onclick: async () => {
        try { await api('POST', '/admin/users', nu); toast('המשתמש נוסף'); route(); } catch (e) { toast(e.message, true); }
      } }, 'הוספה')), true),
      panel('שינוי הסיסמה שלי', '', h('div', { class: 'list' }, pwEd, h('button', { class: 'btn btn--blue', style: 'justify-self:start', onclick: async () => {
        try { await api('POST', '/admin/password', pw); toast('הסיסמה עודכנה'); route(); } catch (e) { toast(e.message, true); }
      } }, 'עדכון סיסמה'))));
  }

  boot();
})();
