// Upload validation (PRD §06 upload path; §M "don't trust filenames/MIME").
// We sniff magic bytes rather than trusting the client-supplied name or type.
// Supported: PDF, PNG, SVG (fully validated), AI (accepted + flagged for manual
// check — see decision A3; most .ai files are PDF-compatible but we do not
// claim guaranteed rendering).

export type UploadFormat = 'pdf' | 'png' | 'svg' | 'ai';

export interface UploadValidation {
  ok: boolean;
  format?: UploadFormat;
  requiresManualCheck: boolean;
  error?: string;
}

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB (documented limit)

function startsWith(buf: Buffer, sig: number[]): boolean {
  if (buf.length < sig.length) return false;
  return sig.every((b, i) => buf[i] === b);
}

export function validateUpload(filename: string, bytes: Buffer): UploadValidation {
  if (bytes.length === 0) return { ok: false, requiresManualCheck: false, error: 'Empty file.' };
  if (bytes.length > MAX_UPLOAD_BYTES) {
    return { ok: false, requiresManualCheck: false, error: `File exceeds ${MAX_UPLOAD_BYTES / 1024 / 1024} MB limit.` };
  }

  const ext = filename.toLowerCase().split('.').pop() ?? '';

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ok: true, format: 'png', requiresManualCheck: false };
  }

  // PDF: %PDF
  const isPdf = startsWith(bytes, [0x25, 0x50, 0x44, 0x46]);
  if (isPdf) {
    // .ai files are commonly PDF-compatible. If the extension is .ai, flag it.
    if (ext === 'ai') return { ok: true, format: 'ai', requiresManualCheck: true };
    return { ok: true, format: 'pdf', requiresManualCheck: false };
  }

  // SVG: look for an <svg tag within the first chunk (text format).
  const head = bytes.subarray(0, 1024).toString('utf8').toLowerCase();
  if (head.includes('<svg')) {
    return { ok: true, format: 'svg', requiresManualCheck: false };
  }

  // .ai that is not PDF-wrapped (legacy PostScript): accept but flag.
  if (ext === 'ai' && (startsWith(bytes, [0x25, 0x21]) /* %! PostScript */)) {
    return { ok: true, format: 'ai', requiresManualCheck: true };
  }

  return {
    ok: false,
    requiresManualCheck: false,
    error: 'Unsupported file. Please upload PDF, SVG, AI or PNG.',
  };
}
