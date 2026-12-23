// Server-side print-file renderer (PRD §07).
// Produces high-resolution, production-ready PDF + PNG from an approved design
// doc and its template spec. Resolution and bleed come from the spec (per
// product type). Heavy work runs here on the server, never on the client.
//
// Depends only on pdf-lib + sharp and the pure spec types — no DB — so it is
// directly testable. The API/worker layer supplies (doc, spec) from approved
// proof snapshots and persists the returned buffers via the storage driver.

import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import sharp from 'sharp';
import type { DesignDoc, TemplateSpec, TextElement, ImageElement } from './spec';
import { validateDesign } from './printArea';

const MM_PER_INCH = 25.4;
const PT_PER_MM = 72 / MM_PER_INCH;

export interface RenderAssets {
  // assetId -> raster bytes (PNG/JPEG) for image elements (logos/uploads)
  images?: Record<string, Buffer>;
}

export interface RenderResult {
  pdf: Buffer;
  png: Buffer;
  widthPx: number;
  heightPx: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const n = parseInt(full, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

/**
 * Render an approved design to PDF + PNG.
 * The canvas includes bleed on all sides; the printArea sits inside it.
 * Coordinates in the doc are in mm from the canvas top-left (excluding bleed),
 * so we offset by bleedMm.
 */
export async function renderDesign(
  doc: DesignDoc,
  spec: TemplateSpec,
  assets: RenderAssets = {},
): Promise<RenderResult> {
  // Safety gate: never render artwork that violates the print area.
  const check = validateDesign(doc, spec);
  if (!check.valid) {
    throw new Error(
      `Refusing to render: ${check.violations.length} print-area violation(s): ` +
        check.violations.map((v) => `${v.elementId}:${v.reason}`).join(', '),
    );
  }

  const bleed = spec.bleedMm;
  const canvasWmm = spec.widthMm + bleed * 2;
  const canvasHmm = spec.heightMm + bleed * 2;

  const pdf = await PDFDocument.create();
  const pageW = canvasWmm * PT_PER_MM;
  const pageH = canvasHmm * PT_PER_MM;
  const page = pdf.addPage([pageW, pageH]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  // Background
  if (doc.background) {
    const c = hexToRgb(doc.background);
    page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(c.r, c.g, c.b) });
  }

  // pdf-lib origin is bottom-left; our docs are top-left. Convert Y.
  const toPt = (mm: number) => mm * PT_PER_MM;
  const offset = bleed; // mm

  for (const el of doc.elements) {
    if (el.type === 'text') {
      drawText(page, font, el, offset, canvasHmm, toPt);
    } else if (el.type === 'image') {
      await drawImage(pdf, page, el, offset, canvasHmm, toPt, assets);
    }
  }

  const pdfBytes = await pdf.save();

  // Rasterise PNG at target DPI from the PDF page size.
  const widthPx = Math.round((canvasWmm / MM_PER_INCH) * spec.dpi);
  const heightPx = Math.round((canvasHmm / MM_PER_INCH) * spec.dpi);

  // We render a vector-faithful PNG by drawing the same elements with sharp via
  // an SVG (sharp cannot rasterise PDF without external tooling). Build an SVG
  // mirror of the page and let sharp rasterise it at DPI.
  const svg = buildSvg(doc, spec, canvasWmm, canvasHmm, assets);
  const png = await sharp(Buffer.from(svg), { density: spec.dpi })
    .resize(widthPx, heightPx, { fit: 'fill' })
    .png()
    .toBuffer();

  return { pdf: Buffer.from(pdfBytes), png, widthPx, heightPx };
}

function drawText(
  page: import('pdf-lib').PDFPage,
  font: import('pdf-lib').PDFFont,
  el: TextElement,
  offsetMm: number,
  canvasHmm: number,
  toPt: (mm: number) => number,
) {
  const c = hexToRgb(el.color);
  const xMm = el.rect.x + offsetMm;
  // Convert top-left Y (mm) to bottom-left baseline (pt).
  const topYmm = el.rect.y + offsetMm;
  const yBottomMm = canvasHmm - (topYmm + el.rect.h);
  page.drawText(el.text, {
    x: toPt(xMm),
    y: toPt(yBottomMm) + el.fontSize * 0.2,
    size: el.fontSize,
    font,
    color: rgb(c.r, c.g, c.b),
    rotate: degrees(-el.rotation),
  });
}

async function drawImage(
  pdf: import('pdf-lib').PDFDocument,
  page: import('pdf-lib').PDFPage,
  el: ImageElement,
  offsetMm: number,
  canvasHmm: number,
  toPt: (mm: number) => number,
  assets: RenderAssets,
) {
  const bytes = assets.images?.[el.assetId];
  if (!bytes) return; // asset not provided — skip silently (validated upstream)
  let embedded;
  try {
    embedded = await pdf.embedPng(bytes);
  } catch {
    try {
      embedded = await pdf.embedJpg(bytes);
    } catch {
      return;
    }
  }
  const xMm = el.rect.x + offsetMm;
  const topYmm = el.rect.y + offsetMm;
  const yBottomMm = canvasHmm - (topYmm + el.rect.h);
  page.drawImage(embedded, {
    x: toPt(xMm),
    y: toPt(yBottomMm),
    width: toPt(el.rect.w),
    height: toPt(el.rect.h),
    rotate: degrees(-el.rotation),
  });
}

/** Build an SVG mirror of the design for high-DPI PNG rasterisation. */
function buildSvg(
  doc: DesignDoc,
  spec: TemplateSpec,
  canvasWmm: number,
  canvasHmm: number,
  assets: RenderAssets,
): string {
  const offset = spec.bleedMm;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWmm}mm" height="${canvasHmm}mm" viewBox="0 0 ${canvasWmm} ${canvasHmm}">`,
  );
  parts.push(`<rect width="${canvasWmm}" height="${canvasHmm}" fill="${esc(doc.background ?? '#ffffff')}"/>`);
  for (const el of doc.elements) {
    if (el.type === 'text') {
      const x = el.rect.x + offset;
      const y = el.rect.y + offset + el.fontSize / PT_PER_MM; // baseline approx
      const cx = x + el.rect.w / 2;
      const cy = el.rect.y + offset + el.rect.h / 2;
      const anchor = el.align === 'center' ? 'middle' : el.align === 'right' ? 'end' : 'start';
      const tx = el.align === 'center' ? cx : el.align === 'right' ? x + el.rect.w : x;
      parts.push(
        `<text x="${tx}" y="${y}" font-family="${esc(el.fontFamily)}" font-size="${el.fontSize / PT_PER_MM}" fill="${esc(el.color)}" text-anchor="${anchor}" transform="rotate(${el.rotation} ${cx} ${cy})">${esc(el.text)}</text>`,
      );
    } else if (el.type === 'image') {
      const bytes = assets.images?.[el.assetId];
      if (!bytes) continue;
      const b64 = bytes.toString('base64');
      const x = el.rect.x + offset;
      const y = el.rect.y + offset;
      const cx = x + el.rect.w / 2;
      const cy = y + el.rect.h / 2;
      parts.push(
        `<image x="${x}" y="${y}" width="${el.rect.w}" height="${el.rect.h}" href="data:image/png;base64,${b64}" transform="rotate(${el.rotation} ${cx} ${cy})"/>`,
      );
    }
  }
  parts.push('</svg>');
  return parts.join('');
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
