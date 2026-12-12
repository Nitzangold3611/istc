// Email through Resend (https://resend.com). Needs RESEND_API_KEY and MAIL_FROM.
// (Planned: switch to Brevo – only this file needs to change.)
import sanitizeHtml from 'sanitize-html';

export const mailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const len = /^-?\d+(\.\d+)?(px|%|em|rem)?$/;
const color = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i;
// Rich text from the admin editor: keep formatting, links and images, drop everything else.
export function cleanEmailHtml(html) {
  return sanitizeHtml(String(html || ''), {
    allowedTags: ['p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'a', 'img', 'blockquote', 'hr'],
    allowedAttributes: {
      '*': ['style', 'dir', 'align'],
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'data-img'],
      div: ['data-img'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowedStyles: {
      '*': {
        'text-align': [/^(left|right|center|justify|start|end)$/],
        color: [color], 'background-color': [color],
        'font-weight': [/^(bold|normal|[1-9]00)$/], 'font-style': [/^(italic|normal)$/],
        'text-decoration': [/^[a-z\s-]+$/], 'font-size': [len],
        width: [len, /^auto$/], 'max-width': [len], height: [len, /^auto$/],
        margin: [/^[\d\s.pxa-z%-]+$/], 'margin-top': [len], 'margin-bottom': [len], padding: [/^[\d\s.px%]+$/],
        display: [/^(block|inline|inline-block)$/], 'border-radius': [len], 'vertical-align': [/^[a-z-]+$/],
      },
    },
    transformTags: { a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener' }) },
  });
}

export function htmlToText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Plain text → simple HTML (old plain-text emails)
export const textToHtml = text => esc(text).replace(/\n/g, '<br>');

// Wrap the body in an email-safe RTL layout (600px, inline styles, table for Outlook)
export function emailLayout(inner) {
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>img{max-width:100%;height:auto}p{margin:0 0 12px}h1,h2,h3{margin:0 0 12px;color:#0f2557}a{color:#1d4ed8}</style></head>
<body style="margin:0;padding:0;background:#f6f8fc">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fc"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #dfe6f3;border-radius:12px">
<tr><td dir="rtl" style="padding:28px 28px 8px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#16203a;text-align:right">${inner}</td></tr>
<tr><td dir="rtl" style="padding:8px 28px 22px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#5b6785;text-align:right;border-top:1px solid #dfe6f3">ISTC – תחרות הבדיקות הישראלית · <a href="https://www.istc.org.il" style="color:#5b6785">www.istc.org.il</a></td></tr>
</table></td></tr></table></body></html>`;
}

const valueOf = (values, fields, name) => {
  const f = fields.find(x => x.id === name || x.label === name);
  const v = values[f ? f.id : name];
  return Array.isArray(v) ? v.join(', ') : v === true ? 'כן' : v === false ? 'לא' : (v ?? '');
};
// Replace {{field}} placeholders with registrant values (by field id or label).
export function fill(template, values, fields = []) {
  return String(template || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, name) => valueOf(values, fields, name));
}
// Same, for HTML: values are escaped
export function fillHtml(template, values, fields = []) {
  return String(template || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, name) =>
    esc(valueOf(values, fields, name.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'))));
}

// Build the final message from either rich HTML or plain text
export function compose({ subject, html, text }, values = {}, fields = []) {
  const inner = html ? fillHtml(cleanEmailHtml(html), values, fields) : textToHtml(fill(text, values, fields));
  return { subject: fill(subject, values, fields), html: emailLayout(inner), text: html ? htmlToText(inner) : fill(text, values, fields) };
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

// msg: {to, subject, html?, text?, replyTo?} – html is a full document (from compose); plain text gets wrapped
const payload = m => ({
  from: process.env.MAIL_FROM, to: Array.isArray(m.to) ? m.to : [m.to], subject: m.subject,
  html: m.html || emailLayout(textToHtml(m.text)), text: m.text || htmlToText(m.html),
  ...(m.replyTo || process.env.REPLY_TO ? { reply_to: m.replyTo || process.env.REPLY_TO } : {}),
});

export async function sendOne(m) {
  if (!mailReady()) return { skipped: true };
  return call('/emails', payload(m));
}

// messages: [{to, subject, html, text}] – sent in batches of 100
export async function sendMany(messages) {
  if (!mailReady()) throw new Error('שליחת מיילים לא מוגדרת: חסרים RESEND_API_KEY ו-MAIL_FROM בהגדרות Netlify');
  let sent = 0;
  const failed = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      await call('/emails/batch', chunk.map(payload));
      sent += chunk.length;
    } catch (e) {
      failed.push(...chunk.map(m => m.to));
      console.error(e);
    }
  }
  return { sent, failed };
}
