// Admin task list + automatic email reminders.
// Stored as one JSON document (site/tasks): { tasks: [...], people: [...] }.
import { store } from './store.mjs';
import { mailReady, sendOne, emailLayout } from './mail.mjs';

export const TASK_STATUS = { todo: 'לביצוע', doing: 'בתהליך', done: 'בוצעה' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = v => { if (!DATE_RE.test(v)) return false; const d = new Date(v + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REMINDER_HOUR = 8; // reminders go out from 08:00 Israel time on the reminder date

export async function loadTasks() {
  const d = await (await store('site')).get('tasks', { type: 'json' });
  return { tasks: Array.isArray(d?.tasks) ? d.tasks : [], people: Array.isArray(d?.people) ? d.people : [] };
}
export async function saveTasks(d) {
  await (await store('site')).setJSON('tasks', { tasks: d.tasks, people: d.people });
}

// Validate and normalise a task coming from the admin. Throws {status, message} on bad input.
export function cleanTask(b, prev = {}) {
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  const t = {
    id: prev.id,
    assignee: str(b.assignee, 120),
    content: str(b.content, 5000),
    dueDate: str(b.dueDate, 10),
    reminderDate: str(b.reminderDate, 10),
    reminderEmail: str(b.reminderEmail, 200).toLowerCase(),
    status: TASK_STATUS[b.status] ? b.status : 'todo',
    createdAt: prev.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    reminderSentAt: prev.reminderSentAt || null,
  };
  const bad = m => Object.assign(new Error(m), { status: 400 });
  if (!t.content) throw bad('יש לכתוב את תוכן המשימה');
  if (t.dueDate && !validDate(t.dueDate)) throw bad(`תאריך ביצוע לא תקין (${t.dueDate})`);
  if (t.reminderDate && !validDate(t.reminderDate)) throw bad(`תאריך תזכורת לא תקין (${t.reminderDate})`);
  if (t.reminderEmail && !EMAIL_RE.test(t.reminderEmail)) throw bad('כתובת המייל לתזכורת לא תקינה');
  if (t.reminderDate && !t.reminderEmail) throw bad('לתזכורת צריך גם כתובת מייל');
  // a changed reminder date or address means the reminder should go out again
  if (prev.reminderDate !== t.reminderDate || prev.reminderEmail !== t.reminderEmail) t.reminderSentAt = null;
  return t;
}

// Israel date/hour, independent of the server's time zone
function israelNow(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
const he = d => d ? d.split('-').reverse().join('.') : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function dueReminders(tasks, now = new Date()) {
  const il = israelNow(now);
  return tasks.filter(t => t.status !== 'done' && t.reminderDate && t.reminderEmail && !t.reminderSentAt
    && (t.reminderDate < il.date || (t.reminderDate === il.date && il.hour >= REMINDER_HOUR)));
}

// Send every reminder that is due; marks each one as sent. Returns {sent, failed, skipped}.
export async function sendDueReminders(now = new Date(), siteUrl = '') {
  if (!mailReady()) return { sent: 0, failed: 0, skipped: 'mail not configured' };
  const d = await loadTasks();
  const due = dueReminders(d.tasks, now);
  let sent = 0, failed = 0;
  for (const t of due) {
    const lines = [
      `שלום${t.assignee ? ' ' + t.assignee : ''},`, '',
      'תזכורת למשימה באתר ISTC:', '',
      t.content, '',
      t.dueDate ? `תאריך לביצוע: ${he(t.dueDate)}` : '',
      `סטטוס: ${TASK_STATUS[t.status]}`,
      siteUrl ? `לרשימת המשימות: ${siteUrl}/admin#tasks` : '',
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
    const html = `<p>שלום${t.assignee ? ' ' + esc(t.assignee) : ''},</p><p>תזכורת למשימה באתר ISTC:</p>
      <p style="background:#f5f6ff;border-radius:10px;padding:14px 16px;white-space:pre-line"><strong>${esc(t.content)}</strong></p>
      <p>${t.dueDate ? `תאריך לביצוע: <strong>${he(t.dueDate)}</strong><br>` : ''}סטטוס: ${TASK_STATUS[t.status]}</p>
      ${siteUrl ? `<p><a href="${esc(siteUrl)}/admin#tasks">לרשימת המשימות באזור הניהול</a></p>` : ''}`;
    try {
      await sendOne({ to: t.reminderEmail, subject: `תזכורת: ${t.content.split('\n')[0].slice(0, 80)}`, html: emailLayout(html), text: lines.join('\n') });
      t.reminderSentAt = new Date().toISOString();
      sent++;
    } catch (e) {
      console.error('reminder failed', t.id, e.message);
      failed++;
    }
  }
  if (sent) {
    // re-read and only stamp the sent ones, so edits made meanwhile are kept
    const fresh = await loadTasks();
    const stamp = new Map(due.filter(t => t.reminderSentAt).map(t => [t.id, t.reminderSentAt]));
    fresh.tasks.forEach(t => { if (stamp.has(t.id)) t.reminderSentAt = stamp.get(t.id); });
    await saveTasks(fresh);
  }
  return { sent, failed };
}
