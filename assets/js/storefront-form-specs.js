// "Đăng máy": put a machine in stock on van36store.com, or edit its listing. 5 required fields:
// machine, web name (prefilled), photos, web price (prefilled), look. Picking a machine reopens the form filled from its listing,
// or from the expected price for a first post.
import { formatShort } from './dom-and-format-helpers.js';

export const storefrontEntry = (p, code) => (p.storefront?.stock || []).find((s) => s.ma_may === code);

/** 14500000 -> "14,5": money fields read a small bare number as millions. */
const millions = (amount) => (amount > 0 ? String(Math.round(amount / 1e4) / 100).replace('.', ',') : undefined);
const textOf = (value) => (value === '' || value == null ? undefined : String(value));

/** Prefill for the "Đăng máy" form of one machine. Pure: tested in tests/admin-page-pure-helpers.test.mjs. */
export function listingPrefill(p, code) {
  const entry = storefrontEntry(p, code);
  const listing = entry?.listing;
  // First post: the name in the cash book is often shorthand ("15prm 512 full"), so it is put in the
  // web-name field to be rewritten, not published as is.
  if (!listing) return Object.fromEntries(Object.entries({ ma_may: code, tieu_de: textOf(entry?.model), gia_niem_yet: millions(entry?.gia_ky_vong) }).filter(([, v]) => v !== undefined));
  const prefill = {
    ma_may: code, anh_ids: listing.anh_ids?.length ? [...listing.anh_ids] : undefined,
    gia_niem_yet: millions(listing.gia_niem_yet), gia_may_moi: millions(listing.gia_may_moi),
    ngoai_hinh: textOf(listing.ngoai_hinh), tieu_de: textOf(listing.tieu_de), pin_pct: textOf(listing.pin_pct),
    bao_hanh_thang: textOf(listing.bao_hanh_thang), phu_kien: textOf(listing.phu_kien),
    nguon_goc: textOf(listing.nguon_goc), mo_ta: textOf(listing.mo_ta)
  };
  return Object.fromEntries(Object.entries(prefill).filter(([, value]) => value !== undefined));
}

const listingPicks = (p) => (p.storefront?.stock || []).map((s) => ({
  code: s.ma_may, title: s.model,
  sub: `${s.ma_may} · ${s.listing ? `${s.listing.trang_thai_dang} ${formatShort(s.listing.gia_niem_yet)}` : 'chưa đăng'} · ${s.daysInStock} ngày`
}));

const picked = (v) => Boolean(v.ma_may);

export const STOREFRONT_SPECS = {
  dang_may: {
    title: 'Đăng máy lên web', icon: '📸', submit: 'Lưu bài đăng', share: true,
    fields: [
      { name: 'ma_may', label: 'Máy', type: 'machine', required: true, source: listingPicks, reopen: (p, v) => listingPrefill(p, v.ma_may) },
      { name: 'tieu_de', label: 'Tên hiện trên web', type: 'text', required: true, placeholder: 'VD iPhone 15 Pro Max 512GB', showIf: picked,
        hint: 'Khách đọc tên này. Viết đầy đủ, không viết tắt kiểu "15prm".' },
      { name: 'anh_ids', label: 'Ảnh thật của máy (ảnh đầu là bìa)', type: 'photos', required: true, showIf: picked },
      { name: 'gia_niem_yet', label: 'Giá đăng trên web', type: 'money', required: true, showIf: picked },
      { name: 'gia_may_moi', label: 'Giá máy mới để so (không bắt buộc)', type: 'money', showIf: picked,
        hint: 'Để trống thì web không hiện dòng so giá với máy mới.' },
      { name: 'ngoai_hinh', label: 'Ngoại hình', type: 'choice', required: true, options: (p) => p.storefront?.grades || [], showIf: picked },
      { name: 'pin_pct', label: 'Pin (%)', type: 'text', inputmode: 'numeric', placeholder: 'VD 89', more: true, showIf: picked },
      { name: 'bao_hanh_thang', label: 'Bảo hành (tháng)', type: 'text', inputmode: 'numeric', placeholder: 'VD 6', more: true, showIf: picked },
      { name: 'phu_kien', label: 'Phụ kiện kèm', type: 'text', placeholder: 'VD cáp sạc, ốp lưng', more: true, showIf: picked },
      { name: 'nguon_goc', label: 'Nguồn gốc', type: 'text', placeholder: 'VD VN/A, bản quốc tế', more: true, showIf: picked },
      { name: 'mo_ta', label: 'Mô tả thêm', type: 'text', placeholder: 'VD máy zin, chưa sửa', more: true, showIf: picked }
    ],
    hint: (p, v) => {
      const stock = p.dashboard.stockList.find((s) => s.ma_may === v.ma_may);
      if (!stock) return 'Chọn máy, chụp vài ảnh thật, điền giá. Web cập nhật sau vài phút.';
      const parts = [];
      if (stock.gia_ky_vong) parts.push(`Kỳ vọng ${formatShort(stock.gia_ky_vong)}`);
      if (stock.gia_san) parts.push(`sàn ${formatShort(stock.gia_san)}`);
      const base = parts.length ? `${parts.join(' · ')}. ` : '';
      return `${base}Giá đăng nên cao hơn kỳ vọng một chút để chừa phần khách trả giá, không được dưới giá sàn.`;
    }
  }
};
