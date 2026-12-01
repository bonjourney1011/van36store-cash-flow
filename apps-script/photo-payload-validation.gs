/**
 * Pure: checks one machine photo sent by the owner's page before it is stored on Drive.
 * The page shrinks photos to 1600px JPEG first, so a real photo is about 200-600 KB.
 */
// About 2 MB of image as base64.
var MAX_PHOTO_BASE64_CHARS = 2800000;
var MIN_PHOTO_BASE64_CHARS = 200;
// base64 of the magic bytes: JPEG FF D8 FF, PNG 89 50 4E 47, WebP "RIFF".
var PHOTO_MAGIC = { 'image/jpeg': '/9j/', 'image/png': 'iVBORw0KGgo', 'image/webp': 'UklGR' };
var PHOTO_EXTENSION = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** data = { ma_may, mime, base64 } -> { machineCode, mime, base64, extension }. Throws a user error otherwise. */
function readPhotoPayload(data) {
  var payload = data && typeof data === 'object' ? data : {};
  var code = cleanText(payload.ma_may, 20).toUpperCase();
  if (!/^M\d{4,}$/.test(code)) fail('Chọn máy trước khi tải ảnh.');
  var base64 = typeof payload.base64 === 'string' ? payload.base64.replace(/^data:[^,]*,/, '') : '';
  if (!base64) fail('Chưa có ảnh.');
  if (base64.length > MAX_PHOTO_BASE64_CHARS + 100000) fail('Ảnh quá lớn. Chọn lại ảnh hoặc chụp lại nhé.');
  base64 = base64.replace(/\s/g, '');
  if (base64.length > MAX_PHOTO_BASE64_CHARS) fail('Ảnh quá lớn. Chọn lại ảnh hoặc chụp lại nhé.');
  if (base64.length < MIN_PHOTO_BASE64_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) fail('Ảnh không đọc được, chọn lại nhé.');
  var mime = String(payload.mime || 'image/jpeg').toLowerCase();
  if (!PHOTO_MAGIC[mime]) fail('Ảnh cần là JPG, PNG hoặc WebP.');
  if (base64.indexOf(PHOTO_MAGIC[mime]) !== 0) fail('Tệp này không phải ảnh JPG, PNG hoặc WebP.');
  return { machineCode: code, mime: mime, base64: base64, extension: PHOTO_EXTENSION[mime] };
}

/** "M0012-20261201-101530-a1b2.jpg": machine code first so the Drive folder sorts by machine. */
function buildPhotoFileName(machineCode, now, suffix, extension) {
  var stamp = now.getFullYear() + pad(now.getMonth() + 1, 2) + pad(now.getDate(), 2) + '-' +
    pad(now.getHours(), 2) + pad(now.getMinutes(), 2) + pad(now.getSeconds(), 2);
  return machineCode + '-' + stamp + '-' + String(suffix).replace(/[^a-z0-9]/gi, '').slice(0, 6) + '.' + extension;
}
