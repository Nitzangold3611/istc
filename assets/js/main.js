// Mobile navigation
const toggle = document.querySelector('.nav-toggle');
const nav = document.querySelector('.nav');
if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
}

// Footer year
document.querySelectorAll('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });

// Contact form → /api/contact (saved in the admin, alert by email)
const form = document.querySelector('form[name="contact"]');
if (form) {
  const status = form.querySelector('.form-status');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.classList.remove('is-error');
    status.textContent = 'שולח...';
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'שגיאה');
      form.reset();
      status.textContent = 'ההודעה נשלחה בהצלחה, נחזור אליכם בהקדם.';
    } catch (err) {
      status.classList.add('is-error');
      status.textContent = err.message && err.message !== 'Failed to fetch' ? err.message : 'אירעה שגיאה בשליחה, נסו שוב מאוחר יותר.';
    } finally { btn.disabled = false; }
  });
}
