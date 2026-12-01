/**
 * Pure: what the owner's page needs about the storefront. Which stock is on the website,
 * which customers are waiting for a call, and the two reminders that follow from them.
 * Customer names and phones only travel in this token-protected payload, never in the public catalog.
 */
var CLOSED_REQUEST_DAYS = 14;
var UNLISTED_AFTER_DAYS = 1;
var HOUR_MS = 3600000;
var MAX_SHOWN_REQUESTS = 60;

function buildStorefrontAdminPayload(state, today, now) {
  var listings = state.listings || [];
  var requests = state.requests || [];
  var openByMachine = {};
  requests.forEach(function (request) {
    var open = request.trang_thai === REQUEST_STATUS.fresh || request.trang_thai === REQUEST_STATUS.called;
    if (open && request.ma_may) openByMachine[request.ma_may] = (openByMachine[request.ma_may] || 0) + 1;
  });

  var stock = state.machines.filter(function (m) { return m.trang_thai === STATUS.stock; }).map(function (m) {
    var listing = findListing(listings, m.ma_may);
    var visible = Boolean(listing) && listing.trang_thai_dang !== LISTING_STATUS.hidden;
    return {
      ma_may: m.ma_may, model: m.model, gia_ky_vong: toNumberOrZero(m.gia_ky_vong),
      daysInStock: isValidDate(m.ngay_mua) ? Math.max(0, daysBetween(m.ngay_mua, today)) : 0,
      listed: visible,
      listing: listing ? {
        trang_thai_dang: listing.trang_thai_dang, slug: listing.slug, tieu_de: listing.tieu_de,
        gia_niem_yet: toNumberOrZero(listing.gia_niem_yet), gia_may_moi: toNumberOrZero(listing.gia_may_moi),
        ngoai_hinh: listing.ngoai_hinh, pin_pct: listing.pin_pct, nguon_goc: listing.nguon_goc, phu_kien: listing.phu_kien,
        bao_hanh_thang: listing.bao_hanh_thang, mo_ta: listing.mo_ta, anh_ids: readPhotoIds(listing.anh_ids),
        daysListed: isValidDate(listing.ngay_dang) ? Math.max(0, daysBetween(listing.ngay_dang, today)) : 0
      } : null,
      openRequests: openByMachine[m.ma_may] || 0
    };
  });

  var shownRequests = requests.filter(function (request) {
    if (request.trang_thai === REQUEST_STATUS.fresh || request.trang_thai === REQUEST_STATUS.called) return true;
    return isValidDate(request.thoi_gian) && daysBetween(request.thoi_gian, today) <= CLOSED_REQUEST_DAYS;
  }).map(function (request) {
    var waited = isValidDate(request.thoi_gian) ? Math.max(0, Math.floor((now.getTime() - request.thoi_gian.getTime()) / HOUR_MS)) : 0;
    return {
      ma_yc: request.ma_yc, ngay: formatIsoDate(request.thoi_gian), loai: request.loai, ma_may: request.ma_may,
      noi_dung: request.noi_dung, ten: request.ten, sdt: request.sdt, hinh_thuc: request.hinh_thuc,
      khu_vuc: request.khu_vuc, ghi_chu_khach: request.ghi_chu_khach, trang_thai: request.trang_thai,
      ghi_chu_shop: request.ghi_chu_shop, goi_kem: request.goi_kem || '', hoursWaiting: waited
    };
  }).reverse().slice(0, MAX_SHOWN_REQUESTS);

  return {
    stock: stock,
    requests: shownRequests,
    grades: splitList(state.config.thang_ngoai_hinh),
    webUrl: cleanText(state.config.web_url, 200),
    shopPhone: normalizePhone(state.config.sdt_shop)
  };
}

/** Extra lines for "Nên làm gì": a waiting customer is urgent, unlisted stock is a nudge. */
function buildStorefrontRecommendations(admin) {
  var recs = [];
  var fresh = admin.requests.filter(function (request) { return request.trang_thai === REQUEST_STATUS.fresh; });
  if (fresh.length) {
    var longest = Math.max.apply(null, fresh.map(function (request) { return request.hoursWaiting; }));
    recs.push({
      level: 'do', title: fresh.length + ' khách đặt trên web chưa gọi lại',
      detail: 'Lâu nhất đã chờ ' + longest + ' giờ. Mở "Máy & đơn" → "Khách đặt" để gọi và đánh dấu.'
    });
  }
  var unlisted = admin.stock.filter(function (item) { return !item.listed && item.daysInStock >= UNLISTED_AFTER_DAYS; });
  if (unlisted.length) {
    recs.push({
      level: 'vang', title: unlisted.length + ' máy tồn chưa đăng web',
      detail: unlisted.slice(0, 3).map(function (item) { return item.model + ' (' + item.ma_may + ', ' + item.daysInStock + ' ngày)'; }).join('; ') +
        '. Chụp ảnh và bấm "Đăng máy" để khách thấy.'
    });
  }
  return recs;
}
