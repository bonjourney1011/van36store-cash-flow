/**
 * Run once (Sheet menu "Dòng tiền → Cài web bán hàng"): adds the DangBan / YeuCau / DichVu tabs, the private
 * photo folder, the build key for the VPS and any missing Config rows. Safe to run again: nothing is overwritten.
 */
var LISTING_TEXT_FIELDS = ['ma_may', 'trang_thai_dang', 'slug', 'tieu_de', 'ngoai_hinh', 'nguon_goc', 'phu_kien', 'mo_ta', 'anh_ids'];
var REQUEST_TEXT_FIELDS = ['ma_yc', 'loai', 'ma_may', 'noi_dung', 'ten', 'sdt', 'hinh_thuc', 'khu_vuc', 'ghi_chu_khach',
  'trang_thai', 'ghi_chu_shop', 'goi_kem'];
/**
 * Confirmed by the shop on 28/11/2026. Other add-ons and the services price list are typed in by the owner.
 * A function, not a top-level var: Apps Script loads files in order, and ADDON_GROUP lives in another file.
 */
function starterServiceRows_() {
  return [
    ['pin-tron-doi', ADDON_GROUP, 'Bảo hành pin trọn đời', 'iPhone', 2000000, '', '',
      'Thay pin miễn phí mỗi khi pin dưới 80%, không giới hạn số lần. Pin còn nguyên tem niêm phong. Chỉ áp cho người mua máy tại shop.', 'Có', 1]
  ];
}

function setupStorefront() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  createListingsSheet_(spreadsheet);
  createRequestsSheet_(spreadsheet);
  createServicesSheet_(spreadsheet);
  createSheetWithHeader_(spreadsheet, TABLES.actions.sheet, ACTION_LOG_HEADERS);
  appendMissingConfigRows_(spreadsheet);
  getPhotoFolder_(true);
  if (!PropertiesService.getScriptProperties().getProperty(BUILD_KEY_PROPERTY)) rotateBuildKey_();
  return verifyInstall();
}

function setValidation_(sheet, headers, field, options) {
  var rule = SpreadsheetApp.newDataValidation().requireValueInList(options, true).setAllowInvalid(false).build();
  sheet.getRange(2, headers.indexOf(field) + 1, sheet.getMaxRows() - 1, 1).setDataValidation(rule);
}

function createListingsSheet_(spreadsheet) {
  var sheet = createSheetWithHeader_(spreadsheet, TABLES.listings.sheet, LISTING_HEADERS);
  if (!sheet) return;
  setColumnFormat_(sheet, LISTING_HEADERS, LISTING_TEXT_FIELDS, '@');
  setColumnFormat_(sheet, LISTING_HEADERS, ['gia_niem_yet', 'gia_may_moi'], '#,##0');
  setColumnFormat_(sheet, LISTING_HEADERS, ['ngay_dang'], 'dd/MM/yyyy');
  setColumnFormat_(sheet, LISTING_HEADERS, ['cap_nhat_luc'], 'dd/MM/yyyy HH:mm');
  setValidation_(sheet, LISTING_HEADERS, 'trang_thai_dang', [LISTING_STATUS.live, LISTING_STATUS.held, LISTING_STATUS.hidden]);
  sheet.getRange(1, 1).setNote('Mỗi máy một dòng. Trang quản lý ghi tab này khi bấm "Đăng máy". Giá vốn không bao giờ nằm ở đây.');
  sheet.getRange(1, LISTING_HEADERS.indexOf('slug') + 1).setNote('Đuôi link trang máy. Đừng sửa: link đã gửi khách sẽ hỏng.');
  sheet.setFrozenColumns(1);
}

function createRequestsSheet_(spreadsheet) {
  var sheet = createSheetWithHeader_(spreadsheet, TABLES.requests.sheet, REQUEST_HEADERS);
  if (!sheet) return;
  setColumnFormat_(sheet, REQUEST_HEADERS, REQUEST_TEXT_FIELDS, '@');
  setColumnFormat_(sheet, REQUEST_HEADERS, ['thoi_gian', 'cap_nhat_luc'], 'dd/MM/yyyy HH:mm');
  setValidation_(sheet, REQUEST_HEADERS, 'trang_thai',
    [REQUEST_STATUS.fresh, REQUEST_STATUS.called, REQUEST_STATUS.closed, REQUEST_STATUS.cancelled]);
  sheet.getRange(1, 1).setNote('Yêu cầu khách gửi từ web. Tab duy nhất có tên và số điện thoại khách: không chia sẻ tab này.');
  sheet.setFrozenColumns(1);
}

