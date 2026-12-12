// Fake Resend API for local tests: records every email request in tests/.mail-log.json
import http from 'node:http';
import fs from 'node:fs';
const log = new URL('./.mail-log.json', import.meta.url);
fs.writeFileSync(log, '[]');
http.createServer((req, res) => {
  let b = '';
  req.on('data', c => b += c);
  req.on('end', () => {
    const all = JSON.parse(fs.readFileSync(log));
    all.push({ path: req.url, auth: req.headers.authorization || req.headers['api-key'], body: JSON.parse(b || 'null') });
    fs.writeFileSync(log, JSON.stringify(all, null, 1));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(req.url.includes('batch') ? { data: [] } : { id: 'test' }));
  });
}).listen(8899, () => console.log('mock resend on 8899'));
