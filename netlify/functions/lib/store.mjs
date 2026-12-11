// Storage wrapper: Netlify Blobs in production, a folder on disk for local testing
// (set LOCAL_STORE_DIR to use the folder).
import fs from 'node:fs/promises';
import path from 'node:path';

function fileStore(name) {
  const root = path.join(process.env.LOCAL_STORE_DIR, name);
  const file = key => path.join(root, encodeURIComponent(key));
  const meta = key => file(key) + '.__meta.json';
  return {
    async get(key, opts = {}) {
      try {
        const buf = await fs.readFile(file(key));
        if (opts.type === 'json') return JSON.parse(buf.toString('utf8'));
        if (opts.type === 'arrayBuffer') return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        return buf.toString('utf8');
      } catch { return null; }
    },
    async getWithMetadata(key, opts = {}) {
      const data = await this.get(key, opts);
      if (data === null) return null;
      let metadata = {};
      try { metadata = JSON.parse(await fs.readFile(meta(key), 'utf8')); } catch {}
      return { data, metadata };
    },
    async setJSON(key, value) {
      await fs.mkdir(root, { recursive: true });
      await fs.writeFile(file(key), JSON.stringify(value));
    },
    async set(key, value, opts = {}) {
      await fs.mkdir(root, { recursive: true });
      await fs.writeFile(file(key), Buffer.from(value));
      if (opts.metadata) await fs.writeFile(meta(key), JSON.stringify(opts.metadata));
    },
    async delete(key) {
      await fs.rm(file(key), { force: true });
      await fs.rm(meta(key), { force: true });
    },
    async list({ prefix = '' } = {}) {
      let names = [];
      try { names = await fs.readdir(root); } catch {}
      const blobs = names
        .filter(n => !n.endsWith('.__meta.json'))
        .map(n => ({ key: decodeURIComponent(n) }))
        .filter(b => b.key.startsWith(prefix));
      return { blobs };
    },
  };
}

export async function store(name) {
  if (process.env.LOCAL_STORE_DIR) return fileStore(name);
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name, consistency: 'strong' });
}

export async function listAll(s, prefix) {
  const { blobs } = await s.list({ prefix });
  return blobs.map(b => b.key);
}
