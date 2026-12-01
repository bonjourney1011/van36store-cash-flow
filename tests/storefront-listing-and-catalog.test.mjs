// Storefront model: posting a machine, the public catalog (and what must never leak into it),
// and how sale / return / re-pricing in the cash book show up on the website.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGs, day, applyPlan } from './load-apps-script-sandbox.mjs';

const gs = loadGs();
const TODAY = day('2026-11-28');
const PHOTO_A = 'A'.repeat(33);
const PHOTO_B = 'B'.repeat(33);
// Values that exist only in private columns; the catalog text must never contain them.
const SECRET = { cost: 11223344, floor: 13577531, imei: '90817', dealer: 'MoiBiMat', phone: '0987001122' };

function freshState() {
  return { machines: [], ledger: [], listings: [], requests: [], seq: 0 };
}

function run(state, action, data, today = TODAY) {
  const ctx = {
    machines: state.machines, ledger: state.ledger, listings: state.listings, requests: state.requests,
    config: gs.resolveConfig({}), today, now: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0),
    newCode: 'M' + String(state.seq + 1).padStart(4, '0')
  };
  const result = gs.planAction(action, data, ctx);
  if (result.ok) {
    applyPlan(state, result.plan);
    if (gs.ACTIONS_CREATING_MACHINE.includes(action)) state.seq += 1;
  }
  return result;
}

function shopWithOneMachine() {
  const s = freshState();
  run(s, 'dau_ky', { tien_mat: 0, so_du_tk: 100000000 });
  run(s, 'mua', {
    nhom: 'iPhone', model: 'iPhone 13 128GB', imei5: SECRET.imei, gia_mua: SECRET.cost,
    gia_ky_vong: 14000000, gia_san: SECRET.floor
  });
  return s;
}

const post = (s, extra = {}) => run(s, 'dang_may', {
  ma_may: 'M0001', anh_ids: [PHOTO_A, PHOTO_B], gia_niem_yet: 14500000, ngoai_hinh: 'Đẹp', ...extra
});
const catalog = (s, today = TODAY) => gs.buildPublicCatalog(s, today);
const listing = (s) => s.listings.find((item) => item.ma_may === 'M0001');

test('posting a machine creates one listing with a frozen slug; editing keeps the slug and post date', () => {
  const s = shopWithOneMachine();
  const first = post(s, { tieu_de: 'iPhone 13 128GB Xanh', pin_pct: 89, bao_hanh_thang: 3, gia_may_moi: 17990000 });
  assert.equal(first.ok, true);
  assert.equal(first.slug, 'iphone-13-128gb-xanh-m0001');
  assert.equal(listing(s).trang_thai_dang, 'Đang bán');
  assert.equal(listing(s).anh_ids, `${PHOTO_A},${PHOTO_B}`);

  const later = day('2026-12-05');
  assert.equal(run(s, 'dang_may', { ma_may: 'M0001', tieu_de: 'iPhone 13 xanh dương', anh_ids: [PHOTO_B], gia_niem_yet: 14200000, ngoai_hinh: 'Như mới' }, later).ok, true);
  assert.equal(s.listings.length, 1);
  assert.equal(listing(s).slug, 'iphone-13-128gb-xanh-m0001');
  assert.equal(listing(s).ngay_dang.getDate(), 28);
  assert.equal(listing(s).gia_niem_yet, 14200000);
});

test('posting rejects missing photos, an unknown grade, a bad battery value and a sold machine', () => {
  const s = shopWithOneMachine();
  assert.match(post(s, { anh_ids: [] }).error, /ít nhất 1 ảnh/);
  assert.match(post(s, { anh_ids: ['../etc/passwd'] }).error, /ít nhất 1 ảnh/);
  assert.match(post(s, { ngoai_hinh: 'Tuyệt đẹp' }).error, /ngoại hình/);
  assert.match(post(s, { pin_pct: 140 }).error, /Pin %/);
  assert.match(post(s, { gia_may_moi: 14000000 }).error, /Giá máy mới/);
  assert.match(post(s, { gia_niem_yet: 13000000 }).error, /thấp hơn giá sàn/);
  s.machines[0].gia_san = 0;
  assert.match(post(s, { gia_niem_yet: 1450000 }).error, /nửa giá kỳ vọng/);
  run(s, 'ban', { ma_may: 'M0001', kenh_ban: 'Tại chỗ', gia_ban: 14000000 });
  assert.match(post(s).error, /trạng thái/);
  assert.equal(s.listings.length, 0);
});

