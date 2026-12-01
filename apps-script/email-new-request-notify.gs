/**
 * Emails the owner as soon as a customer sends a request from the website.
 * Plain text, no token or link with a secret: the owner opens his usual page to call back.
 */
function buildRequestNotifySubject(row) {
  return '🛎 ' + row.loai + (row.ma_may ? ' ' + row.ma_may : '') + ' · ' + row.ten + ' ' + row.sdt;
}

function buildRequestNotifyText(row, config) {
  var place = row.loai === REQUEST_TYPE.service ? 'Nơi làm' : 'Nhận máy';
  var lines = [
    'Mã yêu cầu: ' + row.ma_yc,
    'Khách: ' + row.ten + ' · ' + row.sdt,
    row.ma_may ? 'Máy: ' + row.ma_may + (row.noi_dung && row.loai === REQUEST_TYPE.hold ? ' ' + row.noi_dung : '') : '',
    row.loai !== REQUEST_TYPE.hold && row.noi_dung ? 'Nội dung: ' + row.noi_dung : '',
    row.hinh_thuc ? place + ': ' + row.hinh_thuc + (row.khu_vuc ? ' (' + row.khu_vuc + ')' : '') : '',
    row.goi_kem ? 'Gói kèm: ' + row.goi_kem : '',
    row.ghi_chu_khach ? 'Khách ghi: ' + row.ghi_chu_khach : '',
    '',
    'Gọi lại cho khách, rồi đánh dấu ở trang quản lý → Máy & đơn → Khách đặt.',
    'Web chưa đổi gì: chỉ khi anh bấm "Giữ máy" thì web mới ghi "Đang giữ".'
  ];
  if (config && config.site_url) lines.push('', 'Mở trang: ' + String(config.site_url).replace(/#.*$/, ''));
  return lines.filter(function (line, index) { return line !== '' || index >= 7; }).join('\n');
}

/** Never throws: a failed email must not undo a request that is already saved. */
function notifyNewRequest_(row, config) {
  try {
    var to = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL') || Session.getEffectiveUser().getEmail();
    if (!to) return;
    MailApp.sendEmail({ to: to, subject: buildRequestNotifySubject(row), body: buildRequestNotifyText(row, config) });
  } catch (err) {
    console.error('Request email failed', err);
  }
}
