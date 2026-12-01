// HTTP doors of the shop service (node:http, no framework):
//   GET  /exec?view=catalog|photo&k=...   the website service builds pages (Docker network only)
//   POST /exec  {kind:'public', data}      customer forms relayed by the website service (Docker network only,
//                                          header X-V36-Key = the shared build key)
//   GET  /quan-ly/...                      the owner's page (index.html + assets/)
//   POST /quan-ly/api                      the owner's actions (token in the body), photos included
//   GET  /healthz
// Caddy forwards only /quan-ly* from the internet; /exec is not reachable from outside.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { createAdminFiles } from './admin-page-files.mjs';

const LIMITS = { exec: 8 * 1024, owner: 5 * 1024 * 1024 };
const json = (res, code, body) => {
  const text = JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
};

/** Reads the body up to limit bytes; past it, keeps draining (so the 413 answer still reaches the phone). */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
    });
    req.on('end', () => (size > limit ? reject(Object.assign(new Error('too large'), { status: 413 })) : resolve(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });
}

const sameSecret = (given, expected) => {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(String(expected || ''));
  return b.length >= 20 && a.length === b.length && timingSafeEqual(a, b);
};

const kindOf = (raw) => { try { return JSON.parse(raw)?.kind; } catch { return undefined; } };

export function createShopServer(host, { adminDir, health = () => ({ ok: true }), execKey = '' }) {
  const adminFile = createAdminFiles(adminDir);
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      if (req.method === 'GET' && url.pathname === '/healthz') { const info = health(); return json(res, info.ok === false ? 503 : 200, info); }
      if (url.pathname === '/exec') {
        if (req.method === 'GET') return json(res, 200, host.doGet(Object.fromEntries(url.searchParams)));
        if (req.method === 'POST') {
          // Other containers share the Docker network: only the website service (holding the key) may relay forms.
          if (!sameSecret(req.headers['x-v36-key'], execKey)) return json(res, 403, { ok: false, error: 'forbidden' });
          const raw = await readBody(req, LIMITS.exec);
          // Only customer forms come this way; owner actions use /quan-ly/api.
          if (kindOf(raw) !== 'public') return json(res, 403, { ok: false, error: 'forbidden' });
          return json(res, 200, host.doPost(raw));
        }
      }
      if (url.pathname === '/quan-ly') { res.writeHead(301, { Location: '/quan-ly/' }); return res.end(); }
      if (req.method === 'POST' && url.pathname === '/quan-ly/api') {
        const raw = await readBody(req, LIMITS.owner);
        // Customer forms must go through the website service, which limits each visitor.
        if (kindOf(raw) === 'public') return json(res, 403, { ok: false, error: 'forbidden' });
        return json(res, 200, host.doPost(raw));
      }
      if (req.method === 'GET' && url.pathname.startsWith('/quan-ly/')) {
        const file = await adminFile(url.pathname);
        if (!file) return json(res, 404, { ok: false });
        res.writeHead(file.status, { ...file.headers, 'Content-Length': file.body.length });
        return res.end(file.body);
      }
      return json(res, 404, { ok: false });
    } catch (err) {
      if (err.status === 413) return json(res, 413, { ok: false, error: 'Dữ liệu quá lớn.' });
      if (err instanceof TypeError && /URL/.test(err.message)) return json(res, 400, { ok: false });
      console.error(`request failed: ${err.message}`);
      return json(res, 500, { ok: false, error: 'Hệ thống đang bận, thử lại sau ít phút nhé.' });
    }
  });
}
