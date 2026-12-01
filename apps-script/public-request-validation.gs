/**
 * Pure: checks a request typed by a customer on the public website and plans one YeuCau row.
 * It is a callback request, not an order: nothing here changes a machine or what the website shows.
 * ctx = { machines, listings, requests, services, now, today, newRequestCode }.
 */
var SPAM_REPLY = 'Chưa gửi được. Bạn thử lại hoặc nhắn Messenger cho shop nhé.';

function isSpamPayload(data) {
  return Boolean(data.website) || typeof data.fillMs !== 'number' || !(data.fillMs >= MIN_FILL_MS);
}

/** Cheap checks before the Sheet is read. Returns { ok: false, error } or null when the request may go on. */
function quickRejectPublicRequest(data) {
  var payload = data && typeof data === 'object' ? data : {};
  if (isSpamPayload(payload)) return { ok: false, error: SPAM_REPLY };
  if (!normalizePhone(payload.sdt)) return { ok: false, error: 'Số điện thoại chưa đúng. Nhập 10 số, ví dụ 0912345678.' };
  return null;
}

/** Skips any code already in YeuCau (e.g. the stored counter was reset), so two requests never share a code. */
function nextFreeRequestSequence(requests, now, lastSequence) {
  var used = {};
  (requests || []).forEach(function (item) { used[String(item.ma_yc).toUpperCase()] = true; });
  var sequence = lastSequence + 1;
  while (used[buildRequestCode(now, sequence)]) sequence += 1;
  return sequence;
}

function isSameDay(a, b) {
  return isValidDate(a) && isValidDate(b) && daysBetween(a, b) === 0;
}

function findPublicListing(ctx, machineCode) {
  var code = cleanText(machineCode, 20).toUpperCase();
  var listing = findListing(listingsOf(ctx), code);
  var machine = ctx.machines.filter(function (item) { return item.ma_may === code; })[0];
  // Same test as the website: no photo, price or slug means the machine is not public, whatever its code.
  var onSale = listing && machine && machine.trang_thai === STATUS.stock && publicMachineItem(machine, listing, ctx.today);
  return onSale ? listing : null;
}

/**
 * Add-on ids picked on the machine page -> "Bảo hành pin trọn đời 2tr; ..." for the owner.
 * An id that does not apply to this machine's group is refused, so the price shown always matches the Sheet.
 */
function readPickedAddons(value, machine, ctx) {
  var ids = (Array.isArray(value) ? value : []).map(function (id) { return cleanText(id, 60); }).filter(Boolean);
  if (!ids.length) return '';
  if (ids.length > MAX_ADDONS_PER_REQUEST) fail('Chọn tối đa ' + MAX_ADDONS_PER_REQUEST + ' gói kèm.');
  var allowed = addonsForGroup(buildPublicServices(ctx.services).addons, groupKey(machine.nhom));
  var picked = [];
  ids.forEach(function (id) {
    var addon = allowed.filter(function (item) { return item.id === id; })[0];
    if (!addon) fail('Gói kèm vừa thay đổi. Bạn tải lại trang rồi chọn lại giúp shop nhé.');
    if (picked.indexOf(addon) === -1) picked.push(addon);
  });
  return picked.map(function (addon) { return addon.name + ' ' + formatShortVnd(addon.price); }).join('; ');
}

