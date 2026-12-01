// Requests typed by customers on the public website: validation, spam guards, and the owner's follow-up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGs, day, applyPlan } from './load-apps-script-sandbox.mjs';

const gs = loadGs();
const TODAY = day('2026-11-28');
const NOW = new Date(2026, 10, 28, 10, 0);
const PHOTO = 'P'.repeat(33);

function shop() {
  return {
    ledger: [{ loai: 'Đầu kỳ', so_tien: 50000000, ngay: TODAY }],
    machines: [
      { ma_may: 'M0001', nhom: 'iPhone', model: 'iPhone 13', trang_thai: 'Tồn', gia_ky_vong: 14000000, ngay_mua: TODAY },
      { ma_may: 'M0002', nhom: 'Laptop', model: 'MacBook Air M1', trang_thai: 'Đã thu', ngay_ban: TODAY }
    ],
    listings: [
      { ma_may: 'M0001', trang_thai_dang: 'Đang bán', slug: 'iphone-13-m0001', tieu_de: 'iPhone 13 128GB', gia_niem_yet: 14500000, anh_ids: PHOTO, ngay_dang: TODAY },
      { ma_may: 'M0002', trang_thai_dang: 'Đang bán', slug: 'macbook-air-m1-m0002', tieu_de: 'MacBook Air M1', gia_niem_yet: 13000000, anh_ids: PHOTO, ngay_dang: TODAY }
    ],
    requests: [],
    seq: 0
  };
}

function send(state, data, now = NOW) {
  const ctx = { ...state, now, today: day('2026-11-28'), newRequestCode: gs.buildRequestCode(now, state.seq + 1) };
  const result = gs.planPublicRequest(data, ctx);
  if (result.ok && result.plan) {
    applyPlan(state, result.plan);
    state.seq += 1;
  }
  return result;
}

const hold = (extra = {}) => ({
  loai: 'Giữ máy', ma_may: 'm0001', ten: 'Anh Nam', sdt: '0912 345 678', hinh_thuc: 'Đến shop', fillMs: 8000, website: '', ...extra
});

test('a hold request writes one clean row and does not touch the machine or its listing', () => {
  const s = shop();
  const result = send(s, hold({ ghi_chu_khach: '=HYPERLINK("x") chiều nay ghé' }));
  assert.equal(result.ok, true);
  assert.equal(result.code, 'YC2811-001');
  const row = s.requests[0];
  assert.equal(row.sdt, '0912345678');
  assert.equal(row.ghi_chu_khach.startsWith("'="), true, 'formula text is neutralised before it reaches a cell');
  assert.equal(row.ma_may, 'M0001');
  assert.equal(row.noi_dung, 'iPhone 13 128GB');
  assert.equal(row.trang_thai, 'Mới');
  assert.equal(s.listings[0].trang_thai_dang, 'Đang bán', 'a request alone never hides or holds a machine');
  assert.equal(s.machines[0].trang_thai, 'Tồn');
});

test('phone formats: +84 and 84 prefixes are accepted, anything else is refused', () => {
  assert.equal(gs.normalizePhone('+84 912.345.678'), '0912345678');
  assert.equal(gs.normalizePhone('84912345678'), '0912345678');
  assert.equal(gs.normalizePhone(912345678), '0912345678', 'a Sheet cell that lost its leading 0');
  assert.equal(gs.normalizePhone('112345678'), '');
  assert.equal(gs.normalizePhone('0912345678 or 1=1'), '');
  assert.match(send(shop(), hold({ sdt: '12345' })).error, /Số điện thoại/);
});

test('spam guards: honeypot, too-fast fill and a missing timer all fail without writing', () => {
  const s = shop();
  assert.equal(send(s, hold({ website: 'http://spam' })).ok, false);
  assert.equal(send(s, hold({ fillMs: 400 })).ok, false);
  assert.equal(send(s, hold({ fillMs: undefined })).ok, false);
  assert.equal(send(s, hold({ fillMs: { toString: 1 } })).ok, false);
  assert.equal(send(s, null).ok, false);
  assert.equal(s.requests.length, 0);
});

test('a sold, hidden or unknown machine cannot be requested', () => {
  const s = shop();
  assert.match(send(s, hold({ ma_may: 'M0002' })).error, /vừa bán/);
  assert.match(send(s, hold({ ma_may: 'M9999' })).error, /vừa bán/);
  assert.match(send(s, hold({ hinh_thuc: 'Bay' })).error, /cách nhận máy/);
  s.listings[0].trang_thai_dang = 'Ẩn';
  assert.match(send(s, hold()).error, /vừa bán/);
  assert.equal(s.requests.length, 0);
});

test('sending twice returns the same code; a phone is capped at 3 requests a day', () => {
  const s = shop();
  assert.equal(send(s, hold()).code, 'YC2811-001');
  s.requests[0].sdt = 912345678;
  const again = send(s, hold());
  assert.equal(again.code, 'YC2811-001', 'still one row after the Sheet turned the phone into a number');
  assert.equal(s.requests.length, 1);

  assert.equal(send(s, { loai: 'Thu cũ', ten: 'Anh Nam', sdt: '0912345678', noi_dung: 'iPhone 11 64GB pin 82%', fillMs: 9000 }).ok, true);
  assert.equal(send(s, { loai: 'Thu cũ', ten: 'Anh Nam', sdt: '0912345678', noi_dung: 'iPad Gen 9 xước nhẹ', ma_may: 'M0001', fillMs: 9000 }).ok, true);
  assert.equal(s.requests[2].ma_may, 'M0001');
  s.requests.forEach((row) => { row.trang_thai = 'Đã gọi'; });
  assert.match(send(s, hold()).error, /đã gửi 3 yêu cầu hôm nay/);
  assert.equal(send(s, hold(), new Date(2026, 10, 29, 9, 0)).ok, true, 'a new day resets the cap');
});

