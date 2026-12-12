// ISTC site API – one function for all /api/* routes.
import crypto from 'node:crypto';
import defaults from '../../data/default-content.json' with { type: 'json' };
import { store, listAll } from './lib/store.mjs';
import { readSession, makeSession, sessionCookie, clearCookie, login, listUsers, saveUser, deleteUser, getUser, checkPassword, passwordVersion, cleanSecret } from './lib/auth.mjs';
import { mailReady, sendOne, sendMany, fill, compose, cleanEmailHtml } from './lib/mail.mjs';
import { loadTasks, saveTasks, cleanTask, sendDueReminders } from './lib/tasks.mjs';

export const config = { path: '/api/*' };

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const fail = (msg, status = 400) => json({ error: msg }, status);
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const YEAR_RE = /^\d{4}$/;

async function body(req) {
  try { return await req.json(); } catch { return {}; }
}

// ---------------- notification recipients (set in the admin; fall back to NOTIFY_EMAIL) ----------------
const splitEmails = v => [...new Set(String(v || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
async function getNotify() {
  const saved = await (await store('site')).get('notify', { type: 'json' });
  return { contact: saved?.contact || [], registration: saved?.registration || [] };
}
async function notifyTo(kind) {
  const n = await getNotify();
  const list = n[kind]?.length ? n[kind] : splitEmails(process.env.NOTIFY_EMAIL);
  return list.filter(e => EMAIL_RE.test(e));
}

// ---------------- content ----------------
async function getContent() {
  const s = await store('site');
  const saved = await s.get('content', { type: 'json' });
  return { ...defaults, ...(saved || {}) };
}

// ---------------- forms ----------------
export function defaultForm(year) {
  return {
    year: String(year),
    title: `הרשמה לתחרות ISTC ${year}`,
    intro: 'מלאו את הפרטים כדי לרשום את הצוות שלכם לתחרות הבדיקות הישראלית.',
    open: false,
    closeDate: '',
    maxRegistrations: '',
    preventDuplicateEmail: true,
    successMessage: 'תודה! ההרשמה התקבלה. נשלח אליכם פרטים נוספים לקראת התחרות.',
    confirmation: {
      enabled: true,
      subject: `נרשמתם לתחרות ISTC ${year}`,
      body: `שלום {{name}},\n\nההרשמה שלכם לתחרות ISTC ${year} התקבלה.\nפרטים נוספים יישלחו לקראת התחרות.\n\nבהצלחה,\nצוות ISTC`,
      html: `<h2>נרשמתם לתחרות ISTC ${year}!</h2><p>שלום {{name}},</p><p>ההרשמה של הצוות <strong>{{team}}</strong> לתחרות ISTC ${year} התקבלה.<br>פרטים נוספים יישלחו לקראת התחרות.</p><p>בהצלחה,<br>צוות ISTC</p>`,
    },
    fields: [
      { id: 'team', label: 'שם הצוות', type: 'text', required: true, placeholder: '', options: [], help: '' },
      { id: 'name', label: 'שם ראש הצוות', type: 'text', required: true, placeholder: '', options: [], help: '' },
      { id: 'email', label: 'דואר אלקטרוני', type: 'email', required: true, placeholder: '', options: [], help: '' },
      { id: 'phone', label: 'טלפון', type: 'tel', required: true, placeholder: '', options: [], help: '' },
      { id: 'company', label: 'חברה / ארגון', type: 'text', required: false, placeholder: '', options: [], help: '' },
      { id: 'members', label: 'שמות חברי הצוות', type: 'textarea', required: true, placeholder: 'שם מלא ומייל של כל חבר צוות, שורה לכל אחד', options: [], help: '' },
      { id: 'round', label: 'סבב מוקדמות מועדף', type: 'select', required: true, placeholder: '', options: ['סבב 1', 'סבב 2', 'סבב 3'], help: '' },
      { id: 'terms', label: 'קראתי ואני מסכים/ה לכללי התחרות', type: 'checkbox', required: true, placeholder: '', options: [], help: '' },
    ],
  };
}

const FIELD_TYPES = ['text', 'email', 'tel', 'number', 'date', 'textarea', 'select', 'radio', 'checkboxes', 'checkbox'];

function cleanForm(f, year) {
  const ids = new Set();
  const fields = (Array.isArray(f.fields) ? f.fields : []).slice(0, 60).map((x, i) => {
    let id = String(x.id || '').trim().replace(/[^\w-]/g, '') || `f${i + 1}`;
    while (ids.has(id)) id += '_';
    ids.add(id);
    return {
      id,
      label: String(x.label || '').slice(0, 300) || `שדה ${i + 1}`,
      type: FIELD_TYPES.includes(x.type) ? x.type : 'text',
      required: Boolean(x.required),
      placeholder: String(x.placeholder || '').slice(0, 300),
      help: String(x.help || '').slice(0, 500),
      options: (Array.isArray(x.options) ? x.options : []).map(o => String(o).trim()).filter(Boolean).slice(0, 100),
    };
  });
  return {
    year: String(year),
    title: String(f.title || '').slice(0, 300),
    intro: String(f.intro || '').slice(0, 5000),
    open: Boolean(f.open),
    closeDate: /^\d{4}-\d{2}-\d{2}$/.test(f.closeDate || '') ? f.closeDate : '',
    maxRegistrations: Number(f.maxRegistrations) > 0 ? Number(f.maxRegistrations) : '',
    preventDuplicateEmail: f.preventDuplicateEmail !== false,
    successMessage: String(f.successMessage || '').slice(0, 2000),
    confirmation: {
      enabled: Boolean(f.confirmation?.enabled),
      subject: String(f.confirmation?.subject || '').slice(0, 300),
      body: String(f.confirmation?.body || '').slice(0, 10000),
      html: cleanEmailHtml(String(f.confirmation?.html || '').slice(0, 300000)),
    },
    fields,
    updatedAt: new Date().toISOString(),
  };
}

async function getForm(year) {
  const s = await store('forms');
  return s.get(String(year), { type: 'json' });
}

function isOpen(form, count) {
  if (!form?.open) return false;
  if (form.closeDate) {
    const end = new Date(form.closeDate + 'T23:59:59+02:00');
    if (Date.now() > end.getTime()) return false;
  }
  if (form.maxRegistrations && count >= form.maxRegistrations) return false;
  return true;
}

async function listRegs(year) {
  const s = await store('regs');
  const keys = await listAll(s, `${year}/`);
  const out = [];
  for (const k of keys) {
    const r = await s.get(k, { type: 'json' });
    if (r) out.push(r);
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function validate(form, input) {
  const values = {};
  const errors = {};
  for (const f of form.fields) {
    let v = input?.[f.id];
    if (f.type === 'checkbox') {
      v = v === true || v === 'on' || v === 'true';
      if (f.required && !v) errors[f.id] = 'יש לסמן';
    } else if (f.type === 'checkboxes') {
      v = (Array.isArray(v) ? v : v ? [v] : []).map(String).filter(x => f.options.includes(x));
      if (f.required && !v.length) errors[f.id] = 'יש לבחור לפחות אפשרות אחת';
    } else {
      v = String(v ?? '').trim().slice(0, 5000);
      if (f.required && !v) errors[f.id] = 'שדה חובה';
      else if (v) {
        if (f.type === 'email' && !EMAIL_RE.test(v)) errors[f.id] = 'כתובת מייל לא תקינה';
        if (f.type === 'tel' && !/^[\d\s+()-]{7,20}$/.test(v)) errors[f.id] = 'מספר טלפון לא תקין';
        if (f.type === 'number' && isNaN(Number(v))) errors[f.id] = 'יש להזין מספר';
        if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors[f.id] = 'תאריך לא תקין';
        if ((f.type === 'select' || f.type === 'radio') && !f.options.includes(v)) errors[f.id] = 'בחירה לא תקינה';
      }
    }
    values[f.id] = v;
  }
  return { values, errors };
}

const emailOf = (form, values) => {
  const f = form.fields.find(x => x.type === 'email');
  return f ? String(values[f.id] || '').toLowerCase() : '';
};

// ---------------- route table ----------------
const routes = [];
const on = (method, pattern, handler, admin = false) =>
  routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, admin });

// Public
on('GET', '/api/content', async () => json(await getContent()));

on('GET', '/api/form', async req => {
  const url = new URL(req.url);
  let year = url.searchParams.get('year');
  if (!year) year = String((await getContent()).registration?.year || '');
  if (!YEAR_RE.test(year)) return fail('שנה לא תקינה', 404);
  const form = await getForm(year);
  if (!form) return json({ year, exists: false, open: false });
  const count = (await listAll(await store('regs'), `${year}/`)).length;
  const { confirmation, ...pub } = form;
  return json({ ...pub, exists: true, open: isOpen(form, count) });
});

on('POST', '/api/register', async req => {
  const b = await body(req);
  if (b.website) return json({ ok: true }); // honeypot
  const year = String(b.year || '');
  if (!YEAR_RE.test(year)) return fail('שנה לא תקינה');
  const form = await getForm(year);
  if (!form) return fail('טופס ההרשמה לא נמצא', 404);
  const regs = await store('regs');
  const existing = await listAll(regs, `${year}/`);
  if (!isOpen(form, existing.length)) return fail('ההרשמה לשנה זו סגורה');
  const { values, errors } = validate(form, b.values);
  if (Object.keys(errors).length) return json({ error: 'יש לתקן את השדות המסומנים', errors }, 422);
  const email = emailOf(form, values);
  if (form.preventDuplicateEmail && email) {
    for (const k of existing) {
      const r = await regs.get(k, { type: 'json' });
      if (r && emailOf(form, r.values) === email) return json({ error: 'כתובת המייל הזו כבר רשומה לתחרות השנה', errors: {} }, 409);
    }
  }
  const id = newId();
  const rec = { id, year, values, createdAt: new Date().toISOString() };
  await regs.setJSON(`${year}/${id}`, rec);
  // emails (never block the registration on email failure)
  try {
    if (form.confirmation?.enabled && email) {
      const c = form.confirmation;
      await sendOne({ to: email, ...compose({ subject: c.subject, html: c.html, text: c.body }, values, form.fields) });
    }
    const regTo = await notifyTo('registration');
    if (regTo.length) {
      const lines = form.fields.map(f => `${f.label}: ${Array.isArray(values[f.id]) ? values[f.id].join(', ') : values[f.id] === true ? 'כן' : values[f.id] === false ? 'לא' : values[f.id]}`);
      await sendOne({ to: regTo, subject: `[ISTC] נרשם/ה חדש/ה לתחרות ${year}`, text: lines.join('\n') });
    }
  } catch (e) { console.error('mail', e); }
  return json({ ok: true, message: form.successMessage });
});

on('POST', '/api/contact', async req => {
  const b = await body(req);
  if (b.website) return json({ ok: true });
  const name = String(b.name || '').trim().slice(0, 200);
  const email = String(b.email || '').trim().slice(0, 200);
  const subject = String(b.subject || '').trim().slice(0, 300);
  const message = String(b.message || '').trim().slice(0, 5000);
  if (!name || !EMAIL_RE.test(email) || !message) return fail('יש למלא שם, מייל תקין והודעה');
  const id = newId();
  await (await store('messages')).setJSON(id, { id, name, email, subject, message, createdAt: new Date().toISOString() });
  try {
    const contactTo = await notifyTo('contact');
    if (contactTo.length) await sendOne({ to: contactTo, subject: `[ISTC] פנייה חדשה מאתר ISTC: ${subject || name}`, text: `שם: ${name}\nמייל: ${email}\nנושא: ${subject}\n\n${message}`, replyTo: email });
  } catch (e) { console.error('mail', e); }
  return json({ ok: true });
});

on('GET', '/api/file/:key', async (req, { key }) => {
  const s = await store('files');
  const r = await s.getWithMetadata(key, { type: 'arrayBuffer' });
  if (!r) return new Response('Not found', { status: 404 });
  const name = r.metadata?.name || key;
  return new Response(r.data, {
    headers: {
      'Content-Type': r.metadata?.type || 'application/octet-stream',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

// Admin – auth
on('POST', '/api/admin/login', async req => {
  const { email, password } = await body(req);
  const user = await login(email, password);
  if (!user) {
    await new Promise(r => setTimeout(r, 600));
    return fail('מייל או סיסמה שגויים', 401);
  }
  return json({ ok: true, email: user.email, name: user.name }, 200, { 'Set-Cookie': sessionCookie(makeSession(user.email, user.hash), req) });
});
on('POST', '/api/admin/logout', async () => json({ ok: true }, 200, { 'Set-Cookie': clearCookie() }));
on('GET', '/api/admin/me', async (req, p, user) => json({ email: user.email, name: user.name, mail: mailReady(), mailFrom: process.env.MAIL_FROM || '', notify: process.env.NOTIFY_EMAIL || '' }), true);

// Admin – content
on('PUT', '/api/admin/content', async req => {
  const b = await body(req);
  if (!b || typeof b !== 'object' || Array.isArray(b)) return fail('תוכן לא תקין');
  const allowed = Object.keys(defaults);
  const clean = Object.fromEntries(Object.entries(b).filter(([k]) => allowed.includes(k)));
  const s = await store('site');
  const prev = await s.get('content', { type: 'json' });
  if (prev) await s.setJSON(`history/${Date.now()}`, prev); // keep previous versions
  await s.setJSON('content', clean);
  return json({ ok: true });
}, true);
on('POST', '/api/admin/content/reset', async () => {
  const s = await store('site');
  const prev = await s.get('content', { type: 'json' });
  if (prev) await s.setJSON(`history/${Date.now()}`, prev);
  await s.delete('content');
  return json({ ok: true });
}, true);

// Admin – forms
on('GET', '/api/admin/forms', async () => {
  const s = await store('forms');
  const regs = await store('regs');
  const years = (await listAll(s, '')).filter(k => YEAR_RE.test(k)).sort().reverse();
  const out = [];
  for (const y of years) {
    const f = await s.get(y, { type: 'json' });
    const count = (await listAll(regs, `${y}/`)).length;
    out.push({ year: y, title: f?.title, open: f?.open, isOpenNow: isOpen(f, count), count, fields: f?.fields?.length || 0 });
  }
  return json(out);
}, true);
on('GET', '/api/admin/forms/:year', async (req, { year }) => {
  const f = await getForm(year);
  return f ? json(f) : fail('לא נמצא', 404);
}, true);
on('POST', '/api/admin/forms', async req => {
  const { year, copyFrom } = await body(req);
  if (!YEAR_RE.test(String(year))) return fail('שנה לא תקינה');
  if (await getForm(year)) return fail('כבר קיים טופס לשנה זו');
  let base = defaultForm(year);
  if (copyFrom && YEAR_RE.test(String(copyFrom))) {
    const src = await getForm(copyFrom);
    if (src) base = { ...src, title: String(src.title || '').replaceAll(String(copyFrom), String(year)), open: false, closeDate: '',
      confirmation: { ...src.confirmation, subject: String(src.confirmation?.subject || '').replaceAll(String(copyFrom), String(year)), body: String(src.confirmation?.body || '').replaceAll(String(copyFrom), String(year)), html: String(src.confirmation?.html || '').replaceAll(String(copyFrom), String(year)) } };
  }
  const f = cleanForm(base, year);
  await (await store('forms')).setJSON(String(year), f);
  return json(f);
}, true);
on('PUT', '/api/admin/forms/:year', async (req, { year }) => {
  if (!YEAR_RE.test(year)) return fail('שנה לא תקינה');
  const f = cleanForm(await body(req), year);
  await (await store('forms')).setJSON(year, f);
  return json(f);
}, true);
on('DELETE', '/api/admin/forms/:year', async (req, { year }) => {
  const n = (await listAll(await store('regs'), `${year}/`)).length;
  if (n) return fail(`יש ${n} נרשמים בשנה זו. יש להסיר אותם לפני מחיקת הטופס.`);
  await (await store('forms')).delete(year);
  return json({ ok: true });
}, true);

// Admin – registrations
on('GET', '/api/admin/registrations/:year', async (req, { year }) => json(await listRegs(year)), true);
on('DELETE', '/api/admin/registrations/:year/:id', async (req, { year, id }) => {
  await (await store('regs')).delete(`${year}/${id}`);
  return json({ ok: true });
}, true);
on('POST', '/api/admin/registrations/:year/delete', async (req, { year }) => {
  const { ids } = await body(req);
  const s = await store('regs');
  for (const id of (Array.isArray(ids) ? ids : [])) await s.delete(`${year}/${String(id).replace(/[^\w]/g, '')}`);
  return json({ ok: true });
}, true);
async function emailTargets(year, ids) {
  const form = await getForm(year);
  if (!form) throw Object.assign(new Error('טופס לא נמצא'), { status: 400 });
  let regs = await listRegs(year);
  if (Array.isArray(ids) && ids.length) regs = regs.filter(r => ids.includes(r.id));
  return { form, regs };
}

on('POST', '/api/admin/email/preview', async req => {
  const { year, subject, html, text, ids } = await body(req);
  const { form, regs } = await emailTargets(year, ids);
  const r = regs[0];
  const m = compose({ subject: subject || '', html, text }, r?.values || {}, form.fields);
  return json({ subject: m.subject, html: m.html, sample: r ? emailOf(form, r.values) : '' });
}, true);

on('POST', '/api/admin/email', async req => {
  const { year, subject, html, text, ids, test } = await body(req);
  if (!subject || !(html || text)) return fail('יש למלא נושא ותוכן');
  const { form, regs } = await emailTargets(year, ids);
  if (test) {
    const me = String(test);
    if (!EMAIL_RE.test(me)) return fail('כתובת לבדיקה לא תקינה');
    const m = compose({ subject, html, text }, regs[0]?.values || {}, form.fields);
    try { return json(await sendMany([{ to: me, ...m, subject: '[בדיקה] ' + m.subject }])); } catch (e) { return fail(e.message, 500); }
  }
  const msgs = regs.map(r => ({ to: emailOf(form, r.values), ...compose({ subject, html, text }, r.values, form.fields) }))
    .filter(m => EMAIL_RE.test(m.to));
  if (!msgs.length) return fail('אין נמענים עם כתובת מייל');
  try {
    const r = await sendMany(msgs);
    await (await store('site')).setJSON(`maillog/${Date.now()}`, { year, subject, sent: r.sent, failed: r.failed, at: new Date().toISOString() });
    return json(r);
  } catch (e) { return fail(e.message, 500); }
}, true);

// Admin – who gets notified by email (contact form / new registrations)
on('GET', '/api/admin/notify', async () => json({ ...(await getNotify()), envFallback: splitEmails(process.env.NOTIFY_EMAIL) }), true);
on('PUT', '/api/admin/notify', async req => {
  const b = await body(req);
  const out = {};
  for (const k of ['contact', 'registration']) {
    const list = splitEmails(Array.isArray(b[k]) ? b[k].join(',') : b[k]).slice(0, 20);
    const bad = list.find(e => !EMAIL_RE.test(e));
    if (bad) return fail(`כתובת מייל לא תקינה: ${bad}`);
    out[k] = list;
  }
  await (await store('site')).setJSON('notify', out);
  return json(out);
}, true);

// Admin – tasks (reminders are emailed by the scheduled function task-reminders)
on('GET', '/api/admin/tasks', async () => json(await loadTasks()), true);
on('POST', '/api/admin/tasks', async req => {
  const d = await loadTasks();
  const t = cleanTask(await body(req));
  t.id = newId();
  d.tasks.push(t);
  await saveTasks(d);
  return json(t, 201);
}, true);
on('PUT', '/api/admin/tasks/:id', async (req, { id }) => {
  const d = await loadTasks();
  const i = d.tasks.findIndex(t => t.id === id);
  if (i < 0) return fail('המשימה לא נמצאה', 404);
  d.tasks[i] = cleanTask(await body(req), d.tasks[i]);
  await saveTasks(d);
  return json(d.tasks[i]);
}, true);
on('DELETE', '/api/admin/tasks/:id', async (req, { id }) => {
  const d = await loadTasks();
  d.tasks = d.tasks.filter(t => t.id !== id);
  await saveTasks(d);
  return json({ ok: true });
}, true);
on('PUT', '/api/admin/task-people', async req => {
  const b = await body(req);
  const d = await loadTasks();
  d.people = [...new Set((Array.isArray(b.people) ? b.people : String(b.people || '').split(/[\n,]+/))
    .map(x => String(x).trim().slice(0, 120)).filter(Boolean))].slice(0, 100);
  await saveTasks(d);
  return json({ people: d.people });
}, true);
// bulk import (from Excel/CSV parsed in the browser). Bad rows are skipped and reported.
on('POST', '/api/admin/tasks/import', async req => {
  const b = await body(req);
  const rows = Array.isArray(b.tasks) ? b.tasks.slice(0, 2000) : [];
  const d = await loadTasks();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
  const added = [], errors = [];
  rows.forEach((r, i) => {
    try {
      const t = cleanTask(r);
      t.id = newId();
      // reminders whose date already passed are not sent (avoid a flood of old reminders)
      if (t.reminderDate && t.reminderDate < today) t.reminderSentAt = 'skipped-on-import';
      added.push(t);
    } catch (e) { errors.push({ row: r._row || i + 2, error: e.message }); }
  });
  if (b.replace) d.tasks = [];
  d.tasks.push(...added);
  const names = added.map(t => t.assignee).filter(Boolean);
  d.people = [...new Set([...d.people, ...names])].slice(0, 200);
  await saveTasks(d);
  return json({ added: added.length, errors, people: d.people });
}, true);
// manual trigger (also used by the local tests)
on('POST', '/api/admin/tasks/send-reminders', async req => json(await sendDueReminders(new Date(), new URL(req.url).origin)), true);

// Admin – contact messages
on('GET', '/api/admin/messages', async () => {
  const s = await store('messages');
  const out = [];
  for (const k of await listAll(s, '')) { const m = await s.get(k, { type: 'json' }); if (m) out.push(m); }
  return json(out.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}, true);
on('DELETE', '/api/admin/messages/:id', async (req, { id }) => {
  await (await store('messages')).delete(id);
  return json({ ok: true });
}, true);

// Admin – uploads (PDF / images)
const UPLOAD_TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
on('POST', '/api/admin/upload', async req => {
  const type = (req.headers.get('content-type') || '').split(';')[0];
  if (!UPLOAD_TYPES[type]) return fail('סוג קובץ לא נתמך (PDF, PNG, JPG, WEBP, GIF)');
  const buf = await req.arrayBuffer();
  if (buf.byteLength > 4.5 * 1024 * 1024) return fail('הקובץ גדול מדי (עד 4.5MB)');
  const name = decodeURIComponent(req.headers.get('x-filename') || 'file').slice(0, 150);
  const key = `${newId()}.${UPLOAD_TYPES[type]}`;
  await (await store('files')).set(key, buf, { metadata: { type, name, size: buf.byteLength, at: new Date().toISOString() } });
  return json({ ok: true, url: `/api/file/${key}`, name });
}, true);

// Admin – users
on('GET', '/api/admin/users', async () => json(await listUsers()), true);
on('POST', '/api/admin/users', async req => {
  const { email, name, password } = await body(req);
  if (!EMAIL_RE.test(cleanSecret(email))) return fail('מייל לא תקין');
  if (cleanSecret(password).length < 8) return fail('סיסמה של 8 תווים לפחות');
  if (await getUser(email)) return fail('משתמש עם המייל הזה כבר קיים');
  await saveUser({ email, name, password });
  return json({ ok: true });
}, true);
on('DELETE', '/api/admin/users/:email', async (req, { email }, user) => {
  const target = decodeURIComponent(email).toLowerCase();
  if (target === user.email) return fail('אי אפשר למחוק את המשתמש שמחובר כרגע');
  await deleteUser(target);
  return json({ ok: true });
}, true);
on('POST', '/api/admin/password', async (req, p, user) => {
  const { current, password } = await body(req);
  if (!checkPassword(cleanSecret(current), user.hash)) return fail('הסיסמה הנוכחית שגויה');
  if (cleanSecret(password).length < 8) return fail('סיסמה של 8 תווים לפחות');
  const u = await saveUser({ email: user.email, password });
  // own sessions on other devices end; this browser gets a fresh cookie
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(makeSession(u.email, u.hash), req) });
}, true);
on('POST', '/api/admin/users/:email/password', async (req, { email }, user) => {
  const target = String(email).toLowerCase();
  if (target === user.email) return fail('לשינוי הסיסמה שלך השתמשו בטופס "שינוי הסיסמה שלי"');
  if (!(await getUser(target))) return fail('משתמש לא נמצא', 404);
  const { password } = await body(req);
  if (cleanSecret(password).length < 8) return fail('סיסמה של 8 תווים לפחות');
  await saveUser({ email: target, password });
  return json({ ok: true });
}, true);

// ---------------- handler ----------------
export default async req => {
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '');
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = path.match(r.re);
      if (!m) continue;
      const params = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
      let user = null;
      if (r.admin) {
        const s = readSession(req);
        user = s && await getUser(s.email);
        if (!user || s.pv !== passwordVersion(user.hash)) return fail('נדרשת התחברות', 401);
        if (req.method !== 'GET' && req.headers.get('x-requested-with') !== 'istc-admin') return fail('בקשה לא מורשית', 403);
      }
      return await r.handler(req, params, user);
    }
    return fail('לא נמצא', 404);
  } catch (e) {
    console.error(e);
    if (e.status) return fail(e.message, e.status);
    return fail(e.message?.includes('SESSION_SECRET') ? e.message : 'שגיאת שרת', 500);
  }
};
