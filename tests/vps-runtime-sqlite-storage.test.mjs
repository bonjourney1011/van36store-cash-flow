// The VPS keeps the shop in SQLite: data must survive a restart, dates stay dates, and a call that fails
// halfway writes nothing at all (the Google Sheet version could leave half an action behind).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAppsScriptWorld } from '../vps-runtime/apps-script-world.mjs';
import { sqliteStorage, encodeCells, decodeCells } from '../vps-runtime/sqlite-world-storage.mjs';
import { JPEG } from './installed-shop-fixture.mjs';

process.env.V36_NOTIFY_EMAIL = process.env.V36_NOTIFY_EMAIL || 'owner@example.test';

function openShop(dir) {
  const storage = sqliteStorage(path.join(dir, 'shop.sqlite'), path.join(dir, 'photos'));
  return { storage, w: createAppsScriptWorld({ storage }) };
}

function installAndBuy(w) {
  w.transaction(() => { w.gs.setupSheets(); w.gs.setupStorefront(); });
  const token = w.transaction(() => w.gs.rotateAccessToken_());
  const owner = (action, data) => w.post({ t: token, action, data });
  assert.equal(owner('dau_ky', { tien_mat: 0, so_du_tk: 50000000 }).ok, true);
  const bought = owner('mua', { nhom: 'iPhone', model: 'iPhone 13 128GB', gia_mua: 12000000, gia_ky_vong: 14000000, imei5: '01234' });
  assert.equal(bought.ok, true, bought.error);
  return owner;
}

test('cells keep numbers, text with a leading zero, and dates', () => {
  const when = new Date(2026, 11, 1, 23, 30);
  const back = decodeCells(encodeCells([12000000, '01234', when, '', null, true]));
  assert.deepEqual(back.slice(0, 2), [12000000, '01234']);
  assert.equal(back[2].getTime(), when.getTime());
  assert.deepEqual(back.slice(3), ['', '', true]);
});

test('the shop survives a restart: machines, cash rows, token, photos', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'v36-'));
  try {
    const first = openShop(dir);
    const owner = installAndBuy(first.w);
    const upload = owner('tai_anh', { ma_may: 'M0001', mime: 'image/jpeg', base64: JPEG });
    assert.equal(upload.ok, true, upload.error);
    first.storage.close();

    const again = openShop(dir);
    const dash = again.w.post({ t: again.w.transaction(() => again.w.data.props.get('ACCESS_TOKEN')), action: 'dashboard' });
    assert.equal(dash.ok, true, dash.error);
    assert.equal(dash.dashboard.stockList[0].ma_may, 'M0001');
    assert.equal(again.w.rows('May')[0].imei5, '01234');
    assert.ok(again.w.rows('SoTien').every((row) => typeof row.ngay.getTime === 'function'), 'dates come back as dates');
    const buildKey = again.w.transaction(() => again.w.data.props.get('BUILD_KEY'));
    assert.ok(buildKey);
    const seen = again.w.post({ t: again.w.data.props.get('ACCESS_TOKEN'), action: 'xem_anh', data: { id: upload.id } });
    assert.equal(seen.base64, JPEG);
    again.storage.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a call that fails halfway leaves no trace (no half-written action)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'v36-'));
  try {
    const { storage, w } = openShop(dir);
    const owner = installAndBuy(w);
    const ledgerBefore = w.rows('SoTien').length;
    const realApply = w.gs.applyPlan;
    w.gs.applyPlan = (...args) => { realApply(...args); throw new Error('disk full after the cash row'); };
    const sold = owner('ban', { kenh_ban: 'Tại chỗ', ma_may: 'M0001', gia_ban: 14000000 });
    assert.equal(sold.ok, false);
    w.gs.applyPlan = realApply;
    w.transaction(() => {});
    assert.equal(w.rows('SoTien').length, ledgerBefore, 'the sale row was not kept');
    assert.equal(w.rows('May')[0].trang_thai, 'Tồn');
    assert.equal(owner('ban', { kenh_ban: 'Tại chỗ', ma_may: 'M0001', gia_ban: 14000000 }).ok, true, 'the same sale works after');
    storage.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
