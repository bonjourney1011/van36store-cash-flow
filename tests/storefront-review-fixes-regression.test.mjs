// Regression tests for the phase-2 review findings (code-reviewer-261201-storefront-phase-2-io.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGs } from './load-apps-script-sandbox.mjs';
import { installedShop, postFirstMachine, burstKeyNow } from './installed-shop-fixture.mjs';

const form = (extra = {}) => ({ loai: 'Giữ máy', ma_may: 'M0001', ten: 'Minh', sdt: '0912345678', hinh_thuc: 'Đến shop', fillMs: 9000, website: '', ...extra });

function fillTab(sheet, makeRow) {
  const header = sheet.cells[0];
  for (let r = sheet.getLastRow() + 1; r <= sheet.getMaxRows(); r++) sheet.cells[r - 1] = makeRow(r, header);
}

test('H2: a full 1,000-row tab grows instead of failing, for the cash book and for customer requests', () => {
  const { w, owner } = installedShop();
  postFirstMachine(owner);
  const old = new Date(2026, 0, 1);
  fillTab(w.sheets.get('SoTien'), () => [old, old, 'Thu khác', 0, '', '', 'dòng đệm']);
  fillTab(w.sheets.get('YeuCau'), (r) => ['OLD-' + r, old, 'Thu cũ', '', 'máy cũ', 'Khách', '0900000000', '', '', '', 'Huỷ', '', old, '']);
  const bought = owner('mua', { nhom: 'iPhone', model: 'iPhone 12', gia_mua: 8000000 });
  assert.equal(bought.ok, true, bought.error);
  assert.ok(w.sheets.get('SoTien').getMaxRows() > 1000);
  const sent = w.post({ kind: 'public', data: form() });
  assert.equal(sent.ok, true, sent.error);
  assert.ok(w.sheets.get('YeuCau').getMaxRows() > 1000);
});

test('H1: the right build key still works after a burst of wrong keys', () => {
  const { w, buildKey } = installedShop();
  for (let i = 0; i < 12; i++) w.get({ view: 'catalog', k: 'wrong-' + i });
  assert.equal(w.get({ view: 'catalog', k: 'wrong' }).error, 'locked');
  assert.equal(w.get({ view: 'catalog', k: buildKey }).ok, true);
});

test('M1: a missing DangBan tab is an error for the VPS, never an empty shop', () => {
  const { w, buildKey } = installedShop();
  w.sheets.delete('DangBan');
  const result = w.get({ view: 'catalog', k: buildKey });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'storefront-not-installed');
});

test('M3: junk is turned away before the lock and does not use up the burst limit', () => {
  const { w } = installedShop();
  assert.equal(w.post({ kind: 'public', data: form({ website: 'x' }) }).ok, false);
  assert.equal(w.post({ kind: 'public', data: form({ sdt: '123' }) }).ok, false);
  assert.equal(w.cache.get(burstKeyNow()), undefined);
});

test('L1: a reset request counter skips codes already used', () => {
  const { w, owner } = installedShop();
  postFirstMachine(owner);
  const first = w.post({ kind: 'public', data: form() });
  w.props.set('REQUEST_SEQ', '0');
  const second = w.post({ kind: 'public', data: form({ loai: 'Thu cũ', noi_dung: 'iPhone 11 64GB pin 80%', ma_may: '' }) });
  assert.equal(second.ok, true, second.error);
  assert.notEqual(second.code, first.code);
});

test('L2: a listing the website does not show (no photo) cannot be held from the form', () => {
  const { w, owner } = installedShop();
  postFirstMachine(owner);
  const sheet = w.sheets.get('DangBan');
  sheet.cells[1][sheet.cells[0].indexOf('anh_ids')] = '';
  assert.equal(w.post({ kind: 'public', data: form() }).ok, false);
});

test('L3: only "Có" or a blank cell publishes a DichVu row', () => {
  const gs = loadGs();
  const rows = ['Có', '', 'Tạm ẩn', 'Hết', 'x', 'Không'].map((hien, i) => ({ ma: 'g' + i, nhom: 'Gói kèm', ten: 'Gói ' + i, gia: 100000, hien }));
  assert.deepEqual([...gs.buildPublicServices(rows).addons.map((a) => a.id)], ['g0', 'g1']);
});

test('L5: a photo folder in the trash counts as missing; setup makes a new one', () => {
  const { w } = installedShop();
  const oldId = w.props.get('PHOTO_FOLDER_ID');
  w.folders.get(oldId).trashed = true;
  assert.ok(w.gs.verifyInstall().some((line) => line.startsWith('❌ Không mở được thư mục ảnh')));
  w.gs.setupStorefront();
  assert.notEqual(w.props.get('PHOTO_FOLDER_ID'), oldId);
});
