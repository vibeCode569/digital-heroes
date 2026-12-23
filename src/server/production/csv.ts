// CSV variable-data engine (PRD §07).
// Parses + validates a CSV against a template's placeholders, then plans one
// output per valid row. Error handling per the PRD:
//   - reject malformed CSV
//   - detect missing required columns
//   - handle empty / invalid variable values
//   - report failures clearly
//
// Pure (string in → report out). The renderer consumes the plan to emit files.

import type { Placeholder } from './spec';
import { fitText, type FitResult } from './fitting';

export interface CsvRowResult {
  rowIndex: number; // 1-based data row (excludes header)
  valid: boolean;
  values: Record<string, string>;
  errors: string[];
  fitments?: Record<string, FitResult>;
}

export interface CsvValidationReport {
  ok: boolean; // true if the file parsed and has >=1 valid row
  parseError?: string;
  headers: string[];
  missingColumns: string[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: CsvRowResult[];
}

/** Minimal RFC-4180-ish CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  const text = input.replace(/^\uFEFF/, ''); // strip BOM

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c === '\r') {
      // handle CRLF; ignore lone CR before LF
      if (text[i + 1] === '\n') continue;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  // flush last field/row if any content
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function validateCsv(input: string, placeholders: Placeholder[]): CsvValidationReport {
  const required = placeholders.map((p) => p.key);

  let grid: string[][];
  try {
    grid = parseCsv(input);
  } catch (e) {
    return emptyReport(`Could not parse CSV: ${(e as Error).message}`);
  }

  if (grid.length === 0) {
    return emptyReport('CSV is empty.');
  }

  const headers = grid[0].map((h) => h.trim());
  const dataRows = grid.slice(1);

  const missingColumns = required.filter((key) => !headers.includes(key));

  const rows: CsvRowResult[] = [];
  let validRows = 0;

  // If columns are missing, every row is invalid for those keys — still report
  // per-row so the user sees the shape of their data.
  dataRows.forEach((cells, idx) => {
    // skip fully-blank trailing lines
    if (cells.every((c) => c.trim() === '')) return;

    const values: Record<string, string> = {};
    headers.forEach((h, i) => {
      values[h] = (cells[i] ?? '').trim();
    });

    const errors: string[] = [];
    const fitments: Record<string, FitResult> = {};

    for (const ph of placeholders) {
      if (missingColumns.includes(ph.key)) {
        errors.push(`Missing column "${ph.key}".`);
        continue;
      }
      const v = values[ph.key] ?? '';
      if (v === '') {
        errors.push(`Empty value for "${ph.key}".`);
        continue;
      }
      const fit = fitText(v, ph);
      fitments[ph.key] = fit;
      if (fit.overflow) {
        errors.push(`Value "${v}" for "${ph.key}" does not fit the print area even at minimum size.`);
      }
    }

    const valid = errors.length === 0;
    if (valid) validRows++;
    rows.push({ rowIndex: idx + 1, valid, values, errors, fitments });
  });

  const invalidRows = rows.length - validRows;

  return {
    ok: missingColumns.length === 0 && validRows > 0,
    headers,
    missingColumns,
    totalRows: rows.length,
    validRows,
    invalidRows,
    rows,
  };
}

function emptyReport(parseError: string): CsvValidationReport {
  return {
    ok: false,
    parseError,
    headers: [],
    missingColumns: [],
    totalRows: 0,
    validRows: 0,
    invalidRows: 0,
    rows: [],
  };
}