function createServicesSheet_(spreadsheet) {
  var sheet = createSheetWithHeader_(spreadsheet, TABLES.services.sheet, SERVICE_HEADERS);
  if (!sheet) return;
  setColumnFormat_(sheet, SERVICE_HEADERS, ['ma', 'nhom', 'ten', 'ap_dung', 'thoi_gian', 'bao_hanh', 'dieu_kien', 'hien'], '@');
  setColumnFormat_(sheet, SERVICE_HEADERS, ['gia'], '#,##0');
  var starter = starterServiceRows_();
  sheet.getRange(2, 1, starter.length, SERVICE_HEADERS.length).setValues(starter);
  sheet.getRange(1, SERVICE_HEADERS.indexOf('nhom') + 1).setNote(
    '"' + ADDON_GROUP + '" = gói bán kèm máy, hiện ở trang máy. Nhóm khác (Thay pin, Thay màn...) = một tab trong bảng giá dịch vụ.');
  sheet.getRange(1, SERVICE_HEADERS.indexOf('ap_dung') + 1).setNote(
    'Gói kèm: nhóm máy được mua gói, cách nhau dấu phẩy (iPhone, Laptop). Bỏ trống = mọi máy. Dịch vụ: dòng máy, VD iPhone 12.');
  sheet.getRange(1, SERVICE_HEADERS.indexOf('ma') + 1).setNote('Mã gói kèm, không dấu, VD pin-tron-doi. Đừng đổi khi đã có khách chọn.');
  sheet.getRange(1, SERVICE_HEADERS.indexOf('hien') + 1).setNote('"Không" để ẩn khỏi web mà không xoá dòng.');
  sheet.setColumnWidth(SERVICE_HEADERS.indexOf('dieu_kien') + 1, 420);
}

/** Older Config tabs miss keys added later (thang_ngoai_hinh, web_url): add them with their notes. */
function appendMissingConfigRows_(spreadsheet) {
  var sheet = spreadsheet.getSheetByName(SHEET_NAMES.config);
  if (!sheet) return;
  var present = {};
  readRows_(sheet, 1).forEach(function (row) { present[String(row[0]).trim()] = true; });
  var missing = Object.keys(CONFIG_DEFAULTS).filter(function (key) { return !present[key]; });
  if (!missing.length) return;
  var start = sheet.getLastRow() + 1;
  sheet.getRange(start, 2, missing.length, 1).setNumberFormat('@STRING@');
  sheet.getRange(start, 1, missing.length, 3).setValues(missing.map(function (key) {
    return [key, CONFIG_DEFAULTS[key], CONFIG_NOTES[key] || ''];
  }));
}

/** Returns lines "✅ ..." / "❌ ..."; every ❌ says what to do. */
function verifyInstall() {
  var lines = [];
  var check = function (ok, good, bad) { lines.push((ok ? '✅ ' : '❌ ') + (ok ? good : bad)); };
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLES).forEach(function (name) {
    var table = TABLES[name];
    var sheet = spreadsheet.getSheetByName(table.sheet);
    var header = sheet ? sheet.getRange(1, 1, 1, table.headers.length).getValues()[0].join('|') : '';
    check(header === table.headers.join('|'), 'Tab ' + table.sheet + ' đúng cột.',
      'Tab ' + table.sheet + (sheet ? ' sai tiêu đề cột: sửa lại dòng 1 theo code.' : ' chưa có: chạy "Cài web bán hàng".'));
  });
  var props = PropertiesService.getScriptProperties();
  check(Boolean(props.getProperty(TOKEN_PROPERTY)), 'Đã có link riêng của chủ shop.', 'Chưa tạo link riêng: chạy lệnh tao-link.');
  check(Boolean(props.getProperty(BUILD_KEY_PROPERTY)), 'Đã có khoá cho VPS.', 'Chưa có khoá cho VPS: chạy "Cài web bán hàng".');
  check(Boolean(getPhotoFolder_(false)), 'Thư mục ảnh máy trên Drive mở được.', 'Không mở được thư mục ảnh: chạy "Cài web bán hàng".');
  var config = readConfig();
  check(/^https:\/\//.test(config.web_url), 'web_url = ' + config.web_url, 'Config web_url chưa đúng, VD https://van36store.com/');
  check(Boolean(config.site_url), 'site_url đã điền.', 'Config site_url trống: link trong email sẽ thiếu.');
  var services = readTable_('services') || [];
  var extras = buildPublicServices(services);
  lines.push('ℹ️ Web đang có ' + extras.addons.length + ' gói kèm và ' + extras.services.length + ' nhóm dịch vụ.');
  console.log(lines.join('\n'));
  return lines;
}

function setupStorefrontFromMenu() {
  SpreadsheetApp.getUi().alert('Cài web bán hàng', setupStorefront().join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

function verifyInstallFromMenu() {
  SpreadsheetApp.getUi().alert('Kiểm tra cài đặt', verifyInstall().join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

function rotateBuildKeyFromMenu() {
  rotateBuildKey_();
  showBuildKey();
}

/** Shows the key once in a dialog; it goes into the VPS env file, never into a repo or chat. */
function showBuildKey() {
  var key = PropertiesService.getScriptProperties().getProperty(BUILD_KEY_PROPERTY) || rotateBuildKey_();
  var html = HtmlService.createHtmlOutput(
    '<p style="font:14px sans-serif">Dán khoá này vào file cấu hình trên VPS (biến V36_BUILD_KEY). Không gửi qua chat hay đưa lên GitHub.</p>' +
    '<textarea readonly style="width:100%;height:70px;font:13px monospace" onclick="this.select()">' + escapeHtml_(key) + '</textarea>'
  ).setWidth(460).setHeight(180);
  SpreadsheetApp.getUi().showModalDialog(html, 'Khoá cho VPS');
}
