// The DBeaver copy: no owner token or VPS key inside, and one readable view per tab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createAppsScriptWorld } from '../vps-runtime/apps-script-world.mjs';
import { sqliteStorage } from '../vps-runtime/sqlite-world-storage.mjs';
import { writeViewingCopy } from '../vps-runtime/db-copy-for-viewing.mjs';

process.env.V36_NOTIFY_EMAIL = process.env.V36_NOTIFY_EMAIL || 'owner@example.test';

test('the viewing copy has one plain table per tab and no secrets', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'v36-view-'));
  try {
    const storage = sqliteStorage(path.join(dir, 'shop.sqlite'), path.join(dir, 'photos'));
    const w = createAppsScriptWorld({ storage });
    w.transaction(() => { w.gs.setupSheets(); w.gs.setupStorefront(); });
    const token = w.transaction(() => w.gs.rotateAccessToken_());
    w.post({ t: token, action: 'dau_ky', data: { tien_mat: 0, so_du_tk: 50000000 } });
    w.post({ t: token, action: 'mua', data: { nhom: 'iPhone', model: '15prm 512 full', gia_mua: 16000000 } });

    const copy = path.join(dir, 'view.sqlite');
    const views = writeViewingCopy(storage, copy);
    assert.ok(views.includes('May') && views.includes('SoTien'));
    const db = new DatabaseSync(copy);
    const keys = db.prepare('SELECT key FROM props').all().map((r) => r.key);
    assert.equal(keys.some((k) => /TOKEN|KEY/.test(k)), false, keys.join(','));
    const machine = db.prepare('SELECT ma_may, model, gia_mua, ngay_mua FROM May').get();
    assert.deepEqual([machine.ma_may, machine.model, machine.gia_mua], ['M0001', '15prm 512 full', 16000000]);
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    assert.equal(machine.ngay_mua, `${iso} 00:00:00`, 'purchase day shown in Vietnam time, not the UTC day before');
    assert.equal(db.prepare('SELECT count(*) AS n FROM SoTien').get().n, 2);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    assert.equal(tables.includes('sheet_rows'), false, 'internal JSON storage is not in the copy');
    db.close();
    storage.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
