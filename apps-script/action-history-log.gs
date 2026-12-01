/**
 * Pure: the action log (tab NhatKy) and "Huỷ thao tác". Every cash-book action is logged with the rows it
 * wrote and the machines as they were before. Undoing one never deletes anything: each cash row gets a
 * reversing row (same type and day, opposite amount, note "Huỷ TT…"), machines go back to their old values,
 * and a machine the action created becomes "Đã huỷ". An action cannot be undone once a later action
 * touched the same machine: undo the later one first.
 */
var LOGGED_ACTIONS = ['mua', 'chi_sua', 'ban', 'doi_may', 'tien_ve', 'hoan', 'ha_gia', 'bao_hanh', 'thu_chi', 'doi_chieu', 'sua_may'];
var ACTION_LOG_STATUS = { undone: 'Đã huỷ', undo: 'Là lệnh huỷ' };
var REVERSAL_NOTE_PREFIX = 'Huỷ TT';
var HISTORY_ROWS = 20;
var LEDGER_DATE_FIELDS = ['thoi_gian', 'ngay'];

function isReversalRow(row) {
  return String((row && row.ghi_chu) || '').indexOf(REVERSAL_NOTE_PREFIX) === 0;
}

function reviveDates(item, fields) {
  var copy = Object.assign({}, item);
  fields.forEach(function (field) { if (copy[field]) copy[field] = new Date(copy[field]); });
  return copy;
}

function machineSnapshot(machine) {
  var copy = {};
  MACHINE_HEADERS.forEach(function (field) { if (field !== 'cap_nhat_luc') copy[field] = machine[field] == null ? '' : machine[field]; });
  return copy;
}

/** The rowOp appending this action to NhatKy, or null (not a cash-book action, or no NhatKy tab yet). */
function buildActionLogOp(action, result, ctx) {
  if (LOGGED_ACTIONS.indexOf(action) === -1 || !Array.isArray(ctx.actions) || !result.plan) return null;
  var plan = result.plan;
  var touched = plan.updates.map(function (u) { return u.ma_may; });
  var created = plan.newMachines.map(function (m) { return m.ma_may; });
  var codes = touched.concat(created).filter(function (code, i, all) { return code && all.indexOf(code) === i; });
  var before = {
    machines: touched.map(function (code) { return machineSnapshot(ctx.machines.filter(function (m) { return m.ma_may === code; })[0] || {}); }),
    listings: (plan.rowOps || []).filter(function (op) { return op.table === 'listings'; }).map(function (op) {
      var row = findListing(listingsOf(ctx), op.key);
      var values = {};
      if (row) LISTING_HEADERS.forEach(function (f) { if (f !== 'cap_nhat_luc') values[f] = row[f] == null ? '' : row[f]; });
      return { key: op.key, values: row ? values : null };
    })
  };
  var after = { newMachines: created, ledgerRows: plan.ledgerRows };
  return {
    table: 'actions', key: null,
    values: {
      ma_tt: 'TT' + ctx.now.getTime().toString(36).toUpperCase(), thoi_gian: ctx.now, thao_tac: action,
      tom_tat: cleanText(result.message, 200), ma_may: codes.join(','),
      truoc: JSON.stringify(before), sau: JSON.stringify(after), trang_thai: ''
    }
  };
}

/** '' when the entry can be undone, else the reason (shown on the owner page). */
function undoBlocker(entry, entries) {
  if (!entry) return 'Không tìm thấy thao tác này.';
  if (entry.trang_thai === ACTION_LOG_STATUS.undone) return 'Đã huỷ rồi.';
  if (entry.trang_thai === ACTION_LOG_STATUS.undo || LOGGED_ACTIONS.indexOf(entry.thao_tac) === -1) return 'Thao tác này không huỷ được.';
  var mine = String(entry.ma_may || '').split(',').filter(Boolean);
  var index = entries.indexOf(entry);
  var later = entries.slice(index + 1).filter(function (other) {
    return other.trang_thai !== ACTION_LOG_STATUS.undone && other.trang_thai !== ACTION_LOG_STATUS.undo &&
      String(other.ma_may || '').split(',').some(function (code) { return mine.indexOf(code) !== -1; });
  });
  if (later.length) return 'Máy này có thao tác sau ("' + later[later.length - 1].tom_tat + '"). Huỷ thao tác sau trước.';
  return '';
}

function planUndoAction(data, ctx) {
  var entries = Array.isArray(ctx.actions) ? ctx.actions : [];
  var code = cleanText(data.ma_tt, 30).toUpperCase();
  var entry = entries.filter(function (item) { return String(item.ma_tt).toUpperCase() === code; })[0];
  var blocker = undoBlocker(entry, entries);
  if (blocker) fail(blocker);
  var before = JSON.parse(entry.truoc || '{}');
  var after = JSON.parse(entry.sau || '{}');
  var plan = emptyPlan();
  (after.ledgerRows || []).forEach(function (raw) {
    var row = reviveDates(raw, LEDGER_DATE_FIELDS);
    // Same type and day as the mistaken row, opposite amount: every total (cash, month by type) nets to zero.
    plan.ledgerRows.push(ledgerRow(ctx, row.ngay, row.loai, -toNumberOrZero(row.so_tien), row.ma_may, row.doi_tac,
      'Huỷ ' + entry.ma_tt + ': ' + (row.ghi_chu || row.loai)));
  });
  (before.machines || []).forEach(function (raw) {
    plan.updates.push({ ma_may: raw.ma_may, changes: reviveDates(raw, MACHINE_DATE_FIELDS) });
  });
  (after.newMachines || []).forEach(function (machineCode) {
    var machine = ctx.machines.filter(function (m) { return m.ma_may === machineCode; })[0];
    if (machine) plan.updates.push({ ma_may: machineCode, changes: { trang_thai: STATUS.cancelled, ghi_chu: cleanText(('Huỷ ' + entry.ma_tt + '. ' + (machine.ghi_chu || '')).trim(), 200) } });
  });
  (before.listings || []).forEach(function (item) {
    if (item.values) plan.rowOps.push({ table: 'listings', key: item.key, values: reviveDates(item.values, ['ngay_dang']) });
  });
  plan.rowOps.push({ table: 'actions', key: entry.ma_tt, values: { trang_thai: ACTION_LOG_STATUS.undone } });
  plan.rowOps.push({ table: 'actions', key: null, values: {
    ma_tt: 'TT' + ctx.now.getTime().toString(36).toUpperCase(), thoi_gian: ctx.now, thao_tac: 'huy_thao_tac',
    tom_tat: cleanText('Huỷ ' + entry.ma_tt + ': ' + entry.tom_tat, 200), ma_may: entry.ma_may, truoc: '', sau: '', trang_thai: ACTION_LOG_STATUS.undo
  } });
  return { plan: plan, message: 'Đã huỷ: ' + entry.tom_tat };
}

/** Latest actions for the owner page, newest first, each with whether it can still be undone. */
function buildActionHistory(entries) {
  var list = Array.isArray(entries) ? entries : [];
  return list.slice(-HISTORY_ROWS).reverse().map(function (entry) {
    var blocker = undoBlocker(entry, list);
    return {
      ma_tt: entry.ma_tt, thoi_gian: isValidDate(entry.thoi_gian) ? entry.thoi_gian.toISOString() : '', thao_tac: entry.thao_tac,
      tom_tat: entry.tom_tat, trang_thai: entry.trang_thai, canUndo: !blocker, reason: blocker
    };
  });
}
