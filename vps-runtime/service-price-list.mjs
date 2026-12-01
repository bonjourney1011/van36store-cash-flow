// Replaces the services price list (tab DichVu, every group except "Gói kèm") with the rows of
// data/bang-gia-dich-vu.json. Add-ons sold with a machine stay as they are. Runs inside a world transaction.

/** list = [{ nhom, dong_may, thoi_gian, gia, bao_hanh }]. Returns the number of price rows written. */
export function replaceServicePrices(world, list) {
  const { gs } = world;
  const problems = [];
  const rows = (Array.isArray(list) ? list : []).map((item, i) => {
    const price = Math.round(Number(item.gia));
    if (!String(item.nhom || '').trim() || !String(item.dong_may || '').trim()) problems.push(`Dòng ${i + 1}: thiếu nhóm hoặc dòng máy.`);
    if (!(price > 0)) problems.push(`Dòng ${i + 1}: giá phải là số đồng lớn hơn 0.`);
    return { nhom: String(item.nhom || '').trim(), dong_may: String(item.dong_may || '').trim(), gia: price,
      thoi_gian: String(item.thoi_gian || '').trim(), bao_hanh: String(item.bao_hanh || '').trim() };
  });
  if (!rows.length) problems.push('Bảng giá trống.');
  if (problems.length) throw new Error(problems.join('\n'));

  const sheet = world.data.sheets.get(gs.TABLES.services.sheet);
  if (!sheet) throw new Error('Chưa có tab DichVu: chạy lệnh cai-dat trước.');
  const headers = [...gs.SERVICE_HEADERS];
  const col = (name) => headers.indexOf(name);
  const isAddon = (cells) => gs.groupKey(cells[col('nhom')]) === gs.groupKey(gs.ADDON_GROUP);
  const [header, ...existing] = sheet.cells;
  const addons = existing.filter((cells) => cells && cells.some((v) => v !== '' && v != null) && isAddon(cells));
  const priceRows = rows.map((row, index) => headers.map((name) => ({
    ma: '', nhom: row.nhom, ten: row.nhom, ap_dung: row.dong_may, gia: row.gia, thoi_gian: row.thoi_gian,
    bao_hanh: row.bao_hanh, dieu_kien: '', hien: 'Có', thu_tu: 100 + index
  })[name]));
  sheet.cells = [header || headers, ...addons, ...priceRows];
  sheet.maxRows = Math.max(sheet.maxRows, sheet.cells.length + 500);
  return priceRows.length;
}
