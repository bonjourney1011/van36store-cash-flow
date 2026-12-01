// Excel in and out, tab for tab: the nightly backup looks like the old Google Sheet, and an .xlsx
// downloaded from the Sheet (File > Download > Microsoft Excel) loads straight in.
// Excel has no time zone: a cell holds wall-clock time. exceljs reads and writes it as UTC, so dates are
// shifted to and from Vietnam wall-clock time here (the process runs with TZ=Asia/Ho_Chi_Minh).
import ExcelJS from 'exceljs';

const isDate = (value) => Object.prototype.toString.call(value) === '[object Date]';

const toExcelDate = (d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()));
// exceljs can return 12:29:59.999 for 12:30:00: round to the nearest second first.
const fromExcelDate = (raw) => {
  const d = new Date(Math.round(raw.getTime() / 1000) * 1000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
};

/** exceljs cell value -> what the .gs code expects (number, text, Date, boolean or ''). */
function plainValue(value) {
  if (value == null) return '';
  if (isDate(value)) return fromExcelDate(value);
  if (typeof value !== 'object') return value;
  if ('result' in value) return plainValue(value.result);
  if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
  if ('text' in value) return plainValue(value.text);
  return '';
}

/** sheets = Map<name, { cells }> -> .xlsx bytes. */
export async function sheetsToXlsx(sheets) {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  for (const [name, sheet] of sheets) {
    const tab = workbook.addWorksheet(name.slice(0, 31));
    for (const line of sheet.cells) tab.addRow((line || []).map((v) => (isDate(v) ? toExcelDate(v) : v ?? '')));
    if (tab.rowCount) {
      tab.getRow(1).font = { bold: true };
      tab.views = [{ state: 'frozen', ySplit: 1 }];
    }
    tab.eachRow((row) => row.eachCell((cell) => {
      if (isDate(cell.value)) cell.numFmt = 'dd/mm/yyyy hh:mm';
    }));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** .xlsx bytes -> Map<tab name, rows (arrays, row 1 = header)>. Empty trailing cells and rows are dropped. */
export async function xlsxToSheets(bytes) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const out = new Map();
  workbook.eachSheet((tab) => {
    const rows = [];
    tab.eachRow({ includeEmpty: true }, (row, number) => {
      const values = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => { values[col - 1] = plainValue(cell.value); });
      rows[number - 1] = Array.from(values, (v) => (v === undefined ? '' : v));
    });
    out.set(tab.name, Array.from(rows, (r) => r || []));
  });
  return out;
}
