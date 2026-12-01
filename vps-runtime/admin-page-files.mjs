// Serves the owner's page. Cloudflare rewrites the browser cache time of .js/.css to hours, so a plain
// "assets/x.js" would stay old on the phone after a deploy. Instead index.html (never cached) points at
// /quan-ly/v/<version>/assets/..., where <version> is a hash of every asset: a new deploy = new URLs, and
// the relative imports inside the modules follow the same versioned folder.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
const ASSET_PATH = /^assets\/[\w./-]+$/;
const IMMUTABLE = 'public, max-age=31536000, immutable';

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

/** Hash of index.html + every file under assets/ (read once: the files are baked into the image). */
export function adminVersion(adminDir) {
  const hash = createHash('sha256');
  for (const file of [path.join(adminDir, 'index.html'), ...listFiles(path.join(adminDir, 'assets')).sort()]) {
    hash.update(path.relative(adminDir, file)).update(readFileSync(file));
  }
  return hash.digest('hex').slice(0, 12);
}

export function createAdminFiles(adminDir) {
  let version = '';
  try { version = adminVersion(adminDir); } catch { version = 'dev'; }

  /** Returns { status, headers, body } for a GET under /quan-ly/, or null when the path is not served. */
  return async function adminFile(urlPath) {
    if (urlPath === '/quan-ly/') {
      const html = (await readFile(path.join(adminDir, 'index.html'), 'utf8'))
        .replace(/(href|src)="assets\//g, `$1="v/${version}/assets/`);
      return { status: 200, headers: { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' }, body: Buffer.from(html) };
    }
    const versioned = /^\/quan-ly\/v\/([0-9a-f]{12}|dev)\/(.+)$/.exec(urlPath);
    const relative = versioned ? versioned[2] : urlPath.slice('/quan-ly/'.length);
    // Only files under assets/: never package.json, the database or the .gs sources.
    if (!ASSET_PATH.test(relative) || relative.includes('..')) return null;
    const file = path.join(adminDir, relative);
    try {
      if (!(await stat(file)).isFile()) return null;
    } catch {
      return null;
    }
    // An old version in the URL still gets today's file, but must not be kept as if it were that version.
    const cache = versioned && versioned[1] === version ? IMMUTABLE : 'no-store';
    return { status: 200, headers: { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache }, body: await readFile(file) };
  };
}
