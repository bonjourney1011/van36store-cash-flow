/**
 * Pure: "Sửa thông tin máy" fixes what was typed about a machine without moving money: name, group, IMEI,
 * condition, note, purchase day, partner, tracking number, due date. Money fields (purchase price, sale
 * price, deposit...) are tied to cash rows: a wrong amount is fixed by "Huỷ thao tác" and entering it again.
 */
var EDITABLE_MACHINE_TEXT = { model: 80, imei5: 20, tinh_trang: 120, ghi_chu: 200, doi_tac: 60, ma_van_don: 40 };

function sameValue(a, b) {
  if (isValidDate(a) || isValidDate(b)) return isValidDate(a) && isValidDate(b) && daysBetween(a, b) === 0;
  return String(a == null ? '' : a) === String(b == null ? '' : b);
}

function planEditMachine(data, ctx) {
  var machine = findMachine(ctx, data.ma_may, [STATUS.stock, STATUS.shipping, STATUS.credit, STATUS.done]);
  var changes = {};
  Object.keys(EDITABLE_MACHINE_TEXT).forEach(function (field) {
    if (data[field] === undefined) return;
    var value = cleanText(data[field], EDITABLE_MACHINE_TEXT[field]);
    if (field === 'model' && !value) fail('Tên máy không được để trống.');
    if (!sameValue(value, machine[field])) changes[field] = value;
  });
  if (data.nhom !== undefined) {
    var group = readChoice(data.nhom, splitList(ctx.config.nhom_may).concat(machine.nhom ? [machine.nhom] : []), 'nhóm máy');
    if (!sameValue(group, machine.nhom)) changes.nhom = group;
  }
  if (data.ngay_mua) {
    var bought = readEventDate(data.ngay_mua, ctx);
    requireNotAfter(bought, machine.ngay_ban, 'ngày bán');
    if (!sameValue(bought, machine.ngay_mua)) changes.ngay_mua = bought;
  }
  if (data.han_tra) {
    var due = parseIsoDate(data.han_tra);
    if (!due) fail('Hạn trả không hợp lệ.');
    if (!sameValue(due, machine.han_tra)) changes.han_tra = due;
  }
  var fields = Object.keys(changes);
  if (!fields.length) fail('Chưa đổi gì so với thông tin cũ.');
  var plan = emptyPlan();
  plan.updates.push({ ma_may: machine.ma_may, changes: changes });
  return { plan: plan, message: 'Đã sửa ' + machineLabel(machine) + ': ' + fields.join(', ') + '.' };
}

/** A purchase day after the sale would make the holding days negative. */
function requireNotAfter(date, later, what) {
  if (isValidDate(later) && daysBetween(date, later) < 0) fail('Ngày không được sau ' + what + ' (' + formatDayMonth(later) + ').');
}

/** Machines the owner may still correct: all open ones, and sold ones from the last 60 days. */
function buildEditableMachines(machines, today) {
  return machines.filter(function (m) {
    if (m.trang_thai === STATUS.cancelled) return false;
    if (m.trang_thai !== STATUS.done) return true;
    return isValidDate(m.ngay_tien_ve) && daysBetween(m.ngay_tien_ve, today) <= SOLD_PICKER_DAYS;
  }).map(function (m) {
    return {
      ma_may: m.ma_may, nhom: m.nhom, model: m.model, imei5: m.imei5 == null ? '' : String(m.imei5), tinh_trang: m.tinh_trang,
      ghi_chu: m.ghi_chu, doi_tac: m.doi_tac, ma_van_don: m.ma_van_don == null ? '' : String(m.ma_van_don), trang_thai: m.trang_thai,
      ngay_mua: formatIsoDate(m.ngay_mua), han_tra: formatIsoDate(m.han_tra)
    };
  }).reverse();
}
