// Pure: the Facebook post and the machine's page link, built from the owner's listing.
// Voice from the brand spec: the shop says "shop", calls the customer "bạn"; facts only, no hype.
// Never includes cost, floor price, IMEI or customer data: only fields the website shows anyway.

const vnd = (amount) => `${String(Math.round(Number(amount) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;

/** "0329828288" -> "0329 828 288" */
const spacedPhone = (phone) => (/^0\d{9}$/.test(phone || '') ? `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}` : '');

/** <web_url>may/<slug>/ : the website (phase 4) serves each machine at this path. */
export function listingUrl(webUrl, slug) {
  if (!webUrl || !slug) return '';
  return `${webUrl.replace(/\/+$/, '')}/may/${encodeURIComponent(slug)}/`;
}

/**
 * entry = storefront.stock item ({ ma_may, model, listing }), shop = { webUrl, shopPhone }.
 * Returns '' when the machine has no listing.
 */
export function buildFacebookCaption(entry, shop) {
  const listing = entry?.listing;
  if (!listing) return '';
  const title = listing.tieu_de || entry.model;
  const lines = [`📱 ${title} · ${vnd(listing.gia_niem_yet)}`];
  if (listing.gia_may_moi > listing.gia_niem_yet) {
    lines.push(`Máy mới khoảng ${vnd(listing.gia_may_moi)}, rẻ hơn ${vnd(listing.gia_may_moi - listing.gia_niem_yet)}.`);
  }
  const facts = [listing.ngoai_hinh && `Ngoại hình: ${listing.ngoai_hinh}`, listing.pin_pct && `Pin ${listing.pin_pct}%`]
    .filter(Boolean);
  if (facts.length) lines.push(`✅ ${facts.join(' · ')}`);
  if (listing.nguon_goc) lines.push(`🌐 Nguồn gốc: ${listing.nguon_goc}`);
  if (Number(listing.bao_hanh_thang) > 0) lines.push(`🛡 Bảo hành ${listing.bao_hanh_thang} tháng tại shop`);
  if (listing.phu_kien) lines.push(`📦 Kèm: ${listing.phu_kien}`);
  if (listing.mo_ta) lines.push('', listing.mo_ta);
  const link = listingUrl(shop.webUrl, listing.slug);
  lines.push('');
  if (link) lines.push(`🔎 Ảnh thật và giữ máy: ${link}`);
  const phone = spacedPhone(shop.shopPhone);
  lines.push(phone ? `📞 Gọi / Zalo ${phone} · báo mã ${entry.ma_may}` : `💬 Nhắn shop, báo mã ${entry.ma_may}`);
  return lines.join('\n');
}
