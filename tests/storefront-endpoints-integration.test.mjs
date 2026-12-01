// End to end through the real doGet / doPost / setup code, on in-memory Google services:
// install -> buy -> upload photo -> post -> VPS reads catalog + photo -> customer request -> owner holds it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installedShop, JPEG, burstKeyNow } from './installed-shop-fixture.mjs';

test('setup creates the 3 tabs, photo folder, build key and the lifetime battery add-on; running it again changes nothing', () => {
  const { w, lines } = installedShop();
  assert.ok(lines.some((line) => line.startsWith('✅ Tab DangBan')));
  assert.ok(lines.some((line) => line.includes('1 gói kèm')));
  assert.equal(w.rows('DichVu')[0].ma, 'pin-tron-doi');
  const before = JSON.stringify(w.rows('DichVu'));
  w.gs.setupStorefront();
  assert.equal(JSON.stringify(w.rows('DichVu')), before);
  assert.ok(w.rows('Config').some((row) => row.key === 'web_url'));
});

test('owner posts a machine with a photo; the VPS gets a catalog without cost data, and the photo', () => {
  const { w, owner, buildKey } = installedShop();
  const upload = owner('tai_anh', { ma_may: 'M0001', mime: 'image/jpeg', base64: JPEG });
  assert.equal(upload.ok, true, upload.error);
  const posted = owner('dang_may', { ma_may: 'M0001', anh_ids: [upload.id], gia_niem_yet: 14500000, ngoai_hinh: 'Đẹp', pin_pct: 89 });
  assert.equal(posted.ok, true, posted.error);
  assert.equal(posted.slug, 'iphone-13-128gb-m0001');
  assert.equal(posted.storefront.stock[0].listed, true);

  assert.equal(w.get({ view: 'catalog', k: 'wrong' }).ok, false);
  const catalog = w.get({ view: 'catalog', k: buildKey });
  assert.equal(catalog.ok, true);
  const item = catalog.catalog.machines[0];
  assert.equal(item.price, 14500000);
  assert.equal(item.groupKey, 'iphone');
  assert.equal(catalog.catalog.addons[0].id, 'pin-tron-doi');
  const text = JSON.stringify(catalog);
  for (const secret of ['12000000', '13500000', '01234']) assert.equal(text.includes(secret), false, 'leaked ' + secret);

  const photo = w.get({ view: 'photo', id: upload.id, k: buildKey });
  assert.equal(photo.ok, true);
  assert.equal(photo.base64, JPEG);
  assert.equal(w.get({ view: 'photo', id: 'D' + 'x'.repeat(31), k: buildKey }).ok, false, 'only listed photos are served');
});

test('customer request goes in before the token check, keeps the phone as text, emails the owner', () => {
  const { w, owner } = installedShop();
  const upload = owner('tai_anh', { ma_may: 'M0001', mime: 'image/jpeg', base64: JPEG });
  owner('dang_may', { ma_may: 'M0001', anh_ids: [upload.id], gia_niem_yet: 14500000, ngoai_hinh: 'Đẹp' });
  const form = { loai: 'Giữ máy', ma_may: 'M0001', ten: 'Minh', sdt: '0912 345 678', hinh_thuc: 'Đến shop', goi_kem: ['pin-tron-doi'], fillMs: 9000, website: '' };

  const spam = w.post({ kind: 'public', data: { ...form, website: 'http://spam' } });
  assert.equal(spam.ok, false);
  assert.equal(w.rows('YeuCau').length, 0);
  assert.equal(w.post({ kind: 'public', data: { ...form, ghi_chu_khach: 'x'.repeat(5000) } }).ok, false, 'body over 4000 chars refused');

  const sent = w.post({ kind: 'public', data: form });
  assert.equal(sent.ok, true, sent.error);
  assert.match(sent.code, /^YC\d{4}-001$/);
  assert.equal(sent.plan, undefined, 'the plan never goes back to the customer');
  const row = w.rows('YeuCau')[0];
  assert.equal(row.sdt, '0912345678');
  assert.equal(row.goi_kem, 'Bảo hành pin trọn đời 2tr');
  assert.equal(w.mails.length, 1);
  assert.match(w.mails[0].subject, /Giữ máy M0001/);
  assert.equal(w.cache.get('bad_token_count'), undefined, 'public traffic never counts as a bad owner token');

  const dash = owner('dashboard', {});
  assert.equal(dash.storefront.requests[0].goi_kem, 'Bảo hành pin trọn đời 2tr');
  assert.equal(owner('xu_ly_yeu_cau', { ma_yc: sent.code, trang_thai: 'Đã gọi', giu_may: true }).ok, true);
  assert.equal(w.rows('DangBan')[0].trang_thai_dang, 'Đang giữ');
});

test('burst guard: the 21st public request in 10 minutes is refused before the Sheet is read', () => {
  const { w } = installedShop();
  w.cache.set(burstKeyNow(), '20');
  const result = w.post({ kind: 'public', data: { loai: 'Thu cũ', noi_dung: 'iPhone 11 64GB', ten: 'Lan', sdt: '0933444555', fillMs: 9000 } });
  assert.equal(result.ok, false);
  assert.equal(w.rows('YeuCau').length, 0);
});
