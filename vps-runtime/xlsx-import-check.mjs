// Loads the tabs of an .xlsx export of the Google Sheet into the VPS shop. The .gs code reads columns by
// position, so every known tab must start with exactly the headers the code expects; anything else stops
// the import before a single row is written.
import { EmulatedSheet } from './sheet-emulation.mjs';

const isEmptyRow = (row) => !row || row.every((v) => v === '' || v == null);

function trimRows(rows) {
  const out = rows.map((row) => row || []);
  while (out.length && isEmptyRow(out[out.length - 1])) out.pop();
  return out;
}

export function expectedHeaders(gs) {
  return {
    Config: ['key', 'value'],
    May: [...gs.MACHINE_HEADERS],
    SoTien: [...gs.LEDGER_HEADERS],
    Snapshot: [...gs.SNAPSHOT_HEADERS],
    DangBan: [...gs.LISTING_HEADERS],
    YeuCau: [...gs.REQUEST_HEADERS],
    DichVu: [...gs.SERVICE_HEADERS]
  };
}

/** Throws a Vietnamese message listing every problem; returns report lines when everything loaded. */
export function importSheets(world, tabs, { overwrite = false, adminUrl } = {}) {
  const expected = expectedHeaders(world.gs);
  const problems = [];
  for (const required of ['Config', 'May', 'SoTien']) if (!tabs.has(required)) problems.push(`Thiếu tab ${required}.`);
  for (const [name, headers] of Object.entries(expected)) {
    if (!tabs.has(name)) continue;
    const got = (tabs.get(name)[0] || []).slice(0, headers.length).map((h) => String(h).trim());
    if (got.join('|') !== headers.join('|')) {
      const at = headers.findIndex((h, i) => got[i] !== h);
      problems.push(`Tab ${name}: cột ${at + 1} là "${got[at] ?? ''}", cần "${headers[at]}". Sửa dòng tiêu đề rồi tải lại file.`);
    }
  }
  const hasData = ['May', 'SoTien'].some((name) => (world.data.sheets.get(name)?.getLastRow() || 0) > 1);
  if (hasData && !overwrite) problems.push('Hệ thống đã có dữ liệu. Thêm --ghi-de nếu chắc chắn muốn thay toàn bộ.');
  if (problems.length) throw new Error(problems.join('\n'));

  const lines = [];
  // The file replaces the whole shop: tabs it does not have (e.g. DangBan from test days) start empty.
  for (const name of Object.keys(expected)) world.data.sheets.delete(name);
  for (const name of Object.keys(expected)) {
    if (!tabs.has(name)) continue;
    const rows = trimRows(tabs.get(name));
    // Same header text as the code (a stray space would make every row unreadable by name).
    rows[0] = [...expected[name], ...(rows[0] || []).slice(expected[name].length)];
    world.data.sheets.set(name, new EmulatedSheet(name, rows, Math.max(1000, rows.length + 500)));
    lines.push(`✅ ${name}: ${Math.max(0, rows.length - 1)} dòng`);
  }
  const skipped = [...tabs.keys()].filter((name) => !(name in expected));
  if (skipped.length) lines.push(`ℹ️ Bỏ qua tab không dùng: ${skipped.join(', ')}`);

  // Missing tabs and Config rows added later in the project are created like on the Sheet.
  world.gs.setupSheets();
  world.gs.setupStorefront();
  const config = world.data.sheets.get('Config');
  const siteRow = config.cells.findIndex((cells, i) => i > 0 && cells && cells[0] === 'site_url');
  if (siteRow > 0 && adminUrl) config.cells[siteRow][1] = adminUrl;
  // Machine codes continue after the highest one used anywhere, even a machine row deleted by hand whose
  // cash rows or listing remain: a reused code would mix two machines' history.
  const codeNumber = (code) => (/^M\d+$/i.test(String(code).trim()) ? Number(String(code).trim().slice(1)) : 0);
  const highest = ['May', 'SoTien', 'DangBan', 'YeuCau'].flatMap((name) => world.rows(name).map((row) => codeNumber(row.ma_may)))
    .reduce((max, n) => Math.max(max, n), 0);
  world.data.props.set('MACHINE_SEQ', String(highest));
  lines.push(`ℹ️ Mã máy tiếp theo: M${String(highest + 1).padStart(4, '0')}`);
  return lines.concat(world.gs.verifyInstall());
}