test('caps: 30 requests a day for the whole site and 5 open requests per machine', () => {
  const s = shop();
  for (let i = 0; i < 5; i++) assert.equal(send(s, hold({ sdt: `09000000${String(i).padStart(2, '0')}` })).ok, true);
  assert.match(send(s, hold({ sdt: '0900000099' })).error, /nhiều người đặt/);
  for (let i = 5; i < 30; i++) {
    assert.equal(send(s, { loai: 'Thu cũ', ten: 'Khách', sdt: `09000000${String(i).padStart(2, '0')}`, noi_dung: 'iPhone 11 64GB', fillMs: 5000 }).ok, true);
  }
  assert.match(send(s, { loai: 'Thu cũ', ten: 'Khách', sdt: '0900000077', noi_dung: 'iPhone 11 64GB', fillMs: 5000 }).error, /nhiều yêu cầu/);
  assert.equal(s.requests.length, 30);
});

test('trade-in needs a description of the old machine', () => {
  const s = shop();
  assert.match(send(s, { loai: 'Thu cũ', ten: 'Chị Lan', sdt: '0933444555', noi_dung: 'ip', fillMs: 5000 }).error, /tên máy cũ/);
  assert.match(send(s, { loai: 'Mua sỉ', ten: 'Chị Lan', sdt: '0933444555', fillMs: 5000 }).error, /loại yêu cầu/);
});

test('owner follow-up: "Đã gọi" with "Giữ máy" marks the listing held; cancelling can release it', () => {
  const s = shop();
  send(s, hold());
  const ctx = () => ({ ...s, config: gs.resolveConfig({}), today: TODAY, now: NOW, newCode: 'M0003' });
  const act = (data) => {
    const result = gs.planAction('xu_ly_yeu_cau', data, ctx());
    if (result.ok) applyPlan(s, result.plan);
    return result;
  };
  assert.match(act({ ma_yc: 'YC0000-000', trang_thai: 'Đã gọi' }).error, /Không tìm thấy/);
  assert.equal(act({ ma_yc: 'yc2811-001', trang_thai: 'Đã gọi', giu_may: true, ghi_chu_shop: 'hẹn 17h' }).ok, true);
  assert.equal(s.requests[0].trang_thai, 'Đã gọi');
  assert.equal(s.requests[0].ghi_chu_shop, 'hẹn 17h');
  assert.equal(s.listings[0].trang_thai_dang, 'Đang giữ');
  assert.equal(act({ ma_yc: 'YC2811-001', trang_thai: 'Huỷ', bo_giu: true }).ok, true);
  assert.equal(s.listings[0].trang_thai_dang, 'Đang bán');
  assert.equal(s.requests[0].ghi_chu_shop, 'hẹn 17h', 'an empty note keeps the old one');
});

const ADDONS = [
  { ma: 'pin-tron-doi', nhom: 'Gói kèm', ten: 'Bảo hành pin trọn đời', ap_dung: 'iPhone', gia: 2000000, hien: 'Có', thu_tu: 1 },
  { ma: 'bh-12', nhom: 'Gói kèm', ten: 'Bảo hành 12 tháng', ap_dung: 'iPhone, Laptop', gia: 900000, hien: 'Có', thu_tu: 2 },
  { ma: 'cu', nhom: 'Gói kèm', ten: 'Gói đã ẩn', ap_dung: '', gia: 100000, hien: 'Không' }
];

test('add-ons picked on the machine page are saved by name and price for the owner', () => {
  const s = shop();
  s.services = ADDONS;
  const result = send(s, hold({ goi_kem: ['pin-tron-doi', 'bh-12', 'pin-tron-doi'] }));
  assert.equal(result.ok, true);
  assert.equal(s.requests[0].goi_kem, 'Bảo hành pin trọn đời 2tr; Bảo hành 12 tháng 900k');
});

test('an add-on that does not fit the machine, is hidden or unknown is refused, nothing is written', () => {
  const s = shop();
  s.services = ADDONS;
  s.machines[1].trang_thai = 'Tồn';
  for (const goi of [['cu'], ['khong-co'], ['x', 'y', 'z', 'a', 'b', 'c', 'd']]) {
    assert.equal(send(s, hold({ goi_kem: goi })).ok, false);
  }
  // The lifetime battery plan is for iPhone only; a laptop cannot get it.
  assert.equal(send(s, hold({ ma_may: 'M0002', goi_kem: ['pin-tron-doi'] })).ok, false);
  assert.equal(send(s, hold({ ma_may: 'M0002', goi_kem: ['bh-12'] })).ok, true);
  assert.equal(s.requests.length, 1);
});

test('service booking: needs what to do and where, never touches a machine', () => {
  const s = shop();
  assert.equal(send(s, { loai: 'Đặt lịch', noi_dung: 'ip', ten: 'Lan', sdt: '0933444555', hinh_thuc: 'Tại shop', fillMs: 6000 }).ok, false);
  assert.equal(send(s, { loai: 'Đặt lịch', noi_dung: 'iPhone 12, thay pin', ten: 'Lan', sdt: '0933444555', hinh_thuc: 'Ship', fillMs: 6000 }).ok, false);
  const ok = send(s, { loai: 'Đặt lịch', noi_dung: 'iPhone 12, thay pin', ten: 'Lan', sdt: '0933444555', hinh_thuc: 'Tại nhà', fillMs: 6000 });
  assert.equal(ok.ok, true);
  assert.equal(s.requests[0].ma_may, '');
  assert.equal(s.requests[0].hinh_thuc, 'Tại nhà');
  assert.equal(s.listings[0].trang_thai_dang, 'Đang bán');
});
