/**
 * Reads and writes the storefront tabs DangBan / YeuCau / DichVu. The write rules live in the pure
 * table-row-merge-planner.gs; this file only moves rows in and out of the Sheet.
 */
function storefrontSheet_(tableName) {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABLES[tableName].sheet);
}

/** null when the tab does not exist yet (setupStorefront not run): the cash book keeps working without it. */
function readTable_(tableName) {
  var table = TABLES[tableName];
  var sheet = storefrontSheet_(tableName);
  if (!sheet) return null;
  var rows = readRows_(sheet, table.headers.length).map(function (row, index) {
    var item = rowToObject_(table.headers, row);
    item._row = index + 2;
    return item;
  });
  return normalizeTableRows(tableName, rows);
}

/** {} before setupStorefront; then { listings, requests, services }. */
function readStorefrontState_() {
  var listings = readTable_('listings');
  var requests = readTable_('requests');
  if (!listings || !requests) return {};
  // actions stays null until setup has created NhatKy: then nothing is logged and nothing can be undone.
  return { listings: listings, requests: requests, services: readTable_('services') || [], actions: readTable_('actions') };
}

/** Call inside the script lock: rows are re-read here so row numbers are current. */
function applyRowOps_(ops, now) {
  ops.forEach(function (op) {
    if (!TABLES[op.table]) throw new Error('Bảng không hợp lệ: ' + op.table);
  });
  Object.keys(TABLES).forEach(function (tableName) {
    var mine = ops.filter(function (op) { return op.table === tableName; });
    if (!mine.length) return;
    var headers = TABLES[tableName].headers;
    var sheet = storefrontSheet_(tableName);
    if (!sheet) throw new Error('Thiếu tab ' + TABLES[tableName].sheet + '. Chạy setupStorefront() trước.');
    var plan = planTableWrites(tableName, readTable_(tableName), mine, now);
    plan.writes.forEach(function (write) {
      sheet.getRange(write.row, 1, 1, headers.length).setValues([objectToRow_(headers, write.item)]);
    });
    appendObjects_(sheet, headers, plan.appends);
  });
}
