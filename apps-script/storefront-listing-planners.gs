/**
 * Pure planners for the storefront side of a machine: post / edit a listing, change its public
 * status, and work through a customer request. They only return rowOps; the May tab is not written.
 */
function readWholeNumber(value, label, min, max) {
  if (value === '' || value == null) return '';
  var number = Number(value);
  if (isNaN(number) || number < min || number > max || Math.round(number) !== number) {
    fail(label + ' phải là số từ ' + min + ' đến ' + max + '.');
  }
  return number;
}

/** The web price may sit above the expected price (bargaining room) but never under the floor. */
function checkListedPrice(price, floor, expected) {
  if (floor > 0 && price < floor) fail('Giá đăng ' + formatShortVnd(price) + ' thấp hơn giá sàn ' + formatShortVnd(floor) + '. Sửa giá sàn bằng "Hạ giá" trước.');
  if (expected > 0 && price < expected / 2) fail('Giá đăng ' + formatShortVnd(price) + ' thấp hơn nửa giá kỳ vọng, kiểm tra lại "tr" hay "k".');
  return price;
}

/** Post a machine in stock, or edit its listing. Posting again brings a hidden listing back. */
function planPostListing(data, ctx) {
  var machine = findMachine(ctx, data.ma_may, [STATUS.stock]);
  var existing = findListing(listingsOf(ctx), machine.ma_may);
  var photos = readPhotoIds(data.anh_ids);
  if (!photos.length) fail('Thêm ít nhất 1 ảnh thật của máy.');
  if (photos.length > MAX_PHOTOS) fail('Tối đa ' + MAX_PHOTOS + ' ảnh cho một máy.');
  var price = checkListedPrice(readMoney(data.gia_niem_yet, 'giá đăng', true), toNumberOrZero(machine.gia_san), toNumberOrZero(machine.gia_ky_vong));
  var newPrice = readMoney(data.gia_may_moi, 'giá máy mới', false);
  if (newPrice && newPrice <= price) fail('Giá máy mới phải cao hơn giá đăng. Để trống nếu không so sánh.');
  var title = cleanText(data.tieu_de, 80) || cleanText(machine.model, 80);
  if (!title) fail('Thiếu tên máy để đăng.');

  var values = {
    ma_may: machine.ma_may,
    trang_thai_dang: existing && existing.trang_thai_dang === LISTING_STATUS.held ? LISTING_STATUS.held : LISTING_STATUS.live,
    slug: (existing && existing.slug) || buildListingSlug(title, machine.ma_may),
    tieu_de: title,
    gia_niem_yet: price,
    gia_may_moi: newPrice || '',
    ngoai_hinh: readChoice(data.ngoai_hinh, splitList(ctx.config.thang_ngoai_hinh), 'ngoại hình'),
    pin_pct: readWholeNumber(data.pin_pct, 'Pin %', 1, 100),
    nguon_goc: cleanText(data.nguon_goc, 40),
    phu_kien: cleanText(data.phu_kien, 120),
    bao_hanh_thang: readWholeNumber(data.bao_hanh_thang, 'Số tháng bảo hành', 0, 36),
    mo_ta: cleanText(data.mo_ta, 600),
    anh_ids: photos.join(','),
    ngay_dang: existing && isValidDate(existing.ngay_dang) ? existing.ngay_dang : ctx.today
  };
  var plan = emptyPlan();
  plan.rowOps.push({ table: 'listings', key: machine.ma_may, values: values });
  return {
    plan: plan, slug: values.slug,
    message: (existing ? 'Đã cập nhật bài đăng ' : 'Đã đăng ') + machineLabel(machine) + ' giá ' + formatShortVnd(price) + '. Web cập nhật sau vài phút.'
  };
}

/** Owner switches a listing between Đang bán / Đang giữ / Ẩn. */
function planListingStatus(data, ctx) {
  var code = cleanText(data.ma_may, 20).toUpperCase();
  var listing = findListing(listingsOf(ctx), code);
  if (!listing) fail('Máy ' + (code || '(chưa chọn)') + ' chưa có bài đăng.');
  var status = readChoice(data.trang_thai_dang, [LISTING_STATUS.live, LISTING_STATUS.held, LISTING_STATUS.hidden], 'trạng thái bài đăng');
  if (status !== LISTING_STATUS.hidden) findMachine(ctx, code, [STATUS.stock]);
  var plan = emptyPlan();
  plan.rowOps.push({ table: 'listings', key: code, values: { trang_thai_dang: status } });
  return { plan: plan, message: 'Bài đăng ' + code + ': ' + status + '.' };
}

