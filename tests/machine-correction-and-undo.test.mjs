// "Sửa nhầm": undoing an action writes reversing cash rows and puts machines back; editing a machine never
// moves money. Runs through the real doPost on the in-memory services (installed shop: 50tr opening, M0001
// bought at 12tr, expected 14tr, floor 13.5tr).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installedShop, postFirstMachine } from './installed-shop-fixture.mjs';

const cashOf = (r) => r.dashboard.buckets.cash;
const latest = (r, action) => r.history.find((h) => h.thao_tac === action);
const machine = (w, code = 'M0001') => w.rows('May').find((m) => m.ma_may === code);

test('undo a purchase: cash comes back, the machine is kept as "Đã huỷ", a second undo is refused', () => {
  const { w, owner } = installedShop();
  const before = owner('dashboard', {});
  assert.equal(cashOf(before), 38000000);
  const buy = latest(before, 'mua');
  assert.equal(buy.canUndo, true, buy.reason);
  const undone = owner('huy_thao_tac', { ma_tt: buy.ma_tt });
  assert.equal(undone.ok, true, undone.error);
  assert.equal(cashOf(undone), 50000000);
  assert.equal(undone.dashboard.stockList.length, 0);
  assert.equal(machine(w).trang_thai, 'Đã huỷ');
  const reversal = w.rows('SoTien').at(-1);
  assert.equal(reversal.so_tien, 12000000);
  assert.match(reversal.ghi_chu, /^Huỷ TT/);
  assert.equal(latest(undone, 'mua').trang_thai, 'Đã huỷ');
  assert.equal(owner('huy_thao_tac', { ma_tt: buy.ma_tt }).error, 'Đã huỷ rồi.');
});

test('a sale must be undone before the purchase; undoing the sale puts the machine back in stock', () => {
  const { w, owner } = installedShop();
  const sold = owner('ban', { kenh_ban: 'Tại chỗ', ma_may: 'M0001', gia_ban: 14000000 });
  assert.equal(cashOf(sold), 52000000);
  const buy = latest(sold, 'mua');
  assert.equal(buy.canUndo, false);
  assert.match(owner('huy_thao_tac', { ma_tt: buy.ma_tt }).error, /Huỷ thao tác sau trước/);
  const afterSaleUndo = owner('huy_thao_tac', { ma_tt: latest(sold, 'ban').ma_tt });
  assert.equal(cashOf(afterSaleUndo), 38000000);
  assert.equal(machine(w).trang_thai, 'Tồn');
  assert.equal(machine(w).gia_ban, '');
  assert.equal(afterSaleUndo.dashboard.buckets.stock, 12000000);
  assert.equal(owner('huy_thao_tac', { ma_tt: latest(afterSaleUndo, 'mua').ma_tt }).ok, true, 'now the purchase can go');
});

test('undo money in from a COD parcel: the machine is on its way again', () => {
  const { w, owner } = installedShop();
  owner('ban', { kenh_ban: 'COD', ma_may: 'M0001', gia_ban: 14000000, doi_tac: 'GHTK' });
  const paid = owner('tien_ve', { nguon: 'COD', doi_tac: 'GHTK', ma_may_list: ['M0001'], tong_nhan: 13970000 });
  assert.equal(paid.ok, true, paid.error);
  assert.equal(machine(w).trang_thai, 'Đã thu');
  const undone = owner('huy_thao_tac', { ma_tt: latest(paid, 'tien_ve').ma_tt });
  assert.equal(machine(w).trang_thai, 'Đang gửi');
  assert.equal(cashOf(undone), 38000000);
  assert.equal(undone.dashboard.pendingList[0].ma_may, 'M0001');
});

test('undo a price drop: the expected price and the web price both go back', () => {
  const { w, owner } = installedShop();
  postFirstMachine(owner);
  const cut = owner('ha_gia', { ma_may: 'M0001', gia_ky_vong: 13600000 });
  assert.equal(cut.ok, true, cut.error);
  assert.notEqual(w.rows('DangBan')[0].gia_niem_yet, 14500000);
  owner('huy_thao_tac', { ma_tt: latest(cut, 'ha_gia').ma_tt });
  assert.equal(w.rows('DangBan')[0].gia_niem_yet, 14500000);
  assert.equal(machine(w).gia_ky_vong, 14000000);
});

test('edit a machine: only changed fields are written, money is never touched, and the edit can be undone', () => {
  const { w, owner } = installedShop();
  assert.equal(owner('sua_may', { ma_may: 'M0001', model: 'iPhone 13 128GB', imei5: '01234' }).error, 'Chưa đổi gì so với thông tin cũ.');
  const edited = owner('sua_may', { ma_may: 'M0001', model: 'iPhone 13 128GB Xanh', imei5: '56789', gia_mua: 1 });
  assert.equal(edited.ok, true, edited.error);
  assert.match(edited.message, /model, imei5/);
  assert.equal(machine(w).model, 'iPhone 13 128GB Xanh');
  assert.equal(machine(w).gia_mua, 12000000, 'purchase price cannot be edited here');
  assert.equal(cashOf(edited), 38000000);
  assert.ok(edited.editable.some((m) => m.ma_may === 'M0001' && m.imei5 === '56789'));
  owner('huy_thao_tac', { ma_tt: latest(edited, 'sua_may').ma_tt });
  assert.equal(machine(w).model, 'iPhone 13 128GB');
  assert.equal(String(machine(w).imei5), '01234');
});

test('an undone reconcile does not count as "reconciled recently"', () => {
  const { owner } = installedShop();
  const checked = owner('doi_chieu', { tien_mat: 0, so_du_tk: 38500000 });
  assert.equal(checked.ok, true, checked.error);
  const undone = owner('huy_thao_tac', { ma_tt: latest(checked, 'doi_chieu').ma_tt });
  assert.equal(cashOf(undone), 38000000);
  assert.equal(undone.dashboard.daysSinceReconcile, 0, 'only the opening row counts (same day)');
  assert.equal(undone.history[0].thao_tac, 'huy_thao_tac');
  assert.equal(undone.history[0].canUndo, false);
});
