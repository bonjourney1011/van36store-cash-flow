/**
 * Pure: decides how a plan's rowOps land on one storefront tab (see TABLES in storefront-constants.gs).
 * - key present and found (first row wins, upper/lower case ignored): the row is merged and rewritten in place;
 * - key null (a new customer request) or not found: a new row is appended;
 * - several ops on the same key in one plan merge into one write.
 * Every written row gets cap_nhat_luc = now. Returns { writes: [{ row, item }], appends: [item] }.
 */
function planTableWrites(tableName, existingRows, ops, now) {
  var table = TABLES[tableName];
  if (!table) throw new Error('Bảng không hợp lệ: ' + tableName);
  var keyField = table.key;
  var byKey = {};
  var writes = [];
  var appends = [];

  function findExisting(key) {
    return (existingRows || []).filter(function (row) {
      return String(row[keyField] == null ? '' : row[keyField]).toUpperCase() === key;
    })[0];
  }

  (ops || []).forEach(function (op) {
    if (op.table !== tableName) return;
    var key = op.key == null || op.key === '' ? '' : String(op.key).toUpperCase();
    var item = key ? byKey[key] : null;
    if (!item && key) {
      var existing = findExisting(key);
      if (existing) {
        item = Object.assign({}, existing);
        writes.push({ row: existing._row, item: item });
        byKey[key] = item;
      }
    }
    if (!item) {
      item = {};
      if (key) {
        item[keyField] = key;
        byKey[key] = item;
      }
      appends.push(item);
    }
    Object.assign(item, op.values, { cap_nhat_luc: now });
  });
  return { writes: writes, appends: appends };
}

/**
 * Cleans rows read from a storefront tab: codes upper case, phone back to "0912345678" even after the Sheet
 * turned it into a number, and a repeated key dropped (the first row is the one the owner sees and edits).
 */
function normalizeTableRows(tableName, rows) {
  var keyField = TABLES[tableName].key;
  var seen = {};
  return (rows || []).filter(function (row) {
    // Price-list rows typed by the owner may leave "ma" blank; only add-ons need it (checked when built).
    if (tableName === 'services') return Boolean(cleanText(row.nhom, 40) || cleanText(row.ten, 80));
    if (row.ma_may != null && row.ma_may !== '') row.ma_may = String(row.ma_may).toUpperCase();
    if (tableName === 'requests') {
      row.ma_yc = String(row.ma_yc).toUpperCase();
      row.sdt = normalizePhone(row.sdt) || cleanText(row.sdt, 20);
    }
    var key = String(row[keyField] == null ? '' : row[keyField]).trim().toUpperCase();
    if (!key || seen[key]) return false;
    seen[key] = true;
    return true;
  });
}
