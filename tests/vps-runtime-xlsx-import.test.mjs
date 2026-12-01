// Moving day: an .xlsx of the Google Sheet loads into the VPS shop with every number and date intact,
// a file with shifted columns is refused, and loading over test data wipes the test listings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppsScriptWorld } from './apps-script-in-memory-services.mjs';
import { installedShop, postFirstMachine } from './installed-shop-fixture.mjs';
import { sheetsToXlsx, xlsxToSheets } from '../vps-runtime/xlsx-sheets.mjs';
import { importSheets } from '../vps-runtime/xlsx-import-check.mjs';

async function exportOf(w) {
  return xlsxToSheets(await sheetsToXlsx(w.sheets));
}

test('a shop exported to Excel and loaded into an empty VPS shop gives the same dashboard', async () => {
  const { w, owner } = installedShop();
  assert.equal(owner('ban', { kenh_ban: 'COD', ma_may: 'M0001', gia_ban: 14000000, doi_tac: 'GHTK', tien_coc: 500000 }).ok, true);
  const before = owner('dashboard', {}).dashboard;
  const tabs = await exportOf(w);

  const fresh = createAppsScriptWorld();
  const lines = importSheets(fresh, tabs, { adminUrl: 'https://van36store.com/quan-ly/' });
  assert.ok(lines.includes('✅ SoTien: 3 dòng'), lines.join('\n'));
  assert.ok(lines.includes('ℹ️ Mã máy tiếp theo: M0002'));
  const token = fresh.gs.rotateAccessToken_();
  const after = fresh.post({ t: token, action: 'dashboard' }).dashboard;
  assert.deepEqual(after.buckets, before.buckets);
  assert.equal(after.pendingList[0].ma_may, 'M0001');
  const sale = fresh.rows('SoTien').find((row) => row.loai !== 'Đầu kỳ' && row.ma_may === 'M0001' && row.so_tien === 500000);
  assert.ok(sale && typeof sale.ngay.getTime === 'function', 'dates come back as dates');
  assert.equal(fresh.rows('Config').find((row) => row.key === 'site_url').value, 'https://van36store.com/quan-ly/');
});

test('a tab with a moved column is refused before anything is written', async () => {
  const { w } = installedShop();
  const tabs = await exportOf(w);
  const header = tabs.get('May')[0];
  [header[2], header[3]] = [header[3], header[2]];
  const fresh = createAppsScriptWorld();
  assert.throws(() => importSheets(fresh, tabs), /Tab May: cột 3 là "imei5", cần "model"/);
  assert.equal(fresh.sheets.size, 0);
});

test('loading over a shop with data needs --ghi-de, and then test listings are gone', async () => {
  const { w: real, owner: realOwner } = installedShop();
  realOwner('mua', { nhom: 'iPhone', model: 'iPhone 11', gia_mua: 6000000 });
  real.sheets.delete('DangBan');
  real.sheets.delete('YeuCau');
  real.sheets.delete('DichVu');
  const tabs = await exportOf(real);

  const { w: test, owner } = installedShop();
  postFirstMachine(owner);
  assert.throws(() => importSheets(test, tabs), /--ghi-de/);
  importSheets(test, tabs, { overwrite: true });
  assert.equal(test.rows('DangBan').length, 0, 'the test listing is gone');
  assert.equal(test.rows('May').length, 2);
});
