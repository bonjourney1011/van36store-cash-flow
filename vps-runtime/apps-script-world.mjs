// Runs the project's real .gs files in Node with the Google services they call (Sheets, Properties, Cache,
// Lock, Drive, Mail...) provided here. Tests use it in memory; the VPS uses it over SQLite (one transaction
// per call). Only the calls the project makes exist.
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import { emulatedSpreadsheet, sheetRows } from './sheet-emulation.mjs';

process.env.TZ = 'Asia/Ho_Chi_Minh';
const GS_DIR = new URL('../apps-script/', import.meta.url);

/** Default storage: everything stays in memory for the life of the process (tests). */
export function memoryStorage() {
  const bytes = new Map();
  return {
    persistsMail: false,
    begin() {},
    commit() {},
    rollback() {},
    writeFileBytes: (id, data) => bytes.set(id, Buffer.from(data)),
    readFileBytes: (id) => bytes.get(id) || null
  };
}

function folderObject(data, storage, id, name, trashed = false) {
  return {
    id, name, trashed, getId: () => id, isTrashed() { return this.trashed; },
    createFile(blob) {
      const fileId = 'D' + randomUUID().replace(/-/g, '');
      storage.writeFileBytes(fileId, blob.getBytes());
      data.files.set(fileId, { parent: id, name: blob.name, mime: blob.mime, updated: new Date().toISOString() });
      return { getId: () => fileId };
    }
  };
}

export function createAppsScriptWorld({ storage = memoryStorage() } = {}) {
  // Maps are filled in place by storage.load(), so references handed out here stay valid.
  // cache entries: key -> { value, expires (ms) }. Part of the data, so a rolled-back call also undoes its
  // cache writes (e.g. the "already saved" replay record) and every process sees the same counters.
  const data = { sheets: new Map(), props: new Map(), folders: new Map(), files: new Map(), cache: new Map() };
  const mails = [];
  data.makeFolder = (id, name, trashed) => folderObject(data, storage, id, name, trashed);
  const spreadsheet = emulatedSpreadsheet(data.sheets);
  const blob = (bytes, mime, name) => ({ bytes, mime, name, getContentType: () => mime, getBytes: () => bytes });

  const globals = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      flush() {},
      newDataValidation: () => ({ requireValueInList() { return this; }, setAllowInvalid() { return this; }, build: () => ({}) })
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (data.props.has(k) ? data.props.get(k) : null), setProperty: (k, v) => data.props.set(k, String(v)) }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => { const e = data.cache.get(k); return e && e.expires > Date.now() ? e.value : null; },
        // Apps Script keeps an entry 10 minutes unless told otherwise (max 6 hours).
        put: (k, v, seconds = 600) => data.cache.set(k, { value: String(v), expires: Date.now() + Math.min(Number(seconds) || 600, 21600) * 1000 }),
        remove: (k) => data.cache.delete(k)
      })
    },
    // One call at a time in this process: the lock is always free.
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      getUuid: () => randomUUID(),
      base64Decode: (text) => Buffer.from(text, 'base64'),
      base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
      newBlob: blob
    },
    DriveApp: {
      createFolder(name) {
        const folder = data.makeFolder('F' + randomUUID().replace(/-/g, ''), name, false);
        data.folders.set(folder.id, folder);
        return folder;
      },
      getFolderById(id) { if (!data.folders.has(id)) throw new Error('no folder'); return data.folders.get(id); },
      getFileById(id) {
        const file = data.files.get(id);
        if (!file) throw new Error('no file');
        const parents = data.folders.has(file.parent) ? [data.folders.get(file.parent)] : [];
        return {
          getParents: () => ({ hasNext: () => parents.length > 0, next: () => parents.shift() }),
          getBlob: () => blob(storage.readFileBytes(id) || Buffer.alloc(0), file.mime, file.name),
          getLastUpdated: () => new Date(file.updated)
        };
      }
    },
    MailApp: { sendEmail: (mail) => mails.push(mail) },
    Session: { getEffectiveUser: () => ({ getEmail: () => process.env.V36_NOTIFY_EMAIL || '' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) }
  };

  const gs = vm.createContext(globals);
  for (const file of readdirSync(GS_DIR).filter((name) => name.endsWith('.gs')).sort()) {
    vm.runInContext(readFileSync(new URL(file, GS_DIR), 'utf8'), gs, { filename: file });
  }
  // The .gs entry points catch every error and answer JSON. Record that it happened, so the caller can
  // throw the whole call's writes away instead of keeping half of them.
  let failed = false;
  const respond = gs.respondJson_;
  gs.respondJson_ = (handler) => respond(() => {
    try { return handler(); } catch (err) { failed = true; throw err; }
  });

  let depth = 0;
  /**
   * Runs fn as one unit: lock + load, run, then commit (or roll back if it failed). Returns fn's result.
   * Emails queued by fn are kept only if the data is: in the outbox table (SQLite) or in `mails` (memory).
   */
  function transaction(fn) {
    if (depth > 0) return fn();
    depth += 1;
    storage.begin(data);
    failed = false;
    const sentBefore = mails.length;
    try {
      const result = fn();
      if (failed) {
        storage.rollback(data);
        mails.length = sentBefore;
      } else {
        storage.commit(data, mails.slice(sentBefore));
        if (storage.persistsMail) mails.length = sentBefore;
      }
      return result;
    } catch (err) {
      storage.rollback(data);
      mails.length = sentBefore;
      throw err;
    } finally {
      depth -= 1;
    }
  }

  const call = (output) => JSON.parse(output.text);
  return {
    gs, data, mails, transaction,
    cache: { get: (k) => globals.CacheService.getScriptCache().get(k) ?? undefined, set: (k, v) => data.cache.set(k, { value: String(v), expires: Date.now() + 600000 }) },
    sheets: data.sheets, props: data.props, files: data.files, folders: data.folders,
    get: (params) => transaction(() => call(gs.doGet({ parameter: params }))),
    postRaw: (raw) => transaction(() => call(gs.doPost({ postData: { contents: raw } }))),
    post: (body) => transaction(() => call(gs.doPost({ postData: { contents: JSON.stringify(body) } }))),
    rows: (name) => sheetRows(data.sheets.get(name))
  };
}
