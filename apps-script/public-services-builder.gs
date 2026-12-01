/**
 * Pure: turns the owner's DichVu tab into the public add-on list and the services price list.
 * Only rows with hien = "Có" (or blank) leave the Sheet; prices must be positive whole đồng.
 */
// Only these words (or a blank cell) publish a row; anything else ("Không", "Tạm ẩn", "Hết"...) keeps it hidden.
var SHOWN_WORDS = ['', 'co', 'hien', 'yes', 'true', '1'];

function isShownServiceRow(row) {
  return SHOWN_WORDS.indexOf(slugify(row.hien)) !== -1;
}

/** "iPhone" -> "iphone", "Phụ kiện, khác" -> "phu_kien_khac". Same key on both sides of a comparison. */
function groupKey(text) {
  return slugify(text);
}

function addonFromRow(row) {
  var id = slugify(row.ma).replace(/_/g, '-');
  var price = Math.round(toNumberOrZero(row.gia));
  var name = cleanText(row.ten, 80);
  if (!id || !name || price <= 0) return null;
  return {
    id: id,
    name: name,
    price: price,
    cond: cleanText(row.dieu_kien, 300),
    groups: splitList(row.ap_dung).map(groupKey).filter(Boolean)
  };
}

function serviceRowFromRow(row) {
  var name = cleanText(row.ap_dung, 60) || cleanText(row.ten, 60);
  var price = Math.round(toNumberOrZero(row.gia));
  if (!name || price <= 0) return null;
  return { name: name, time: cleanText(row.thoi_gian, 40), price: price, warranty: cleanText(row.bao_hanh, 60) };
}

function byOrder(a, b) {
  var orderA = toNumberOrZero(a.thu_tu) || 9999;
  var orderB = toNumberOrZero(b.thu_tu) || 9999;
  return orderA - orderB;
}

/** rows = DichVu objects -> { addons: [...], services: [{ id, label, rows: [...] }] } in the owner's order. */
function buildPublicServices(rows) {
  var shown = (rows || []).filter(isShownServiceRow).slice().sort(byOrder);
  var seenAddon = {};
  var addons = [];
  var services = [];
  var serviceByLabel = {};
  shown.forEach(function (row) {
    var group = cleanText(row.nhom, 40);
    if (!group) return;
    if (groupKey(group) === groupKey(ADDON_GROUP)) {
      var addon = addonFromRow(row);
      if (addon && !seenAddon[addon.id]) {
        seenAddon[addon.id] = true;
        addons.push(addon);
      }
      return;
    }
    var line = serviceRowFromRow(row);
    if (!line) return;
    if (!serviceByLabel[group]) {
      serviceByLabel[group] = { id: groupKey(group).replace(/_/g, '-'), label: group, rows: [] };
      services.push(serviceByLabel[group]);
    }
    serviceByLabel[group].rows.push(line);
  });
  return { addons: addons, services: services };
}

/** Add-ons a customer may pick for one machine; an add-on with no group applies to every machine. */
function addonsForGroup(addons, machineGroupKey) {
  return (addons || []).filter(function (addon) {
    return !addon.groups.length || addon.groups.indexOf(machineGroupKey) !== -1;
  });
}
