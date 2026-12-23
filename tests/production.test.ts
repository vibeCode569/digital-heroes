import { describe, it, expect } from 'vitest';
import { validateDesign, rotatedBounds } from '@/server/production/printArea';
import { outputFilename, outputStorageKey, sanitizeToken } from '@/server/production/naming';
import { validateCsv, parseCsv } from '@/server/production/csv';
import { fitText } from '@/server/production/fitting';
import type { TemplateSpec, DesignDoc, Placeholder } from '@/server/production/spec';

const spec: TemplateSpec = {
  widthMm: 100,
  heightMm: 100,
  printArea: { x: 5, y: 5, w: 90, h: 90 },
  dpi: 300,
  bleedMm: 3,
};

describe('print-area constraints', () => {
  it('accepts an element inside the print area', () => {
    const doc: DesignDoc = {
      templateId: 't',
      elements: [
        { id: 'e1', type: 'text', text: 'Hi', rect: { x: 10, y: 10, w: 40, h: 10 }, fontSize: 12, fontFamily: 'sans', color: '#000', align: 'left', rotation: 0 },
      ],
    };
    expect(validateDesign(doc, spec).valid).toBe(true);
  });

  it('rejects an element crossing the print-area edge', () => {
    const doc: DesignDoc = {
      templateId: 't',
      elements: [
        { id: 'e1', type: 'text', text: 'Hi', rect: { x: 80, y: 10, w: 40, h: 10 }, fontSize: 12, fontFamily: 'sans', color: '#000', align: 'left', rotation: 0 },
      ],
    };
    const r = validateDesign(doc, spec);
    expect(r.valid).toBe(false);
    expect(r.violations[0].reason).toBe('OUT_OF_BOUNDS');
  });

  it('accounts for rotation when bounding', () => {
    // A 40x10 rect rotated 90° becomes ~10x40 bounds.
    const b = rotatedBounds({ x: 0, y: 0, w: 40, h: 10 }, 90);
    expect(Math.round(b.w)).toBe(10);
    expect(Math.round(b.h)).toBe(40);
  });

  it('rejects a rotated element that spills out of bounds', () => {
    // Fits horizontally but rotation 90° makes it 40mm tall, overflowing bottom.
    const doc: DesignDoc = {
      templateId: 't',
      elements: [
        { id: 'e1', type: 'text', text: 'x', rect: { x: 40, y: 80, w: 40, h: 10 }, fontSize: 12, fontFamily: 'sans', color: '#000', align: 'left', rotation: 90 },
      ],
    };
    expect(validateDesign(doc, spec).valid).toBe(false);
  });

  it('rejects zero-size elements', () => {
    const doc: DesignDoc = {
      templateId: 't',
      elements: [
        { id: 'e1', type: 'text', text: '', rect: { x: 10, y: 10, w: 0, h: 10 }, fontSize: 12, fontFamily: 'sans', color: '#000', align: 'left', rotation: 0 },
      ],
    };
    const r = validateDesign(doc, spec);
    expect(r.valid).toBe(false);
    expect(r.violations[0].reason).toBe('ZERO_SIZE');
  });
});

describe('output naming convention', () => {
  const date = new Date('2026-03-15T00:00:00Z');
  it('follows OrderID_ProductType_Date_Output', () => {
    const name = outputFilename({ orderHumanId: 'DH-2026-000123', productType: 'race-numbers', date, label: '001', ext: 'pdf' });
    expect(name).toBe('DH-2026-000123_race-numbers_20260315_001.pdf');
  });
  it('groups in order-based directories', () => {
    const key = outputStorageKey('ord_abc', { orderHumanId: 'DH-1', productType: 'stamps', date, label: 'proof', ext: 'png' });
    expect(key).toBe('orders/ord_abc/DH-1_stamps_20260315_proof.png');
  });
  it('sanitises unsafe tokens', () => {
    expect(sanitizeToken('Race #42 / Final!')).toBe('Race-42-Final');
  });
});

describe('placeholder fitting', () => {
  const ph: Placeholder = {
    key: 'number',
    label: 'Number',
    rect: { x: 0, y: 0, w: 40, h: 20 },
    fontMin: 8,
    fontMax: 48,
    align: 'center',
  };
  it('fits a short string at a large size', () => {
    const f = fitText('42', ph);
    expect(f.fits).toBe(true);
    expect(f.fontSizePt).toBeGreaterThan(8);
  });
  it('shrinks a long string', () => {
    const f = fitText('1234567890', ph);
    expect(f.fits).toBe(true);
  });
  it('flags overflow for an impossible string', () => {
    const narrow: Placeholder = { ...ph, rect: { x: 0, y: 0, w: 3, h: 20 } };
    const f = fitText('ABCDEFGHIJKLMNOP', narrow);
    expect(f.overflow).toBe(true);
    expect(f.fits).toBe(false);
  });
});

describe('CSV variable-data engine', () => {
  const placeholders: Placeholder[] = [
    { key: 'number', label: 'Number', rect: { x: 0, y: 0, w: 60, h: 30 }, fontMin: 8, fontMax: 60, align: 'center' },
    { key: 'name', label: 'Name', rect: { x: 0, y: 0, w: 80, h: 20 }, fontMin: 6, fontMax: 24, align: 'center' },
  ];

  it('parses quoted CSV with commas', () => {
    const grid = parseCsv('number,name\n1,"Smith, John"\n2,Doe\n');
    expect(grid).toEqual([
      ['number', 'name'],
      ['1', 'Smith, John'],
      ['2', 'Doe'],
    ]);
  });

  it('validates a good CSV and plans one output per row', () => {
    const report = validateCsv('number,name\n1,Alice\n2,Bob\n', placeholders);
    expect(report.ok).toBe(true);
    expect(report.totalRows).toBe(2);
    expect(report.validRows).toBe(2);
    expect(report.invalidRows).toBe(0);
  });

  it('detects missing required columns', () => {
    const report = validateCsv('number\n1\n2\n', placeholders);
    expect(report.ok).toBe(false);
    expect(report.missingColumns).toContain('name');
  });

  it('flags empty values', () => {
    const report = validateCsv('number,name\n1,\n2,Bob\n', placeholders);
    expect(report.validRows).toBe(1);
    expect(report.invalidRows).toBe(1);
    expect(report.rows[0].errors.join(' ')).toMatch(/Empty value/);
  });

  it('skips fully blank trailing lines', () => {
    const report = validateCsv('number,name\n1,Alice\n\n\n', placeholders);
    expect(report.totalRows).toBe(1);
  });

  it('reports empty file', () => {
    const report = validateCsv('', placeholders);
    expect(report.ok).toBe(false);
    expect(report.parseError).toBeTruthy();
  });
});
