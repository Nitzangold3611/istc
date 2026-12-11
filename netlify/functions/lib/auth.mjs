// Admin login: email + password (scrypt), signed session cookie (HMAC-SHA256).
import crypto from 'node:crypto';
import { store, listAll } from './store.mjs';

const COOKIE = 'istc_admin';
const WEEK = 7 * 24 * 3600;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET is missing (set it in Netlify environment variables)');
  return s;
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function checkPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pw, salt, 64);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

const b64 = s => Buffer.from(s).toString('base64url');
const sign = data => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

// pv = short fingerprint of the password hash: changing/resetting the password ends old sessions
export const passwordVersion = hash => crypto.createHash('sha256').update(String(hash || '')).digest('base64url').slice(0, 12);

export function makeSession(email, hash) {
  const payload = b64(JSON.stringify({ email, pv: passwordVersion(hash), exp: Math.floor(Date.now() / 1000) + WEEK }));
  return `${payload}.${sign(payload)}`;
}

export function readSession(req) {
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [payload, sig] = m[1].split('.');
  if (!payload || !sig) return null;
  const good = sign(payload);
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.exp < Date.now() / 1000) return null;
    return data;
  } catch { return null; }
}

export function sessionCookie(token, req) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${WEEK}${secure}`;
}
export function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
}

// Copy-paste from Hebrew (RTL) text adds invisible direction marks, zero-width chars and spaces
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD]/g;
export const cleanSecret = v => String(v ?? '').replace(INVISIBLE, '').trim();
const norm = e => cleanSecret(e).replace(/^`+|`+$/g, '').toLowerCase();

export async function getUser(email) {
  const users = await store('users');
  return users.get(norm(email), { type: 'json' });
}

export async function listUsers() {
  const users = await store('users');
  const keys = await listAll(users, '');
  const out = [];
  for (const k of keys) {
    const u = await users.get(k, { type: 'json' });
    if (u) out.push({ email: u.email, name: u.name || '', createdAt: u.createdAt });
  }
  return out;
}

export async function saveUser({ email, name, password }) {
  const users = await store('users');
  const key = norm(email);
  const prev = await users.get(key, { type: 'json' });
  const user = {
    email: key,
    name: name ?? prev?.name ?? '',
    hash: password ? hashPassword(cleanSecret(password)) : prev?.hash,
    createdAt: prev?.createdAt || new Date().toISOString(),
  };
  await users.setJSON(key, user);
  return user;
}

export async function deleteUser(email) {
  const users = await store('users');
  await users.delete(norm(email));
}

// First login: if there are no users yet, ADMIN_EMAIL + ADMIN_PASSWORD from the
// environment create the first admin.
export async function login(email, password) {
  password = cleanSecret(password);
  let user = await getUser(email);
  if (!user) {
    const all = await listUsers();
    if (!all.length && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD &&
        norm(email) === norm(process.env.ADMIN_EMAIL) && [password, password.replace(/^`+|`+$/g, '')].includes(cleanSecret(process.env.ADMIN_PASSWORD))) {
      user = await saveUser({ email, name: 'מנהל', password });
      return user;
    }
    return null;
  }
  if (checkPassword(password, user.hash)) return user;
  // pasted with the backticks around it (`password`)
  const unquoted = password.replace(/^`+|`+$/g, '');
  return unquoted !== password && checkPassword(unquoted, user.hash) ? user : null;
}
