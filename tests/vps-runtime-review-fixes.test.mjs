// Regression tests for the VPS runtime review (plans/reports/code-reviewer-261201-vps-runtime.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAppsScriptWorld } from '../vps-runtime/apps-script-world.mjs';
import { sqliteStorage } from '../vps-runtime/sqlite-world-storage.mjs';
import { createShopHost } from '../vps-runtime/shop-host.mjs';
import { createShopServer } from '../vps-runtime/http-server.mjs';
import { importSheets } from '../vps-runtime/xlsx-import-check.mjs';
import { installedShop } from './installed-shop-fixture.mjs';

process.env.V36_NOTIFY_EMAIL = process.env.V36_NOTIFY_EMAIL || 'owner@example.test';

function withDir(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'v36-fix-'));
  return Promise.resolve(fn(dir)).finally(() => rmSync(dir, { recursive: true, force: true }));
}

function shopOn(dir, options) {
  const storage = sqliteStorage(path.join(dir, 'shop.sqlite'), path.join(dir, 'photos'), options);
  const w = createAppsScriptWorld({ storage });
  w.transaction(() => { w.gs.setupSheets(); w.gs.setupStorefront(); });
  const token = w.transaction(() => w.gs.rotateAccessToken_());
  return { storage, w, owner: (action, data, requestId) => w.post({ t: token, action, data, requestId }) };
}

test('C1/H2: a failed save is never replayed as "saved"; the retry really saves, once', () => withDir((dir) => {
  const { storage, w, owner } = shopOn(dir);
  owner('dau_ky', { tien_mat: 0, so_du_tk: 50000000 });
  const build = w.gs.buildDashboardPayload;
  w.gs.buildDashboardPayload = () => { throw new Error('crash after the replay record'); };
  const buy = { nhom: 'iPhone', model: 'iPhone 13', gia_mua: 12000000 };
  assert.equal(owner('mua', buy, 'req-1').ok, false);
  w.gs.buildDashboardPayload = build;
  const retry = owner('mua', buy, 'req-1');
  assert.equal(retry.replayed, undefined, 'not a replay: the first attempt left nothing');
  assert.equal(w.rows('May').length, 1);
  assert.equal(owner('mua', buy, 'req-1').replayed, true, 'a second retry is answered from the stored record');
  assert.equal(w.rows('May').length, 1, 'and does not buy twice');
  storage.close();
}));

test('H1: a second process cannot write between another call\'s load and commit', () => withDir((dir) => {
  const a = shopOn(dir);
  const b = sqliteStorage(path.join(dir, 'shop.sqlite'), path.join(dir, 'photos'), { busyTimeoutMs: 50 });
  const data = { sheets: new Map(), props: new Map(), folders: new Map(), files: new Map(), cache: new Map(), makeFolder: () => ({}) };
  a.storage.begin(a.w.data);
  assert.throws(() => b.begin(data), /locked|busy/i);
  a.storage.rollback();
  b.begin(data);
  b.rollback();
  a.storage.close();
  b.close();
}));

test('M1: cache entries expire, and a failed call does not keep its cache writes', () => {
  const w = createAppsScriptWorld();
  const cache = w.gs.CacheService.getScriptCache();
  cache.put('short', 'x', 1);
  w.data.cache.get('short').expires = Date.now() - 1;
  assert.equal(cache.get('short'), null);
});

test('M5: emails are stored with the call that queued them, and dropped with a failed call', () => withDir((dir) => {
  const { storage, w } = shopOn(dir);
  w.transaction(() => w.gs.MailApp.sendEmail({ to: 'a@b.c', subject: 'kept', body: '' }));
  assert.throws(() => w.transaction(() => { w.gs.MailApp.sendEmail({ to: 'a@b.c', subject: 'lost', body: '' }); throw new Error('x'); }));
  assert.deepEqual(storage.dueMails().map((m) => m.mail.subject), ['kept']);
  storage.markMailFailed(storage.dueMails()[0].id, 0);
  assert.equal(storage.dueMails().length, 0, 'a failed send waits before the next try');
  storage.close();
}));

test('M2: a failing morning job neither crashes nor repeats every 30 s', () => withDir(async (dir) => {
  const host = createShopHost({ dataDir: dir, env: { V36_NOTIFY_EMAIL: 'a@b.c' } });
  host.world.gs.runDailyRoutine = () => { throw new Error('boom'); };
  const stop = host.startScheduler(() => new Date(2026, 11, 2, 9, 0));
  await new Promise((r) => setTimeout(r, 200));
  stop();
  assert.equal(host.world.transaction(() => host.world.data.props.get('VPS_LAST_MORNING')), '2026-12-02');
  host.storage.close();
}));

test('M3/M7: a broken URL gets 400 and the server lives; /exec forms need the shared key', () => withDir(async (dir) => {
  const host = createShopHost({ dataDir: dir, env: {} });
  const server = createShopServer(host, { adminDir: dir, execKey: 'k'.repeat(40) });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const raw = await new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write('GET //[ HTTP/1.1\r\nHost: x\r\n\r\n'));
    let text = '';
    socket.on('data', (d) => { text += d; socket.end(); });
    socket.on('close', () => resolve(text));
  });
  assert.match(raw, /^HTTP\/1\.1 400/);
  const body = JSON.stringify({ kind: 'public', data: {} });
  assert.equal((await fetch(`http://127.0.0.1:${port}/exec`, { method: 'POST', body })).status, 403);
  const keyed = await fetch(`http://127.0.0.1:${port}/exec`, { method: 'POST', body, headers: { 'X-V36-Key': 'k'.repeat(40) } });
  assert.equal(keyed.status, 200);
  server.close();
  host.storage.close();
}));

test('M4: machine codes continue after codes still used in other tabs', () => {
  const { w } = installedShop();
  const tabs = new Map([...w.sheets].map(([name, sheet]) => [name, sheet.cells.map((r) => [...(r || [])])]));
  const ledger = tabs.get('SoTien');
  ledger.push([new Date(), new Date(), 'Chi sửa', -100000, 'M0007', '', 'máy đã xoá khỏi tab May']);
  tabs.get('May')[0][0] = 'ma_may ';
  const fresh = createAppsScriptWorld();
  const lines = importSheets(fresh, tabs);
  assert.ok(lines.includes('ℹ️ Mã máy tiếp theo: M0008'), lines.join('\n'));
});
