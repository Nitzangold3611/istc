// Public registration page: builds the form for the requested year from /api/form.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const box = document.getElementById('register-box');
  const year = new URLSearchParams(location.search).get('year') || '';

  function field(f) {
    const req = f.required ? ' required' : '';
    const star = f.required ? '<span class="req" aria-hidden="true">*</span>' : '';
    const help = f.help ? `<small class="help">${esc(f.help)}</small>` : '';
    const id = `r-${esc(f.id)}`;
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
    let input;
    switch (f.type) {
      case 'textarea': input = `<textarea id="${id}" name="${esc(f.id)}"${ph}${req}></textarea>`; break;
      case 'select': input = `<select id="${id}" name="${esc(f.id)}"${req}><option value="">בחירה…</option>${f.options.map(o => `<option>${esc(o)}</option>`).join('')}</select>`; break;
      case 'radio': return `<fieldset class="field" data-field="${esc(f.id)}"><legend>${esc(f.label)}${star}</legend>${help}
          <div class="choices">${f.options.map((o, i) => `<label class="choice"><input type="radio" name="${esc(f.id)}" value="${esc(o)}"${i === 0 ? req : ''}> ${esc(o)}</label>`).join('')}</div><span class="err"></span></fieldset>`;
      case 'checkboxes': return `<fieldset class="field" data-field="${esc(f.id)}"><legend>${esc(f.label)}${star}</legend>${help}
          <div class="choices">${f.options.map(o => `<label class="choice"><input type="checkbox" name="${esc(f.id)}" value="${esc(o)}"> ${esc(o)}</label>`).join('')}</div><span class="err"></span></fieldset>`;
      case 'checkbox': return `<div class="field" data-field="${esc(f.id)}"><label class="choice choice--single"><input type="checkbox" name="${esc(f.id)}"${req}> ${esc(f.label)}${star}</label>${help}<span class="err"></span></div>`;
      default: {
        const t = ['email', 'tel', 'number', 'date'].includes(f.type) ? f.type : 'text';
        const ac = t === 'email' ? ' autocomplete="email" dir="ltr"' : t === 'tel' ? ' autocomplete="tel" dir="ltr"' : '';
        input = `<input id="${id}" type="${t}" name="${esc(f.id)}"${ph}${ac}${req}>`;
      }
    }
    return `<div class="field" data-field="${esc(f.id)}"><label for="${id}">${esc(f.label)}${star}</label>${help}${input}<span class="err"></span></div>`;
  }

  function closed(title, text) {
    box.innerHTML = `<div class="card reg-card reg-closed"><span class="eyebrow">registration.status = closed</span><h2>${esc(title)}</h2><p>${esc(text)}</p>
      <a class="btn btn--outline" href="index.html">חזרה לדף הבית</a></div>`;
  }

  async function init() {
    let f;
    try {
      const r = await fetch('/api/form' + (year ? `?year=${encodeURIComponent(year)}` : ''), { cache: 'no-store' });
      f = await r.json();
    } catch { return closed('לא ניתן לטעון את טופס ההרשמה', 'נסו שוב בעוד כמה דקות.'); }
    document.getElementById('page-title').textContent = f.title || `הרשמה לתחרות ISTC ${f.year || ''}`;
    document.title = `${f.title || 'הרשמה'} | ISTC`;
    if (!f.exists) return closed('ההרשמה עדיין לא נפתחה', 'טופס ההרשמה לשנה זו עוד לא פורסם. עקבו אחרינו לעדכונים.');
    if (!f.open) return closed('ההרשמה סגורה', 'ההרשמה לתחרות בשנה זו הסתיימה או עדיין לא נפתחה.');
    box.innerHTML = `
      <form class="card reg-card" novalidate>
        <span class="eyebrow">register(${esc(f.year)})</span>
        ${f.intro ? `<p class="reg-intro">${esc(f.intro).replace(/\n/g, '<br>')}</p>` : ''}
        <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <div class="reg-fields">${f.fields.map(field).join('')}</div>
        <p class="note"><span class="req">*</span> שדה חובה</p>
        <button class="btn btn--primary" type="submit">שליחת ההרשמה</button>
        <p class="form-status" role="status" aria-live="polite"></p>
      </form>`;
    const form = box.querySelector('form');
    const status = form.querySelector('.form-status');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      form.querySelectorAll('.err').forEach(x => x.textContent = '');
      form.querySelectorAll('.has-error').forEach(x => x.classList.remove('has-error'));
      const values = {};
      for (const fl of f.fields) {
        if (fl.type === 'checkboxes') values[fl.id] = [...form.querySelectorAll(`[name="${CSS.escape(fl.id)}"]:checked`)].map(i => i.value);
        else if (fl.type === 'checkbox') values[fl.id] = form.querySelector(`[name="${CSS.escape(fl.id)}"]`).checked;
        else if (fl.type === 'radio') values[fl.id] = form.querySelector(`[name="${CSS.escape(fl.id)}"]:checked`)?.value || '';
        else values[fl.id] = form.querySelector(`[name="${CSS.escape(fl.id)}"]`).value;
      }
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      status.classList.remove('is-error');
      status.textContent = 'שולח…';
      try {
        const res = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ year: f.year, values, website: form.website.value }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          for (const [k, msg] of Object.entries(data.errors || {})) {
            const el = form.querySelector(`[data-field="${CSS.escape(k)}"]`);
            if (el) { el.classList.add('has-error'); el.querySelector('.err').textContent = msg; }
          }
          throw new Error(data.error || 'שגיאה בשליחה');
        }
        box.innerHTML = `<div class="card reg-card reg-done"><div class="done-icon" aria-hidden="true">✓</div><span class="eyebrow">status: 201 created</span>
          <h2>נרשמתם בהצלחה!</h2><p>${esc(data.message || 'ההרשמה התקבלה.')}</p><a class="btn btn--outline" href="index.html">חזרה לדף הבית</a></div>`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        status.classList.add('is-error');
        status.textContent = err.message === 'Failed to fetch' ? 'אין חיבור, נסו שוב.' : err.message;
        form.querySelector('.has-error input, .has-error textarea, .has-error select')?.focus();
      } finally { btn.disabled = false; }
    });
  }
  init();
})();
