// A spreadsheet the .gs files can use instead of Google Sheets: tabs of rows, same calls, same quirks
// (a new tab has 1,000 rows, getRange past the last row throws, a leading apostrophe only marks text).
// The data lives in plain arrays; sqlite-world-storage.mjs saves and loads them.

function chain(target) {
  for (const name of ['setNumberFormat', 'setDataValidation', 'setNote', 'setFontWeight', 'setBackground']) target[name] = () => target;
  return target;
}

export class EmulatedSheet {
  constructor(name, cells = [], maxRows = 1000) {
    this.name = name;
    this.cells = cells;
    this.maxRows = Math.max(maxRows, cells.length);
  }

  getName() { return this.name; }

  getLastRow() {
    for (let r = this.cells.length; r > 0; r--) if ((this.cells[r - 1] || []).some((v) => v !== '' && v != null)) return r;
    return 0;
  }

  getMaxRows() { return this.maxRows; }

  insertRowsAfter(after, count) { this.maxRows += count; }

  getRange(row, col, numRows = 1, numCols = 1) {
    const sheet = this;
    if (row < 1 || col < 1 || row - 1 + numRows > this.maxRows) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    return chain({
      getValues() {
        return Array.from({ length: numRows }, (_, i) => Array.from({ length: numCols }, (_, j) => {
          const value = (sheet.cells[row - 1 + i] || [])[col - 1 + j];
          return value == null ? '' : value;
        }));
      },
      getValue() { return this.getValues()[0][0]; },
      setValues(values) {
        values.forEach((line, i) => line.forEach((value, j) => {
          const r = row - 1 + i;
          sheet.cells[r] = sheet.cells[r] || [];
          sheet.cells[r][col - 1 + j] = typeof value === 'string' && value.startsWith("'") ? value.slice(1) : value;
        }));
        return this;
      },
      setValue(value) { return this.setValues([[value]]); }
    });
  }

  appendRow(values) {
    if (this.getLastRow() + 1 > this.maxRows) this.maxRows += 1;
    this.getRange(this.getLastRow() + 1, 1, 1, values.length).setValues([values]);
  }

  setFrozenRows() {}
  setFrozenColumns() {}
  setColumnWidth() {}
}

/** sheets = Map<name, EmulatedSheet>; the object returned stands in for SpreadsheetApp.getActiveSpreadsheet(). */
export function emulatedSpreadsheet(sheets) {
  return {
    getSheetByName: (name) => sheets.get(name) || null,
    insertSheet: (name) => {
      const sheet = new EmulatedSheet(name);
      sheets.set(name, sheet);
      return sheet;
    },
    getSheets: () => [...sheets.values()],
    deleteSheet: (sheet) => sheets.delete(sheet.getName()),
    setSpreadsheetTimeZone() {}
  };
}

/** Rows of a tab as objects keyed by its header row (row 1). */
export function sheetRows(sheet) {
  if (!sheet) return [];
  const [header = [], ...rest] = sheet.cells;
  return rest.filter((line) => line && line.some((v) => v !== '' && v != null))
    .map((line) => Object.fromEntries(header.map((h, i) => [h, line[i] == null ? '' : line[i]])));
}
