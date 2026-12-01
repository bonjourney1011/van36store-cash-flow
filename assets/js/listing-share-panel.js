// After "Đăng máy" (or "Chia sẻ" on a listed machine): the Facebook post and the page link, one tap to copy.
import { el, card, copyText } from './dom-and-format-helpers.js';
import { buildFacebookCaption, listingUrl } from './facebook-caption-builder.js';
import { storefrontEntry } from './storefront-form-specs.js';

function copyButton(label, text, toast) {
  return el('button', {
    class: 'btn btn--ghost', type: 'button', text: label,
    onclick: async () => toast(await copyText(text) ? 'Đã sao chép.' : 'Không sao chép được, giữ tay vào chữ để copy.', false)
  });
}

/** Returns null when the machine has no listing (e.g. it was just sold). */
export function renderSharePanel(payload, code, { toast, onClose }) {
  const entry = storefrontEntry(payload, code);
  if (!entry?.listing) return null;
  const shop = { webUrl: payload.storefront.webUrl, shopPhone: payload.storefront.shopPhone };
  const caption = buildFacebookCaption(entry, shop);
  const link = listingUrl(shop.webUrl, entry.listing.slug);
  return card(null,
    el('div', { class: 'form-panel__head' },
      el('h2', { class: 'form-panel__title', text: `📣 Chia sẻ ${entry.model}` }),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Đóng', text: '✕', onclick: onClose })),
    el('textarea', { class: 'share-caption', readonly: true, rows: 9, 'aria-label': 'Bài đăng Facebook' }, caption),
    el('div', { class: 'item__actions' },
      copyButton('Sao chép bài Facebook', caption, toast),
      link ? copyButton('Sao chép link', link, toast) : null),
    el('p', { class: 'card__hint', text: payload.storefront.shopPhone
      ? 'Web cập nhật sau vài phút. Đăng bài kèm 3 đến 5 ảnh đẹp nhất.'
      : 'Muốn bài có số điện thoại: điền sdt_shop trong tab Config của Sheet.' }));
}
