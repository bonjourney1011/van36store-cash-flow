// The shop on the VPS: the .gs code over SQLite, plus the jobs the Google version ran from triggers.
// Every call is one transaction; emails it queues are stored with it (outbox) and sent afterwards, with retries.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createAppsScriptWorld } from './apps-script-world.mjs';
import { sqliteStorage } from './sqlite-world-storage.mjs';
import { createMailer } from './smtp-mailer.mjs';
import { sheetsToXlsx } from './xlsx-sheets.mjs';

const KEEP_DB_SNAPSHOTS = 14;
const BACKUP_RETRY_MS = 30 * 60_000;

export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
const dayBefore = (d) => isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));

export function createShopHost({ dataDir, env = process.env }) {
  const storage = sqliteStorage(path.join(dataDir, 'shop.sqlite'), path.join(dataDir, 'photos'));
  const world = createAppsScriptWorld({ storage });
  const mailer = createMailer(env);
  const status = { lastBackupDay: '', lastBackupOk: null, lastMorningDay: '' };
  let draining = false;

  /** Sends due emails from the outbox; failures wait and retry. Never throws. */
  async function deliverMails() {
    if (draining) return;
    draining = true;
    try {
      for (const { id, attempts, mail } of storage.dueMails()) {
        if (await mailer.send(mail)) storage.markMailSent(id);
        else storage.markMailFailed(id, attempts);
      }
    } catch (err) {
      console.error(`outbox failed: ${err.message}`);
    } finally {
      draining = false;
    }
  }

  // The VPS key the web service uses lives in the env file; keep the stored copy equal to it.
  if (env.V36_BUILD_KEY) {
    world.transaction(() => {
      if (world.data.props.get('BUILD_KEY') !== env.V36_BUILD_KEY) world.data.props.set('BUILD_KEY', env.V36_BUILD_KEY);
    });
  }

  const prop = (key) => world.transaction(() => world.data.props.get(key) || '');
  const setProp = (key, value) => world.transaction(() => world.data.props.set(key, value));

  function doGet(params) {
    const out = world.get(params);
    deliverMails();
    return out;
  }

  function doPost(raw) {
    const out = world.postRaw(raw);
    deliverMails();
    return out;
  }

  /** 8:00: snapshot for the trend chart + reminder email (the old Apps Script trigger). */
  async function runMorningRoutine(now = new Date()) {
    const sent = world.transaction(() => {
      const result = world.gs.runDailyRoutine();
      world.data.props.set('VPS_LAST_MORNING', isoDay(now));
      return result;
    });
    status.lastMorningDay = isoDay(now);
    await deliverMails();
    return sent;
  }

  /** Nightly: an Excel copy of every tab by email, and a SQLite copy kept on the VPS (last 14). */
  async function runBackup(now = new Date()) {
    const day = isoDay(now);
    const backupDir = path.join(dataDir, 'backups');
    mkdirSync(backupDir, { recursive: true });
    const dbCopy = path.join(backupDir, `shop-${day}.sqlite`);
    rmSync(dbCopy, { force: true });
    storage.snapshotTo(dbCopy);
    const old = readdirSync(backupDir).filter((f) => /^shop-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort();
    for (const name of old.slice(0, Math.max(0, old.length - KEEP_DB_SNAPSHOTS))) rmSync(path.join(backupDir, name), { force: true });

    const { xlsx, machines, rows } = await world.transaction(() => {
      const count = (name) => Math.max(0, (world.data.sheets.get(name)?.getLastRow() || 1) - 1);
      return { xlsx: sheetsToXlsx(world.data.sheets), machines: count('May'), rows: count('SoTien') };
    });
    const bytes = await xlsx;
    const sent = await mailer.send({
      to: env.V36_BACKUP_EMAIL || env.V36_NOTIFY_EMAIL, subject: `🗄 Sao lưu Van36Store ${day.split('-').reverse().join('/')}`,
      text: `File Excel đính kèm là toàn bộ sổ (${machines} máy, ${rows} dòng tiền), các tab giống Google Sheet cũ.\n` +
        'Giữ email này. Nếu VPS hỏng, file này nạp lại được vào hệ thống mới.',
      attachments: [{ filename: `van36store-sao-luu-${day}.xlsx`, content: bytes }]
    });
    status.lastBackupOk = sent;
    if (sent) {
      // A catch-up copy made before 23:30 stands for last night, so tonight's copy still runs.
      const night = minutesOf(now) >= 23 * 60 + 30 ? day : dayBefore(now);
      setProp('VPS_LAST_BACKUP', night);
      status.lastBackupDay = night;
    }
    return { sent, dbCopy, bytes: bytes.length };
  }

  /**
   * Checks the clock every 30 s. The morning job runs once a day from 8:00 (also late, after a restart).
   * The backup runs from 23:30, or at once when a whole night was missed; it counts as done only once the
   * email has gone, and a failed send is retried every 30 minutes. A failing job never stops the service.
   */
  function startScheduler(clock = () => new Date()) {
    let busy = false;
    let nextBackupTry = 0;
    const tick = async () => {
      if (busy) return;
      busy = true;
      const now = clock();
      const today = isoDay(now);
      try {
        if (minutesOf(now) >= 8 * 60 && prop('VPS_LAST_MORNING') !== today) await runMorningRoutine(now);
      } catch (err) {
        console.error(`morning routine failed: ${err.message}`);
        try { setProp('VPS_LAST_MORNING', today); } catch { /* the database itself is failing; try tomorrow */ }
      }
      try {
        const last = prop('VPS_LAST_BACKUP');
        const missedNight = last && last < dayBefore(now);
        const due = (minutesOf(now) >= 23 * 60 + 30 && last !== today) || missedNight;
        if (due && now.getTime() >= nextBackupTry) {
          const { sent } = await runBackup(now);
          if (!sent) nextBackupTry = now.getTime() + BACKUP_RETRY_MS;
        }
      } catch (err) {
        console.error(`backup failed: ${err.message}`);
        nextBackupTry = now.getTime() + BACKUP_RETRY_MS;
      }
      await deliverMails();
      busy = false;
    };
    const timer = setInterval(() => { tick().catch((err) => { busy = false; console.error(`scheduler: ${err.message}`); }); }, 30_000);
    tick().catch((err) => { busy = false; console.error(`scheduler: ${err.message}`); });
    return () => clearInterval(timer);
  }

  function health() {
    let db = false;
    try { db = storage.ping(); } catch { db = false; }
    return { ok: db, db, smtp: mailer.configured, ...status };
  }

  return { world, storage, mailer, doGet, doPost, runMorningRoutine, runBackup, startScheduler, deliverMails, health };
}
