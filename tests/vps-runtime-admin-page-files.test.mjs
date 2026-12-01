// The owner page must never run yesterday's scripts: Cloudflare keeps .js for hours, so index.html (no-store)
// points at a folder named after the content hash, and a deploy changes every script URL at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAdminFiles, adminVersion } from '../vps-runtime/admin-page-files.mjs';

const ADMIN_DIR = fileURLToPath(new URL('..', import.meta.url));

test('index.html points at versioned assets and is never cached', async () => {
  const adminFile = createAdminFiles(ADMIN_DIR);
  const version = adminVersion(ADMIN_DIR);
  const page = await adminFile('/quan-ly/');
  assert.equal(page.headers['Cache-Control'], 'no-store');
  const html = page.body.toString('utf8');
  assert.match(html, new RegExp(`src="v/${version}/assets/js/app-main\\.js"`));
  assert.doesNotMatch(html, /(href|src)="assets\//);
});

test('versioned assets are immutable; stale versions and private files are not', async () => {
  const adminFile = createAdminFiles(ADMIN_DIR);
  const version = adminVersion(ADMIN_DIR);
  const current = await adminFile(`/quan-ly/v/${version}/assets/js/storefront-form-specs.js`);
  assert.equal(current.headers['Cache-Control'], 'public, max-age=31536000, immutable');
  assert.match(current.body.toString('utf8'), /Tên hiện trên web/);
  const stale = await adminFile('/quan-ly/v/000000000000/assets/js/storefront-form-specs.js');
  assert.equal(stale.headers['Cache-Control'], 'no-store');
  for (const blocked of ['/quan-ly/package.json', `/quan-ly/v/${version}/package.json`, '/quan-ly/v/x/../apps-script/domain-constants.gs', '/quan-ly/assets/../vps-runtime/server.mjs']) {
    assert.equal(await adminFile(blocked), null, blocked);
  }
});
