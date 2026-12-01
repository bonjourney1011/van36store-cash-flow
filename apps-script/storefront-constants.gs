/**
 * Storefront vocabulary: the public listing of a machine (tab DangBan) and customer requests (tab YeuCau).
 * The May tab is untouched: a listing points at a machine by ma_may. Add new headers only at the END.
 */
var LISTING_HEADERS = [
  'ma_may', 'trang_thai_dang', 'slug', 'tieu_de', 'gia_niem_yet', 'gia_may_moi', 'ngoai_hinh', 'pin_pct',
  'nguon_goc', 'phu_kien', 'bao_hanh_thang', 'mo_ta', 'anh_ids', 'ngay_dang', 'cap_nhat_luc'
];
// The only tab that holds customers' personal data.
var REQUEST_HEADERS = [
  'ma_yc', 'thoi_gian', 'loai', 'ma_may', 'noi_dung', 'ten', 'sdt', 'hinh_thuc', 'khu_vuc',
  'ghi_chu_khach', 'trang_thai', 'ghi_chu_shop', 'cap_nhat_luc', 'goi_kem'
];
// Typed by the owner straight into the Sheet. nhom "Gói kèm" = add-on sold with a machine
// (ap_dung lists machine groups); any other nhom = a row of the services price list (ap_dung = phone model).
var SERVICE_HEADERS = ['ma', 'nhom', 'ten', 'ap_dung', 'gia', 'thoi_gian', 'bao_hanh', 'dieu_kien', 'hien', 'thu_tu'];
var ADDON_GROUP = 'Gói kèm';
// Tab NhatKy: one row per cash-book action, with what it wrote and the machines as they were before,
// so a mistaken action can be undone with reversing rows (action-history-log.gs).
var ACTION_LOG_HEADERS = ['ma_tt', 'thoi_gian', 'thao_tac', 'tom_tat', 'ma_may', 'truoc', 'sau', 'trang_thai'];

/** Plans write to these tabs through rowOps: { table, key, values } (see table-row-repository.gs). */
var TABLES = {
  listings: { sheet: 'DangBan', headers: LISTING_HEADERS, key: 'ma_may' },
  requests: { sheet: 'YeuCau', headers: REQUEST_HEADERS, key: 'ma_yc' },
  services: { sheet: 'DichVu', headers: SERVICE_HEADERS, key: 'ma' },
  actions: { sheet: 'NhatKy', headers: ACTION_LOG_HEADERS, key: 'ma_tt' }
};

var LISTING_STATUS = { live: 'Đang bán', held: 'Đang giữ', hidden: 'Ẩn' };
var REQUEST_STATUS = { fresh: 'Mới', called: 'Đã gọi', closed: 'Chốt', cancelled: 'Huỷ' };
var REQUEST_TYPE = { hold: 'Giữ máy', tradeIn: 'Thu cũ', service: 'Đặt lịch' };
var PICKUP_OPTIONS = ['Đến shop', 'Ship'];
var SERVICE_PLACES = ['Tại shop', 'Tại nhà'];
// What the website shows; never the internal Vietnamese status text.
var PUBLIC_STATUS = { live: 'dang_ban', held: 'dang_giu', sold: 'da_ban' };

var MAX_PHOTOS = 8;
// A sold machine keeps its page this long, so links already sent to customers still open.
var SOLD_PAGE_DAYS = 60;
var MAX_REQUESTS_PER_PHONE_PER_DAY = 3;
// Honeypot and fill time come from the browser, so these caps are the real bound on junk rows.
var MAX_REQUESTS_PER_DAY = 30;
var MAX_OPEN_REQUESTS_PER_MACHINE = 5;
// Burst guard checked in the I/O layer before the Sheet is read.
var MAX_PUBLIC_REQUESTS_PER_10_MIN = 20;
var MAX_PUBLIC_BODY_CHARS = 4000;
var MAX_ADDONS_PER_REQUEST = 6;
var MIN_FILL_MS = 3000;
var DRIVE_ID_PATTERN = /^[A-Za-z0-9_-]{20,80}$/;

function listingsOf(ctx) {
  return (ctx && ctx.listings) || [];
}

function requestsOf(ctx) {
  return (ctx && ctx.requests) || [];
}

/** First row wins, upper/lower case ignored, so a stray duplicate row cannot disagree with the owner's view. */
function findListing(listings, machineCode) {
  var wanted = String(machineCode == null ? '' : machineCode).toUpperCase();
  return (listings || []).filter(function (item) { return String(item.ma_may).toUpperCase() === wanted; })[0] || null;
}

/** "id1, id2" (Sheet cell) or ['id1', 'id2'] (form) -> clean unique id list. */
function readPhotoIds(value) {
  var raw = Array.isArray(value) ? value : String(value == null ? '' : value).split(',');
  return raw.map(function (id) { return String(id).trim(); })
    .filter(function (id, index, all) { return DRIVE_ID_PATTERN.test(id) && all.indexOf(id) === index; });
}

/** "iPhone 13 128GB Xanh" + "M0012" -> "iphone-13-128gb-xanh-m0012". Stored once, never rebuilt. */
function buildListingSlug(title, machineCode) {
  var words = slugify(title).replace(/_/g, '-').slice(0, 60).replace(/-$/, '');
  return (words ? words + '-' : '') + String(machineCode).toLowerCase();
}

/** "0912 345 678", "+84912345678", "84912345678", 912345678 (Sheet dropped the 0) -> "0912345678"; else "". */
function normalizePhone(value) {
  var digits = String(value == null ? '' : value).replace(/[\s.\-()]/g, '');
  if (/^\+84\d{9}$/.test(digits)) digits = '0' + digits.slice(3);
  else if (/^84\d{9}$/.test(digits)) digits = '0' + digits.slice(2);
  else if (/^[3-9]\d{8}$/.test(digits)) digits = '0' + digits;
  return /^0\d{9}$/.test(digits) ? digits : '';
}
