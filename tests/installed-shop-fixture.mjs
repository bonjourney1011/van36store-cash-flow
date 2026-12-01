// A shop with the cash book and storefront installed on in-memory Google services, one iPhone in stock.
import assert from 'node:assert/strict';
import { createAppsScriptWorld } from './apps-script-in-memory-services.mjs';

export const JPEG = '/9j/' + Buffer.from('fake jpeg bytes '.repeat(40)).toString('base64');

export function installedShop() {
  const w = createAppsScriptWorld();
  w.gs.setupSheets();
  const lines = w.gs.setupStorefront();
  const token = w.gs.rotateAccessToken_();
  const owner = (action, data, extra = {}) => w.post({ t: token, action, data, ...extra });
  assert.equal(owner('dau_ky', { tien_mat: 0, so_du_tk: 50000000 }).ok, true);
  const bought = owner('mua', { nhom: 'iPhone', model: 'iPhone 13 128GB', gia_mua: 12000000, gia_ky_vong: 14000000, gia_san: 13500000, imei5: '01234' });
  assert.equal(bought.ok, true, bought.error);
  return { w, owner, lines, buildKey: w.props.get('BUILD_KEY') };
}

/** Uploads one photo and posts machine M0001 at 14.5tr. */
export function postFirstMachine(owner) {
  const upload = owner('tai_anh', { ma_may: 'M0001', mime: 'image/jpeg', base64: JPEG });
  assert.equal(upload.ok, true, upload.error);
  const posted = owner('dang_may', { ma_may: 'M0001', anh_ids: [upload.id], gia_niem_yet: 14500000, ngoai_hinh: 'Đẹp', pin_pct: 89 });
  assert.equal(posted.ok, true, posted.error);
  return { upload, posted };
}

/** Same key the handler uses for the current fixed 10-minute window. */
export const burstKeyNow = () => 'public_request_burst_' + Math.floor(Date.now() / 600000);