test('catalog carries only public fields: cost, floor, IMEI, dealer and customer phone never leak', () => {
  const s = shopWithOneMachine();
  post(s, { pin_pct: 89, phu_kien: 'Cáp, hộp', mo_ta: 'Máy zin, chưa sửa.' });
  s.requests.push({ ma_yc: 'YC2811-001', thoi_gian: new Date(2026, 10, 28, 8), loai: 'Giữ máy', ma_may: 'M0001', ten: 'Khách A', sdt: SECRET.phone, trang_thai: 'Mới' });
  s.machines[0].doi_tac = SECRET.dealer;
  s.machines[0].ghi_chu = 'mua của ' + SECRET.dealer;

  const result = catalog(s);
  assert.deepEqual(Object.keys(result.machines[0]).sort(), [
    'accessories', 'batteryPct', 'code', 'description', 'grade', 'group', 'groupKey', 'newPrice', 'origin',
    'photos', 'postedAt', 'price', 'slug', 'soldAt', 'status', 'title', 'warrantyMonths'
  ]);
  const text = JSON.stringify(result);
  for (const secret of Object.values(SECRET)) assert.equal(text.includes(String(secret)), false, `leaked ${secret}`);
  assert.equal(result.machines[0].price, 14500000);
  assert.equal(result.machines[0].status, 'dang_ban');
  assert.equal(result.machines[0].batteryPct, 89);
});

test('public status follows the cash book: held, sold for 60 days with the cover only, then gone', () => {
  const s = shopWithOneMachine();
  post(s);
  run(s, 'trang_thai_dang', { ma_may: 'M0001', trang_thai_dang: 'Đang giữ' });
  assert.equal(catalog(s).machines[0].status, 'dang_giu');

  run(s, 'ban', { ma_may: 'M0001', kenh_ban: 'COD', gia_ban: 14300000, doi_tac: 'GHTK' });
  const sold = catalog(s).machines[0];
  assert.equal(sold.status, 'da_ban');
  assert.equal(sold.soldAt, '2026-11-28');
  assert.deepEqual([...sold.photos], [PHOTO_A]);
  assert.equal(sold.price, 14500000, 'the listed price stays, the real sale price is private');
  s.machines[0].ma_van_don = 'VD778899';
  for (const secret of [...Object.values(SECRET), 14300000, 14000000, 'GHTK', 'VD778899']) {
    assert.equal(JSON.stringify(catalog(s)).includes(String(secret)), false, `sold page leaked ${secret}`);
  }
  assert.equal(catalog(s, day('2027-01-27')).machines.length, 1);
  assert.equal(catalog(s, day('2027-01-28')).machines.length, 0);
});

test('a returned parcel is back in stock but hidden until the owner reposts it', () => {
  const s = shopWithOneMachine();
  post(s);
  run(s, 'ban', { ma_may: 'M0001', kenh_ban: 'COD', gia_ban: 14300000, doi_tac: 'GHTK' });
  run(s, 'hoan', { ma_may: 'M0001', phi_hoan: 60000 });
  assert.equal(listing(s).trang_thai_dang, 'Ẩn');
  assert.equal(catalog(s).machines.length, 0);
  assert.equal(post(s).ok, true);
  assert.equal(catalog(s).machines[0].status, 'dang_ban');
});

