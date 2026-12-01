// Phase 2 pure helpers: row merge rules, Sheet clean-up, add-ons and services, photos, owner email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGs, day } from './load-apps-script-sandbox.mjs';

const gs = loadGs();
const NOW = new Date(2026, 11, 1, 9, 30, 5);
const JPEG = '/9j/' + 'A'.repeat(400);

const SERVICES = [
  { ma: 'pin-tron-doi', nhom: 'Gói kèm', ten: 'Bảo hành pin trọn đời', ap_dung: 'iPhone', gia: 2000000, dieu_kien: 'Pin dưới 80%', hien: 'Có', thu_tu: 1 },
  { ma: 'bh-12', nhom: 'Gói kèm', ten: 'Bảo hành 12 tháng', ap_dung: 'iPhone, Laptop', gia: 900000, hien: '', thu_tu: 2 },
  { ma: 'an-di', nhom: 'Gói kèm', ten: 'Gói đang ẩn', ap_dung: '', gia: 100000, hien: 'Không', thu_tu: 3 },
  { ma: 'free', nhom: 'Gói kèm', ten: 'Gói giá 0', ap_dung: '', gia: 0, hien: 'Có' },
  { ma: '', nhom: 'Thay pin', ten: 'Thay pin', ap_dung: 'iPhone 12', gia: 750000, thoi_gian: '30 phút', bao_hanh: '6 tháng', hien: 'Có', thu_tu: 6 },
  { ma: '', nhom: 'Thay pin', ten: 'Thay pin', ap_dung: 'iPhone 11', gia: 650000, thoi_gian: '30 phút', bao_hanh: '6 tháng', hien: 'Có', thu_tu: 5 }
];

test('row merge: existing key merged in place, null key appended, two ops on one new key make one row', () => {
  const rows = [{ ma_may: 'M0001', gia_niem_yet: 1, _row: 2 }, { ma_may: 'M0001', gia_niem_yet: 9, _row: 3 }];
  const ops = [
    { table: 'listings', key: 'm0001', values: { gia_niem_yet: 2 } },
    { table: 'listings', key: 'M0002', values: { tieu_de: 'A' } },
    { table: 'listings', key: 'M0002', values: { trang_thai_dang: 'Đang giữ' } },
    { table: 'requests', key: null, values: { ma_yc: 'X' } }
  ];
  const result = gs.planTableWrites('listings', rows, ops, NOW);
  assert.equal(result.writes.length, 1);
  assert.equal(result.writes[0].row, 2, 'first row with the key wins');
  assert.equal(result.writes[0].item.gia_niem_yet, 2);
  assert.equal(result.appends.length, 1);
  assert.equal(result.appends[0].ma_may, 'M0002');
  assert.equal(result.appends[0].trang_thai_dang, 'Đang giữ');
  assert.equal(result.appends[0].cap_nhat_luc, NOW);
  assert.equal(rows[0].gia_niem_yet, 1, 'rows read from the Sheet are not mutated');
  assert.throws(() => gs.planTableWrites('nope', [], [], NOW));
});

test('rows read back from the Sheet: phone keeps its 0, codes upper case, repeated key dropped', () => {
  const requests = gs.normalizeTableRows('requests', [
    { ma_yc: 'yc0112-001', sdt: 912345678, ma_may: 'm0001' },
    { ma_yc: 'YC0112-001', sdt: '0988888888' },
    { ma_yc: '', sdt: '0911111111' }
  ]);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].sdt, '0912345678');
  assert.equal(requests[0].ma_yc, 'YC0112-001');
  assert.equal(requests[0].ma_may, 'M0001');
  const services = gs.normalizeTableRows('services', SERVICES.concat([{ ma: '', nhom: '', ten: '' }]));
  assert.equal(services.length, SERVICES.length, 'price rows without a code are kept, empty rows dropped');
});

test('DichVu tab -> public add-ons and price list: hidden and zero-price rows stay out, owner order kept', () => {
  const result = gs.buildPublicServices(SERVICES);
  assert.deepEqual([...result.addons.map((a) => a.id)], ['pin-tron-doi', 'bh-12']);
  assert.deepEqual([...result.addons[1].groups], ['iphone', 'laptop']);
  assert.equal(result.services.length, 1);
  assert.equal(result.services[0].id, 'thay-pin');
  assert.deepEqual([...result.services[0].rows.map((r) => r.name)], ['iPhone 11', 'iPhone 12']);
  assert.deepEqual([...gs.addonsForGroup(result.addons, 'laptop').map((a) => a.id)], ['bh-12']);
});

test('catalog carries add-ons and services, and a price change in DichVu changes the version', () => {
  const state = { machines: [], listings: [], services: SERVICES.map((row) => ({ ...row })) };
  const catalog = gs.buildPublicCatalog(state, day('2026-12-01'));
  assert.equal(catalog.schema, 2);
  assert.equal(catalog.addons.length, 2);
  const before = gs.catalogVersion(catalog);
  state.services[0].gia = 2500000;
  assert.notEqual(gs.catalogVersion(gs.buildPublicCatalog(state, day('2026-12-01'))), before);
});

test('photo payload: JPEG accepted, fake or oversized files and missing machine refused', () => {
  const ok = gs.readPhotoPayload({ ma_may: 'm0012', mime: 'image/jpeg', base64: 'data:image/jpeg;base64,' + JPEG });
  assert.equal(ok.machineCode, 'M0012');
  assert.equal(ok.extension, 'jpg');
  const refuse = (data) => assert.throws(() => gs.readPhotoPayload(data), (err) => typeof err.userError === 'string');
  refuse({ ma_may: 'M0012', mime: 'image/png', base64: JPEG });
  refuse({ ma_may: 'M0012', mime: 'image/gif', base64: JPEG });
  refuse({ ma_may: 'M0012', mime: 'image/jpeg', base64: '/9j/' + 'A'.repeat(2900000) });
  refuse({ ma_may: 'M0012', mime: 'image/jpeg', base64: '/9j/<script>' + 'A'.repeat(300) });
  refuse({ ma_may: '', mime: 'image/jpeg', base64: JPEG });
  assert.match(gs.buildPhotoFileName('M0012', NOW, 'ab-cd12ef', 'jpg'), /^M0012-20261201-093005-abcd12\.jpg$/);
});

test('owner email lists who to call and what they picked, and says the website did not change', () => {
  const row = {
    ma_yc: 'YC0112-004', loai: 'Giữ máy', ma_may: 'M0012', noi_dung: 'iPhone 13 128GB', ten: 'Minh', sdt: '0912345678',
    hinh_thuc: 'Ship', khu_vuc: 'TP Thanh Hóa', goi_kem: 'Bảo hành pin trọn đời 2tr', ghi_chu_khach: ''
  };
  const subject = gs.buildRequestNotifySubject(row);
  const text = gs.buildRequestNotifyText(row, { site_url: 'https://example.github.io/dong-tien/#t=SECRET' });
  assert.match(subject, /Giữ máy M0012 · Minh 0912345678/);
  assert.match(text, /Gói kèm: Bảo hành pin trọn đời 2tr/);
  assert.match(text, /Nhận máy: Ship \(TP Thanh Hóa\)/);
  assert.match(text, /Web chưa đổi gì/);
  assert.equal(text.includes('SECRET'), false, 'the owner token never goes into an email');
});
