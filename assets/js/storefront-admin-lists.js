// "Máy & đơn" tab, storefront side: customers waiting for a call, and each stock machine's web status.
// actions = { quick(action, data) -> Promise<result>, openAction(name, prefill), share(code) }.
// A customer request never changes the website by itself; only "Giữ máy" here does.
import { el, card, formatShort, formatDayMonth } from './dom-and-format-helpers.js';
import { storefrontEntry, listingPrefill } from './storefront-form-specs.js';

const OPEN = ['Mới', 'Đã gọi'];
const LATE_HOURS = 2;

/** Runs one quick action with every button of the item disabled, so a double tap sends once. */
function quickButton(text, run, cls = 'btn btn--ghost') {
  return el('button', {
    class: cls, type: 'button', text,
    onclick: async (event) => {
      const box = event.currentTarget.closest('.item__actions');
      box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await run(); } finally { box.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
    }
  });
}

function requestButtons(r, payload, actions) {
  if (!OPEN.includes(r.trang_thai)) return [];
  const entry = r.ma_may ? storefrontEntry(payload, r.ma_may) : null;
  const handle = (changes) => actions.quick('xu_ly_yeu_cau', { ma_yc: r.ma_yc, ...changes });
  const buttons = [el('a', { class: 'btn btn--ghost', href: `tel:${r.sdt}`, text: '📞 Gọi' })];
  if (r.trang_thai === 'Mới') buttons.push(quickButton('Đã gọi', () => handle({ trang_thai: 'Đã gọi' })));
  if (r.loai === 'Giữ máy' && entry?.listing?.trang_thai_dang === 'Đang bán') {
    buttons.push(quickButton('Giữ máy', () => handle({ trang_thai: 'Đã gọi', giu_may: true })));
  }
  buttons.push(quickButton(entry ? 'Chốt bán' : 'Xong', async () => {
    const result = await handle({ trang_thai: 'Chốt' });
    if (result.ok && entry) actions.openAction('ban', { ma_may: r.ma_may });
  }));
  buttons.push(quickButton('Huỷ', async () => {
    if (!window.confirm(`Huỷ yêu cầu của ${r.ten}?`)) return;
    // Only a request already called back can be the one that held the machine.
    const held = r.trang_thai === 'Đã gọi' && entry?.listing?.trang_thai_dang === 'Đang giữ';
    const others = (entry?.openRequests || 1) - 1;
    const ask = others > 0
      ? `Máy đang giữ, còn ${others} khách khác đang hỏi máy này. Chỉ mở bán lại nếu máy đang giữ cho ${r.ten}. Mở bán lại?`
      : 'Máy đang giữ cho khách. Mở bán lại trên web?';
    await handle({ trang_thai: 'Huỷ', bo_giu: held && window.confirm(ask) });
  }));
  return buttons;
}

function requestItem(r, payload, actions) {
  const entry = r.ma_may ? storefrontEntry(payload, r.ma_may) : null;
  const isFresh = r.trang_thai === 'Mới';
  const late = isFresh && r.hoursWaiting >= LATE_HOURS;
  const what = r.ma_may ? `${entry ? entry.model : 'Máy'} (${r.ma_may})` : r.noi_dung;
  return el('article', { class: `item${late ? ' item--alert' : ''}${OPEN.includes(r.trang_thai) ? '' : ' item--done'}` },
    el('div', { class: 'item__head' },
      el('div', {}, el('p', { class: 'item__name', text: `${r.loai} · ${what || ''}` }),
        el('span', { class: 'item__code', text: `${r.ten} · ${r.sdt}${r.hinh_thuc ? ` · ${r.hinh_thuc}` : ''}${r.khu_vuc ? ` · ${r.khu_vuc}` : ''}` })),
      el('span', { class: `chip${late ? ' chip--alert' : ''}`, text: isFresh ? (r.hoursWaiting ? `Chờ ${r.hoursWaiting} giờ` : 'Vừa gửi') : r.trang_thai })),
    el('div', { class: 'chips' },
      r.goi_kem ? el('span', { class: 'chip chip--warn', text: `Gói: ${r.goi_kem}` }) : null,
      el('span', { class: 'chip', text: `${r.ma_yc}${r.ngay ? ` · ${formatDayMonth(r.ngay)}` : ''}` })),
    r.ma_may && r.noi_dung && r.noi_dung !== entry?.model ? el('p', { class: 'item__advice', text: r.noi_dung }) : null,
    r.ghi_chu_khach ? el('p', { class: 'item__advice', text: `Khách ghi: ${r.ghi_chu_khach}` }) : null,
    r.ghi_chu_shop ? el('p', { class: 'item__advice', text: `Shop ghi: ${r.ghi_chu_shop}` }) : null,
    el('div', { class: 'item__actions' }, requestButtons(r, payload, actions)));
}

/** Card "Khách đặt"; null when the storefront is not installed on this Sheet. */
export function customerRequestsCard(payload, actions) {
  const store = payload.storefront;
  if (!store) return null;
  const fresh = store.requests.filter((r) => r.trang_thai === 'Mới').length;
  return card(`Khách đặt trên web · ${fresh} mới`,
    store.requests.length ? store.requests.map((r) => requestItem(r, payload, actions)) : el('p', { class: 'muted', text: 'Chưa có khách đặt.' }),
    el('p', { class: 'card__hint', text: 'Khách đặt không làm đổi gì trên web. Chỉ khi bấm "Giữ máy" web mới ghi "Đang giữ".' }));
}

/** Web status of one stock machine, under its cash-flow card. */
export function listingStrip(code, payload, actions) {
  if (!payload.storefront) return null;
  const entry = storefrontEntry(payload, code);
  const listing = entry?.listing;
  const edit = () => actions.openAction('dang_may', listingPrefill(payload, code));
  const setStatus = (status) => actions.quick('trang_thai_dang', { ma_may: code, trang_thai_dang: status });
  if (!listing || listing.trang_thai_dang === 'Ẩn') {
    return el('div', { class: 'web-strip' },
      el('span', { class: 'chip', text: listing ? 'Đang ẩn khỏi web' : 'Chưa lên web' }),
      el('div', { class: 'item__actions' },
        el('button', { class: 'btn btn--ghost', type: 'button', text: listing ? 'Sửa bài' : '📸 Đăng máy', onclick: edit }),
        listing ? quickButton('Đăng lại', () => setStatus('Đang bán')) : null));
  }
  const held = listing.trang_thai_dang === 'Đang giữ';
  return el('div', { class: 'web-strip' },
    el('div', { class: 'chips' },
      el('span', { class: `chip${held ? ' chip--warn' : ''}`, text: `Web: ${listing.trang_thai_dang} · ${formatShort(listing.gia_niem_yet)}` }),
      entry.openRequests ? el('span', { class: 'chip chip--alert', text: `${entry.openRequests} khách đang hỏi` }) : null),
    el('div', { class: 'item__actions' },
      el('button', { class: 'btn btn--ghost', type: 'button', text: 'Sửa bài', onclick: edit }),
      el('button', { class: 'btn btn--ghost', type: 'button', text: 'Chia sẻ', onclick: () => actions.share(code) }),
      held ? quickButton('Mở bán lại', () => setStatus('Đang bán'))
        : quickButton('Ẩn', async () => { if (window.confirm('Ẩn máy này khỏi web?')) await setStatus('Ẩn'); })));
}