test('"Hạ giá" moves the web price by the same step and never below the expected price', () => {
  const s = shopWithOneMachine();
  post(s, { gia_may_moi: 14700000 });
  const result = run(s, 'ha_gia', { ma_may: 'M0001', gia_ky_vong: 13600000 });
  assert.match(result.message, /Giá trên web: 14,1tr/);
  assert.equal(listing(s).gia_niem_yet, 14100000);
  assert.match(run(s, 'ha_gia', { ma_may: 'M0001', gia_ky_vong: 13800000, gia_niem_yet: 13000000 }).error, /thấp hơn giá sàn/);
  run(s, 'ha_gia', { ma_may: 'M0001', gia_ky_vong: 13800000, gia_niem_yet: 15000000 });
  assert.equal(listing(s).gia_may_moi, '', 'an anchor below the web price is dropped');
});

test('"Hạ giá" never raises the web price by itself', () => {
  const s = shopWithOneMachine();
  post(s, { gia_niem_yet: 13700000 });
  run(s, 'ha_gia', { ma_may: 'M0001', gia_ky_vong: 13900000 });
  assert.equal(listing(s).gia_niem_yet, 13700000, 'a web price already under the expected price stays');

  const noExpected = freshState();
  run(noExpected, 'dau_ky', { tien_mat: 0, so_du_tk: 50000000 });
  run(noExpected, 'mua', { nhom: 'iPhone', model: 'iPhone 12', gia_mua: 8000000 });
  run(noExpected, 'dang_may', { ma_may: 'M0001', anh_ids: [PHOTO_A], gia_niem_yet: 9500000, ngoai_hinh: 'Đẹp' });
  run(noExpected, 'ha_gia', { ma_may: 'M0001', gia_ky_vong: 9000000 });
  assert.equal(noExpected.listings[0].gia_niem_yet, 9500000, 'no old expected price means no step to copy');
});

test('catalog version changes only when public data changes', () => {
  const s = shopWithOneMachine();
  post(s);
  const before = gs.catalogVersion(catalog(s));
  run(s, 'chi_sua', { ma_may: 'M0001', so_tien: 300000 });
  s.machines[0].ghi_chu = 'ghi chú riêng';
  assert.equal(gs.catalogVersion(catalog(s)), before);
  run(s, 'ha_gia', { ma_may: 'M0001', gia_ky_vong: 13500000 });
  assert.notEqual(gs.catalogVersion(catalog(s)), before);
});

test('photo endpoint whitelist: only ids of visible listings are public', () => {
  const s = shopWithOneMachine();
  post(s);
  assert.equal(gs.isPublicPhotoId(catalog(s), PHOTO_B), true);
  assert.equal(gs.isPublicPhotoId(catalog(s), 'C'.repeat(33)), false);
  run(s, 'trang_thai_dang', { ma_may: 'M0001', trang_thai_dang: 'Ẩn' });
  assert.equal(gs.isPublicPhotoId(catalog(s), PHOTO_A), false);
});

test('owner payload: unlisted stock and waiting customers become reminders', () => {
  const s = shopWithOneMachine();
  s.machines[0].ngay_mua = day('2026-11-25');
  s.requests.push({ ma_yc: 'YC2811-001', thoi_gian: new Date(2026, 10, 28, 6, 0), loai: 'Thu cũ', ma_may: '', noi_dung: 'iPhone 11', ten: 'Khách B', sdt: '0911222333', trang_thai: 'Mới' });
  const state = { ...s, config: gs.resolveConfig({}), snapshots: [] };
  const payload = gs.buildDashboardPayload(state, TODAY, new Date(2026, 10, 28, 9, 30));
  assert.equal(payload.storefront.stock[0].listed, false);
  assert.equal(payload.storefront.requests[0].hoursWaiting, 3);
  const titles = payload.recommendations.map((rec) => rec.title);
  assert.ok(titles.some((title) => /1 khách đặt trên web chưa gọi lại/.test(title)));
  assert.ok(titles.some((title) => /1 máy tồn chưa đăng web/.test(title)));
  assert.equal(JSON.parse(JSON.stringify(payload)).storefront.requests[0].ngay, '2026-11-28');
  assert.equal(gs.buildDashboardPayload({ ...state, listings: undefined }, TODAY).storefront, null);
});
