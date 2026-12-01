// A copy of the shop database to open in DBeaver (or any SQLite viewer) on the owner's computer.
// The live file is never opened from outside: a consistent snapshot is taken (VACUUM INTO), secrets and
// internal tables are removed from the copy, and each tab becomes a plain table (May, SoTien, Config...)
// with one SQL column per column of the old Sheet, dates as Vietnam time text. The copy is for reading only.
import { DatabaseSync } from 'node:sqlite';

const SECRET_PROPS = /TOKEN|KEY|PASS|SECRET/i;
const quoteId = (name) => `"${String(name).replace(/"/g, '""')}"`;
const tableName = (sheet) => String(sheet).replace(/[^\w]/g, '_');
// Storage tables of the live service: not useful to read, and they only confuse a database browser.
const INTERNAL_TABLES = ['sheet_rows', 'sheets', 'cache', 'outbox', 'files', 'folders'];

export function writeViewingCopy(storage, file) {
  storage.snapshotTo(file);
  const db = new DatabaseSync(file);
  try {
    db.exec('BEGIN');
    for (const { key } of db.prepare('SELECT key FROM props').all()) {
      if (SECRET_PROPS.test(key)) db.prepare('DELETE FROM props WHERE key = ?').run(key);
    }
    const headers = db.prepare("SELECT sheet, cells FROM sheet_rows WHERE row = 1").all();
    for (const { sheet, cells } of headers) {
      const columns = JSON.parse(cells).map((header, i) => {
        const name = String(header || `cot_${i + 1}`).trim() || `cot_${i + 1}`;
        // Dates are stored as UTC ISO; shown here in Vietnam time (UTC+7, no daylight saving).
        return `coalesce(strftime('%Y-%m-%d %H:%M:%S', json_extract(cells, '$[${i}].$d'), '+7 hours'), json_extract(cells, '$[${i}]')) AS ${quoteId(name)}`;
      });
      db.exec(`CREATE TABLE ${quoteId(tableName(sheet))} AS SELECT row AS dong, ${columns.join(', ')} ` +
        `FROM sheet_rows WHERE sheet = '${String(sheet).replace(/'/g, "''")}' AND row > 1 ORDER BY row`);
    }
    for (const table of INTERNAL_TABLES) db.exec(`DROP TABLE IF EXISTS ${quoteId(table)}`);
    db.exec('COMMIT');
    db.exec('VACUUM');
    return headers.map((h) => tableName(h.sheet));
  } finally {
    db.close();
  }
}
