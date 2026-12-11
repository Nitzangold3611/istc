// Email through Resend (https://resend.com). Needs RESEND_API_KEY and MAIL_FROM.
export const mailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Plain text written in the admin → RTL HTML email.
export function toHtml(text) {
  const body = esc(text).replace(/\n/g, '<br>');
  return `<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#16203a">${body}
<hr style="border:0;border-top:1px solid #dfe6f3;margin:24px 0">
<div style="font-size:12px;color:#5b6785">ISTC – תחרות הבדיקות הישראלית · www.istc.org.il</div></div>`;
}

// Replace {{field}} placeholders with registrant values (by field id or label).
export function fill(template, values, fields = []) {
  return String(template || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, name) => {
    const f = fields.find(x => x.id === name || x.label === name);
    const v = values[f ? f.id : name];
    return Array.isArray(v) ? v.join(', ') : (v ?? '');
  });
}

async function call(path, body) {
  const base = process.env.RESEND_API_URL || 'https://api.resend.com'; // overridable for local tests
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function sendOne({ to, subject, text, replyTo }) {
  if (!mailReady()) return { skipped: true };
  return call('/emails', {
    from: process.env.MAIL_FROM, to: [to], subject, html: toHtml(text),
    ...(replyTo ? { reply_to: replyTo } : {}),
  });
}

// messages: [{to, subject, text}] – sent in batches of 100
export async function sendMany(messages) {
  if (!mailReady()) throw new Error('שליחת מיילים לא מוגדרת: חסרים RESEND_API_KEY ו-MAIL_FROM בהגדרות Netlify');
  let sent = 0;
  const failed = [];
  const replyTo = process.env.REPLY_TO || undefined;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      await call('/emails/batch', chunk.map(m => ({
        from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, html: toHtml(m.text),
        ...(replyTo ? { reply_to: replyTo } : {}),
      })));
      sent += chunk.length;
    } catch (e) {
      failed.push(...chunk.map(m => m.to));
      console.error(e);
    }
  }
  return { sent, failed };
}
