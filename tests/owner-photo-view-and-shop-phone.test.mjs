// Phase 3 server additions: the owner sees saved photos again ("xem_anh"), and the shop phone reaches the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installedShop, postFirstMachine, JPEG } from './installed-shop-fixture.mjs';

test('xem_anh returns a saved photo to the owner only, and only from the photo folder', () => {
  const { w, owner } = installedShop();
  const { upload } = postFirstMachine(owner);
  const seen = owner('xem_anh', { id: upload.id });
  assert.equal(seen.ok, true, seen.error);
  assert.equal(seen.base64, JPEG);
  assert.equal(w.post({ action: 'xem_anh', data: { id: upload.id } }).ok, false, 'no token, no photo');
  assert.equal(owner('xem_anh', { id: '../x' }).ok, false);
  assert.equal(owner('xem_anh', { id: 'Z'.repeat(33) }).ok, false, 'unknown file');
});

test('sdt_shop from Config reaches the owner page normalised; blank stays blank', () => {
  const { w, owner } = installedShop();
  assert.equal(owner('dashboard', {}).storefront.shopPhone, '');
  const config = w.sheets.get('Config');
  const row = config.cells.findIndex((cells) => cells[0] === 'sdt_shop');
  assert.ok(row > 0, 'setup added the sdt_shop row');
  config.cells[row][1] = '0329 828 288';
  assert.equal(owner('dashboard', {}).storefront.shopPhone, '0329828288');
});