function buildPublicRequestRow(data, ctx) {
  var type = readChoice(data.loai, [REQUEST_TYPE.hold, REQUEST_TYPE.tradeIn, REQUEST_TYPE.service], 'loại yêu cầu');
  var name = cleanText(data.ten, 60);
  if (name.length < 2) fail('Bạn cho shop xin tên để tiện xưng hô nhé.');
  var phone = normalizePhone(data.sdt);
  if (!phone) fail('Số điện thoại chưa đúng. Nhập 10 số, ví dụ 0912345678.');

  var today = requestsOf(ctx).filter(function (item) { return isSameDay(item.thoi_gian, ctx.now); });
  var sentToday = today.filter(function (item) { return normalizePhone(item.sdt) === phone; });
  var row = {
    ma_yc: ctx.newRequestCode, thoi_gian: ctx.now, loai: type, ma_may: '', noi_dung: '', ten: name, sdt: phone,
    hinh_thuc: '', khu_vuc: cleanText(data.khu_vuc, 80), ghi_chu_khach: cleanText(data.ghi_chu_khach, 300),
    trang_thai: REQUEST_STATUS.fresh, ghi_chu_shop: '', goi_kem: ''
  };

  if (type === REQUEST_TYPE.hold) {
    var listing = findPublicListing(ctx, data.ma_may);
    if (!listing) fail('Máy này vừa bán hoặc đã ngừng đăng. Bạn xem máy khác giúp shop nhé.');
    row.ma_may = listing.ma_may;
    row.noi_dung = cleanText(listing.tieu_de, 80);
    row.hinh_thuc = readChoice(data.hinh_thuc, PICKUP_OPTIONS, 'cách nhận máy');
    var machine = ctx.machines.filter(function (item) { return item.ma_may === listing.ma_may; })[0];
    row.goi_kem = readPickedAddons(data.goi_kem, machine, ctx);
  } else if (type === REQUEST_TYPE.service) {
    row.noi_dung = cleanText(data.noi_dung, 300);
    if (row.noi_dung.length < 3) fail('Bạn ghi giúp tên máy và việc cần làm, ví dụ "iPhone 12, thay pin".');
    row.hinh_thuc = readChoice(data.hinh_thuc, SERVICE_PLACES, 'nơi làm');
  } else {
    row.noi_dung = cleanText(data.noi_dung, 300);
    if (row.noi_dung.length < 5) fail('Bạn ghi giúp tên máy cũ và tình trạng (pin, màn, vỏ).');
    var wanted = data.ma_may ? findPublicListing(ctx, data.ma_may) : null;
    if (wanted) row.ma_may = wanted.ma_may;
  }

  // Pressing "Gửi" twice, or coming back to the same machine, must not create a second row.
  var same = sentToday.filter(function (item) {
    return item.loai === type && item.ma_may === row.ma_may && item.trang_thai === REQUEST_STATUS.fresh &&
      (type === REQUEST_TYPE.hold || item.noi_dung === row.noi_dung);
  })[0];
  if (same) return { duplicateOf: same.ma_yc };
  if (sentToday.length >= MAX_REQUESTS_PER_PHONE_PER_DAY) fail('Số này đã gửi ' + MAX_REQUESTS_PER_PHONE_PER_DAY + ' yêu cầu hôm nay. Shop sẽ gọi lại sớm.');
  if (today.length >= MAX_REQUESTS_PER_DAY) fail('Hôm nay shop đã nhận nhiều yêu cầu. Bạn nhắn Messenger hoặc gọi shop giúp nhé.');
  var openOnMachine = requestsOf(ctx).filter(function (item) {
    return row.ma_may && item.ma_may === row.ma_may && item.trang_thai === REQUEST_STATUS.fresh;
  });
  if (type === REQUEST_TYPE.hold && openOnMachine.length >= MAX_OPEN_REQUESTS_PER_MACHINE) fail('Máy này đang có nhiều người đặt. Bạn nhắn Messenger để shop xếp lượt nhé.');
  return { row: row };
}

/**
 * Returns { ok, code, message, plan? }. A spam-looking payload gets a vague error and writes nothing.
 * plan is absent when the same request already exists (the customer just sees its code again).
 */
function planPublicRequest(data, ctx) {
  var payload = data && typeof data === 'object' ? data : {};
  if (!ctx.newRequestCode) throw new Error('planPublicRequest needs ctx.newRequestCode');
  if (isSpamPayload(payload)) return { ok: false, error: SPAM_REPLY };
  try {
    var result = buildPublicRequestRow(payload, ctx);
    var message = 'Shop đã nhận yêu cầu và sẽ gọi lại cho bạn trong giờ mở cửa.';
    if (result.duplicateOf) return { ok: true, code: result.duplicateOf, message: message };
    var plan = emptyPlan();
    plan.rowOps.push({ table: 'requests', key: null, values: result.row });
    return { ok: true, code: result.row.ma_yc, message: message, plan: plan };
  } catch (err) {
    if (err && err.userError) return { ok: false, error: err.userError };
    throw err;
  }
}

/** "YC2811-007": day + month + a counter that never repeats (kept in Script Properties). */
function buildRequestCode(now, sequence) {
  return 'YC' + pad(now.getDate(), 2) + pad(now.getMonth() + 1, 2) + '-' + pad(sequence, 3);
}
