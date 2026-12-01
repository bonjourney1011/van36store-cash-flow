// "Sửa thông tin máy": fix what was typed about a machine (name, group, IMEI, condition, dates, partner).
// Money is never edited here: a wrong amount is fixed with "Huỷ" in "Thao tác gần đây", then entered again.
export const editableEntry = (p, code) => (p.editable || []).find((m) => m.ma_may === code);

/** Current values of the machine, so the form opens filled in and only real changes are sent. */
export function editPrefill(p, code) {
  const m = editableEntry(p, code);
  if (!m) return { ma_may: code };
  const filled = { ma_may: code, trang_thai: m.trang_thai, model: m.model, nhom: m.nhom, imei5: m.imei5, tinh_trang: m.tinh_trang,
    ghi_chu: m.ghi_chu, ngay_mua: m.ngay_mua, doi_tac: m.doi_tac, ma_van_don: m.ma_van_don, han_tra: m.han_tra };
  return Object.fromEntries(Object.entries(filled).filter(([, v]) => v !== '' && v != null));
}

const picked = (v) => Boolean(v.ma_may);
const sold = (v) => picked(v) && v.trang_thai && v.trang_thai !== 'Tồn';

export const CORRECTION_SPECS = {
  sua_may: {
    title: 'Sửa thông tin máy', icon: '✏️', submit: 'Lưu thông tin',
    fields: [
      { name: 'ma_may', label: 'Máy', type: 'machine', required: true, reopen: (p, v) => editPrefill(p, v.ma_may),
        source: (p) => (p.editable || []).map((m) => ({ code: m.ma_may, title: m.model, sub: `${m.ma_may} · ${m.nhom} · ${m.trang_thai}` })) },
      { name: 'model', label: 'Tên máy', type: 'text', required: true, showIf: picked },
      { name: 'nhom', label: 'Nhóm máy', type: 'choice', showIf: picked,
        options: (p, v) => [...new Set([...(p.lists?.groups || []), ...(v?.nhom ? [v.nhom] : [])])] },
      { name: 'imei5', label: '5 số cuối IMEI / serial', type: 'text', showIf: picked },
      { name: 'tinh_trang', label: 'Tình trạng', type: 'text', placeholder: 'VD pin 86%, xước nhẹ', showIf: picked },
      { name: 'ngay_mua', label: 'Ngày mua', type: 'date', more: true, showIf: picked },
      { name: 'doi_tac', label: 'Đối tác (hãng ship / mối)', type: 'text', more: true, showIf: sold },
      { name: 'ma_van_don', label: 'Mã vận đơn', type: 'text', more: true, showIf: (v) => picked(v) && v.trang_thai === 'Đang gửi' },
      { name: 'han_tra', label: 'Hạn mối trả', type: 'date', future: true, more: true, showIf: (v) => picked(v) && v.trang_thai === 'Nợ mối' },
      { name: 'ghi_chu', label: 'Ghi chú', type: 'text', more: true, showIf: picked }
    ],
    hint: () => 'Nhập sai số tiền (giá mua, giá bán, tiền về…)? Vào "Máy & đơn" → "Thao tác gần đây" → Huỷ, rồi nhập lại cho đúng.'
  }
};