/**
 * Owner works a customer request: called / closed / cancelled, with an optional note.
 * "giu_may" also marks the machine as held on the website. Only the owner can do that,
 * so a junk request can never take a machine off the shelf.
 */
function planHandleRequest(data, ctx) {
  var code = cleanText(data.ma_yc, 30).toUpperCase();
  var request = requestsOf(ctx).filter(function (item) { return item.ma_yc === code; })[0];
  if (!request) fail('Không tìm thấy yêu cầu ' + (code || '(chưa chọn)') + '.');
  var status = readChoice(data.trang_thai, [REQUEST_STATUS.called, REQUEST_STATUS.closed, REQUEST_STATUS.cancelled], 'kết quả xử lý');
  var changes = { trang_thai: status };
  if (data.ghi_chu_shop != null && data.ghi_chu_shop !== '') changes.ghi_chu_shop = cleanText(data.ghi_chu_shop, 200);
  var plan = emptyPlan();
  plan.rowOps.push({ table: 'requests', key: code, values: changes });

  var held = false;
  var listing = findListing(listingsOf(ctx), request.ma_may);
  if (data.giu_may === true && status === REQUEST_STATUS.called) {
    if (!listing || listing.trang_thai_dang === LISTING_STATUS.hidden) fail('Máy của yêu cầu này không còn đăng bán.');
    findMachine(ctx, request.ma_may, [STATUS.stock]);
    plan.rowOps.push({ table: 'listings', key: request.ma_may, values: { trang_thai_dang: LISTING_STATUS.held } });
    held = true;
  }
  // Cancelling the request that held the machine puts it back on sale.
  if (status === REQUEST_STATUS.cancelled && listing && listing.trang_thai_dang === LISTING_STATUS.held && data.bo_giu === true) {
    plan.rowOps.push({ table: 'listings', key: request.ma_may, values: { trang_thai_dang: LISTING_STATUS.live } });
  }
  return { plan: plan, message: 'Yêu cầu ' + code + ': ' + status + (held ? ', web ghi "Đang giữ".' : '.') };
}

/**
 * "Hạ giá" on a listed machine moves the web price by the same step, so the bargaining room the
 * owner left above the expected price stays. It never drops under the new expected price by itself,
 * and it leaves alone a web price the owner had already set lower. An explicit web price wins.
 */
function listingRepriceOps(ctx, machine, newExpected, newFloor, requestedListed) {
  var listing = findListing(listingsOf(ctx), machine.ma_may);
  if (!listing) return [];
  var listed = toNumberOrZero(listing.gia_niem_yet);
  var oldExpected = toNumberOrZero(machine.gia_ky_vong);
  var target = listed;
  if (requestedListed !== '' && requestedListed != null) {
    target = checkListedPrice(readMoney(requestedListed, 'giá trên web', true), newFloor, newExpected);
  } else if (oldExpected > 0) {
    target = Math.max(listed + (newExpected - oldExpected), Math.min(listed, newExpected));
  }
  if (target === listed) return [];
  var values = { gia_niem_yet: target };
  // A "new price" anchor at or below the web price would read as a negative saving.
  if (toNumberOrZero(listing.gia_may_moi) && toNumberOrZero(listing.gia_may_moi) <= target) values.gia_may_moi = '';
  return [{ table: 'listings', key: machine.ma_may, values: values }];
}

/** A returned parcel goes back to stock but stays off the website until the owner checks and reposts it. */
function listingHideOps(ctx, machineCode) {
  var listing = findListing(listingsOf(ctx), machineCode);
  if (!listing || listing.trang_thai_dang === LISTING_STATUS.hidden) return [];
  return [{ table: 'listings', key: machineCode, values: { trang_thai_dang: LISTING_STATUS.hidden } }];
}
