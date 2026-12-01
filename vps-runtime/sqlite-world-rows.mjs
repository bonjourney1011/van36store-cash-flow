// Moves the shop between SQLite rows and the in-memory maps the emulated Google services use.
// Called only inside an open BEGIN IMMEDIATE transaction (see sqlite-world-storage.mjs).

/** Fills data in place from the database. Returns a snapshot used to write back only what changed. */
export function loadRows(db, data, { decodeCells, encodeCells, EmulatedSheet, now }) {
  for (const map of [data.sheets, data.props, data.folders, data.files, data.cache]) map.clear();
  const snapshot = { sheets: new Map(), props: new Map(), folders: new Map(), files: new Set(), cache: new Map() };
  const rowsBySheet = new Map();
  for (const { sheet, row, cells } of db.prepare('SELECT sheet, row, cells FROM sheet_rows ORDER BY sheet, row').all()) {
    if (!rowsBySheet.has(sheet)) rowsBySheet.set(sheet, []);
    rowsBySheet.get(sheet)[row - 1] = decodeCells(cells);
  }
  for (const { name, max_rows: maxRows } of db.prepare('SELECT name, max_rows FROM sheets ORDER BY position').all()) {
    const cells = Array.from(rowsBySheet.get(name) || [], (row) => row || []);
    data.sheets.set(name, new EmulatedSheet(name, cells, maxRows));
    snapshot.sheets.set(name, JSON.stringify([maxRows, cells.map(encodeCells)]));
  }
  for (const { key, value } of db.prepare('SELECT key, value FROM props').all()) {
    data.props.set(key, value);
    snapshot.props.set(key, value);
  }
  for (const { key, value, expires } of db.prepare('SELECT key, value, expires FROM cache WHERE expires > ?').all(now)) {
    data.cache.set(key, { value, expires });
    snapshot.cache.set(key, `${value}|${expires}`);
  }
  for (const { id, name, trashed } of db.prepare('SELECT id, name, trashed FROM folders').all()) {
    data.folders.set(id, data.makeFolder(id, name, Boolean(trashed)));
    snapshot.folders.set(id, `${name}|${trashed}`);
  }
  for (const { id, parent, name, mime, updated } of db.prepare('SELECT id, parent, name, mime, updated FROM files').all()) {
    data.files.set(id, { parent, name, mime, updated });
    snapshot.files.add(id);
  }
  return snapshot;
}

const upsert = (db, sql, ...args) => db.prepare(sql).run(...args);

export function writeChanges(db, data, loaded, mails, { encodeCells, now }) {
  for (const gone of [...loaded.sheets.keys()].filter((name) => !data.sheets.has(name))) {
    db.prepare('DELETE FROM sheets WHERE name = ?').run(gone);
    db.prepare('DELETE FROM sheet_rows WHERE sheet = ?').run(gone);
  }
  [...data.sheets.keys()].forEach((name, position) => {
    const sheet = data.sheets.get(name);
    const encoded = sheet.cells.map(encodeCells);
    if (loaded.sheets.get(name) === JSON.stringify([sheet.maxRows, encoded])) return;
    upsert(db, 'INSERT INTO sheets (name, position, max_rows) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET position = excluded.position, max_rows = excluded.max_rows',
      name, position, sheet.maxRows);
    db.prepare('DELETE FROM sheet_rows WHERE sheet = ?').run(name);
    const insert = db.prepare('INSERT INTO sheet_rows (sheet, row, cells) VALUES (?, ?, ?)');
    encoded.forEach((cells, index) => { if (cells !== '[]') insert.run(name, index + 1, cells); });
  });
  for (const [key, value] of data.props) {
    if (loaded.props.get(key) !== value) upsert(db, 'INSERT INTO props (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  }
  for (const key of loaded.props.keys()) if (!data.props.has(key)) db.prepare('DELETE FROM props WHERE key = ?').run(key);
  for (const [key, { value, expires }] of data.cache) {
    if (expires > now && loaded.cache.get(key) !== `${value}|${expires}`) {
      upsert(db, 'INSERT INTO cache (key, value, expires) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires = excluded.expires', key, value, expires);
    }
  }
  for (const key of loaded.cache.keys()) if (!data.cache.has(key)) db.prepare('DELETE FROM cache WHERE key = ?').run(key);
  db.prepare('DELETE FROM cache WHERE expires <= ?').run(now);
  for (const [id, folder] of data.folders) {
    if (loaded.folders.get(id) !== `${folder.name}|${Number(folder.trashed)}`) {
      upsert(db, 'INSERT INTO folders (id, name, trashed) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, trashed = excluded.trashed',
        id, folder.name, Number(folder.trashed));
    }
  }
  for (const [id, file] of data.files) {
    if (!loaded.files.has(id)) db.prepare('INSERT INTO files (id, parent, name, mime, updated) VALUES (?, ?, ?, ?, ?)').run(id, file.parent, file.name, file.mime, file.updated);
  }
  // Emails become durable with the data that caused them: a crash or a Gmail outage only delays them.
  for (const mail of mails) db.prepare('INSERT INTO outbox (mail, created) VALUES (?, ?)').run(JSON.stringify(mail), now);
}
