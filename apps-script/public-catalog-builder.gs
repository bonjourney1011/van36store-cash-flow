/**
 * Pure: the ONLY place that decides what leaves the Sheet for the public website.
 * Every field is copied by name, so cost, floor price, IMEI, dealers and customers can never slip out.
 * Public status is derived: a machine no longer "Tồn" is sold, whatever the listing row says.
 */
function publicMachineItem(machine, listing, today) {
  if (listing.trang_thai_dang === LISTING_STATUS.hidden) return null;
  var photos = readPhotoIds(listing.anh_ids);
  if (!photos.length || !listing.slug) return null;
  var inStock = machine.trang_thai === STATUS.stock;
  var soldAt = null;
  if (!inStock) {
    if (!isValidDate(machine.ngay_ban) || daysBetween(machine.ngay_ban, today) > SOLD_PAGE_DAYS) return null;
    soldAt = formatIsoDate(machine.ngay_ban);
  }
  var price = toNumberOrZero(listing.gia_niem_yet);
  if (price <= 0) return null;
  var newPrice = toNumberOrZero(listing.gia_may_moi);
  return {
    code: machine.ma_may,
    slug: cleanText(listing.slug, 90),
    group: cleanText(machine.nhom, 40),
    groupKey: groupKey(machine.nhom),
    title: cleanText(listing.tieu_de, 80),
    price: price,
    newPrice: newPrice > price ? newPrice : null,
    grade: cleanText(listing.ngoai_hinh, 40),
    batteryPct: listing.pin_pct === '' || listing.pin_pct == null ? null : toNumberOrZero(listing.pin_pct),
    origin: cleanText(listing.nguon_goc, 40),
    accessories: cleanText(listing.phu_kien, 120),
    warrantyMonths: listing.bao_hanh_thang === '' || listing.bao_hanh_thang == null ? null : toNumberOrZero(listing.bao_hanh_thang),
    description: cleanText(listing.mo_ta, 600),
    // A sold page only needs its cover photo.
    photos: inStock ? photos : photos.slice(0, 1),
    status: !inStock ? PUBLIC_STATUS.sold : (listing.trang_thai_dang === LISTING_STATUS.held ? PUBLIC_STATUS.held : PUBLIC_STATUS.live),
    postedAt: formatIsoDate(listing.ngay_dang),
    soldAt: soldAt
  };
}

var PUBLIC_STATUS_ORDER = { dang_ban: 0, dang_giu: 1, da_ban: 2 };

/**
 * state = { machines, listings, services }. Machines on sale first (newest post first), then held, then
 * recently sold; add-ons and the services price list come from the DichVu tab.
 */
function buildPublicCatalog(state, today) {
  var byCode = {};
  state.machines.forEach(function (machine) { byCode[machine.ma_may] = machine; });
  var seen = {};
  var items = (state.listings || []).map(function (listing) {
    var code = String(listing.ma_may).toUpperCase();
    var machine = byCode[code];
    if (!machine || seen[code]) return null;
    seen[code] = true;
    return publicMachineItem(machine, listing, today);
  }).filter(Boolean);
  items.sort(function (a, b) {
    if (a.status !== b.status) return PUBLIC_STATUS_ORDER[a.status] - PUBLIC_STATUS_ORDER[b.status];
    var dateA = a.soldAt || a.postedAt;
    var dateB = b.soldAt || b.postedAt;
    if (dateA !== dateB) return dateA < dateB ? 1 : -1;
    return a.code < b.code ? 1 : -1;
  });
  var extras = buildPublicServices(state.services);
  return { schema: 2, machines: items, addons: extras.addons, services: extras.services };
}

/**
 * Short fingerprint of the public data. The site is rebuilt only when this changes,
 * so a sale of an unlisted machine or a private note never triggers a build.
 */
function catalogVersion(catalog) {
  var text = JSON.stringify([catalog.machines, catalog.addons || [], catalog.services || []]);
  var fnv = 2166136261;
  var djb = 5381;
  for (var i = 0; i < text.length; i++) {
    var code = text.charCodeAt(i);
    fnv = Math.imul(fnv ^ code, 16777619) >>> 0;
    djb = (Math.imul(djb, 33) + code) >>> 0;
  }
  return fnv.toString(16) + '-' + djb.toString(16) + '-' + text.length;
}

/** The photo endpoint serves a Drive file only if a visible listing names it. */
function isPublicPhotoId(catalog, photoId) {
  var wanted = String(photoId == null ? '' : photoId);
  return DRIVE_ID_PATTERN.test(wanted) && catalog.machines.some(function (item) { return item.photos.indexOf(wanted) !== -1; });
}
