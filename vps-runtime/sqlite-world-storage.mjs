// Keeps the emulated spreadsheet, script properties, cache, Drive file list and outgoing emails in one SQLite
// file (photo bytes on disk). A call = BEGIN IMMEDIATE, load everything, run, write back what changed, COMMIT.
// The write lock is held from the load to the commit, so another process (the CLI) can never slip a write in
// between and have it overwritten. Calls are synchronous, so the lock lasts milliseconds.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import path from 'node:path';
import { EmulatedSheet } from './sheet-emulation.mjs';
import { loadRows, writeChanges } from './sqlite-world-rows.mjs';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS sheets (name TEXT PRIMARY KEY, position INTEGER NOT NULL, max_rows INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sheet_rows (sheet TEXT NOT NULL, row INTEGER NOT NULL, cells TEXT NOT NULL, PRIMARY KEY (sheet, row));
  CREATE TABLE IF NOT EXISTS props (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, trashed INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, parent TEXT NOT NULL, name TEXT, mime TEXT, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, mail TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    next_try INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
`;
const FILE_ID = /^D[0-9a-f]{32}$/;

const isDate = (value) => Object.prototype.toString.call(value) === '[object Date]';

/** Dates become {"$d": iso} so they come back as Date objects, like Sheets returns them. */
export function encodeCells(cells) {
  return JSON.stringify((cells || []).map((v) => (isDate(v) ? (isNaN(v.getTime()) ? '' : { $d: v.toISOString() }) : v ?? '')));
}

export function decodeCells(text) {
  return JSON.parse(text).map((v) => (v && typeof v === 'object' && typeof v.$d === 'string' ? new Date(v.$d) : v));
}

export function sqliteStorage(dbFile, photoDir, { busyTimeoutMs = 10000 } = {}) {
  mkdirSync(path.dirname(dbFile), { recursive: true });
  mkdirSync(photoDir, { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = ${Number(busyTimeoutMs)};`);
  db.exec(SCHEMA);
  let loaded = null;
  let open = false;

  const photoPath = (id) => {
    if (!FILE_ID.test(id)) throw new Error('bad file id');
    return path.join(photoDir, id);
  };

  return {
    db,
    persistsMail: true,
    /** Takes the write lock, then loads the whole shop into data (in place). */
    begin(data) {
      db.exec('BEGIN IMMEDIATE');
      open = true;
      try {
        loaded = loadRows(db, data, { decodeCells, encodeCells, EmulatedSheet, now: Date.now() });
      } catch (err) {
        this.rollback();
        throw err;
      }
    },
    /** Writes what changed plus the emails queued by this call, then releases the lock. */
    commit(data, mails = []) {
      try {
        writeChanges(db, data, loaded, mails, { encodeCells, now: Date.now() });
        db.exec('COMMIT');
        open = false;
      } catch (err) {
        this.rollback();
        throw err;
      }
    },
    rollback() {
      if (!open) return;
      open = false;
      try { db.exec('ROLLBACK'); } catch (err) { console.error(`rollback failed: ${err.message}`); }
    },
    writeFileBytes(id, bytes) {
      const target = photoPath(id);
      writeFileSync(target + '.tmp', Buffer.from(bytes), { flush: true });
      renameSync(target + '.tmp', target);
    },
    readFileBytes(id) {
      const target = photoPath(id);
      return existsSync(target) ? readFileSync(target) : null;
    },
    /** Emails waiting to go out (committed by earlier calls). */
    dueMails(now = Date.now(), limit = 20) {
      return db.prepare('SELECT id, mail, attempts FROM outbox WHERE next_try <= ? ORDER BY id LIMIT ?').all(now, limit)
        .map((row) => ({ id: row.id, attempts: row.attempts, mail: JSON.parse(row.mail) }));
    },
    markMailSent(id) { db.prepare('DELETE FROM outbox WHERE id = ?').run(id); },
    /** Retry later (2, 4, 8 … minutes, at most 1 hour); give up after 30 tries (about a day). */
    markMailFailed(id, attempts, now = Date.now()) {
      if (attempts + 1 >= 30) return db.prepare('DELETE FROM outbox WHERE id = ?').run(id);
      const wait = Math.min(60, 2 ** (attempts + 1)) * 60_000;
      return db.prepare('UPDATE outbox SET attempts = ?, next_try = ? WHERE id = ?').run(attempts + 1, now + wait, id);
    },
    ping() { return db.prepare('SELECT 1 AS ok').get().ok === 1; },
    /** A consistent copy of the whole database (VACUUM INTO), for the nightly backup. */
    snapshotTo(file) { db.prepare('VACUUM INTO ?').run(file); },
    close() { db.close(); }
  };
}
