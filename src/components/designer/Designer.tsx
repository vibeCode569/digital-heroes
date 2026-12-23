'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

interface Rect { x: number; y: number; w: number; h: number }
interface Placeholder { key: string; label: string; rect: Rect }
interface Spec { widthMm: number; heightMm: number; printArea: Rect; dpi: number; bleedMm: number; placeholders?: Placeholder[] }
interface TextEl { id: string; type: 'text'; text: string; rect: Rect; fontSize: number; fontFamily: string; color: string; align: 'left' | 'center' | 'right'; rotation: number }

const FONTS = ['Helvetica', 'Georgia', 'Courier'];

// Pure mirror of the server print-area check so the UI gives instant feedback.
// The SERVER re-validates on save — this is convenience, not the gate.
function rotatedBounds(r: Rect, deg: number): Rect {
  if (!deg) return r;
  const rad = (deg * Math.PI) / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const bw = r.w * cos + r.h * sin, bh = r.w * sin + r.h * cos;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}
function inside(area: Rect, r: Rect, deg: number): boolean {
  const b = rotatedBounds(r, deg); const e = 0.01;
  return b.x >= area.x - e && b.y >= area.y - e && b.x + b.w <= area.x + area.w + e && b.y + b.h <= area.y + area.h + e;
}

export function Designer({ templateId, templateName, productSlug, spec }: { templateId: string; templateName: string; productSlug: string; spec: Spec }) {
  const router = useRouter();
  const [elements, setElements] = useState<TextEl[]>([
    { id: 'e1', type: 'text', text: 'Your text', rect: { x: spec.printArea.x + 2, y: spec.printArea.y + 2, w: Math.min(60, spec.printArea.w - 4), h: 12 }, fontSize: 24, fontFamily: 'Helvetica', color: '#14181b', align: 'left', rotation: 0 },
  ]);
  const [selected, setSelected] = useState<string>('e1');
  const [name, setName] = useState(`${templateName} design`);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const sel = elements.find((e) => e.id === selected) ?? null;
  const scale = 4; // px per mm for on-screen canvas
  const canvasW = spec.widthMm * scale, canvasH = spec.heightMm * scale;

  const violations = useMemo(
    () => elements.filter((e) => !inside(spec.printArea, e.rect, e.rotation)).map((e) => e.id),
    [elements, spec.printArea],
  );

  function update(id: string, patch: Partial<TextEl>) {
    setElements((els) => els.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }
  function updateRect(id: string, patch: Partial<Rect>) {
    setElements((els) => els.map((e) => (e.id === id ? { ...e, rect: { ...e.rect, ...patch } } : e)));
  }
  function addText() {
    const id = `e${Date.now()}`;
    setElements((els) => [...els, { id, type: 'text', text: 'New text', rect: { x: spec.printArea.x + 2, y: spec.printArea.y + 2, w: 40, h: 10 }, fontSize: 18, fontFamily: 'Helvetica', color: '#14181b', align: 'left', rotation: 0 }]);
    setSelected(id);
  }
  function remove(id: string) {
    setElements((els) => els.filter((e) => e.id !== id));
  }

  async function save() {
    setError(null); setSaved(null);
    if (violations.length) { setError('Some elements are outside the printable area. Move them inside before saving.'); return; }
    try {
      const doc = { templateId, elements, background: '#ffffff' };
      const r = await api<{ id: string }>('/api/designs', {
        method: 'POST',
        body: JSON.stringify({ name, templateId, doc, config: { product: productSlug } }),
      });
      setSaved(r.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save.';
      if (msg.includes('Authentication')) { router.push('/login'); return; }
      setError(msg);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {/* Canvas */}
      <div>
        <div className="card inline-block p-4">
          <svg ref={svgRef} width={canvasW} height={canvasH} viewBox={`0 0 ${spec.widthMm} ${spec.heightMm}`} className="max-w-full" style={{ background: '#fff' }}>
            {/* bleed + print area guides */}
            <rect x={0} y={0} width={spec.widthMm} height={spec.heightMm} fill="#fff" stroke="#e3ddd0" strokeWidth={0.3} />
            <rect x={spec.printArea.x} y={spec.printArea.y} width={spec.printArea.w} height={spec.printArea.h} fill="none" stroke="#c9772f" strokeWidth={0.4} strokeDasharray="2 1.5" />
            {elements.map((e) => {
              const bad = violations.includes(e.id);
              const cx = e.rect.x + e.rect.w / 2, cy = e.rect.y + e.rect.h / 2;
              const tx = e.align === 'center' ? cx : e.align === 'right' ? e.rect.x + e.rect.w : e.rect.x;
              const anchor = e.align === 'center' ? 'middle' : e.align === 'right' ? 'end' : 'start';
              return (
                <g key={e.id} transform={`rotate(${e.rotation} ${cx} ${cy})`} onClick={() => setSelected(e.id)} style={{ cursor: 'pointer' }}>
                  <rect x={e.rect.x} y={e.rect.y} width={e.rect.w} height={e.rect.h} fill="none" stroke={e.id === selected ? '#3f6b57' : 'transparent'} strokeWidth={0.3} />
                  <text x={tx} y={cy + e.fontSize / 7.2 / 2} fontFamily={e.fontFamily} fontSize={e.fontSize / 2.83} fill={bad ? '#dc2626' : e.color} textAnchor={anchor}>{e.text}</text>
                </g>
              );
            })}
          </svg>
        </div>
        <p className="mt-2 text-xs text-muted">Dashed line = printable area. Red text = outside the print area.</p>
        <p className="label mt-1">{spec.widthMm}×{spec.heightMm}mm · {spec.dpi}dpi · {spec.bleedMm}mm bleed</p>
      </div>

      {/* Inspector */}
      <aside className="space-y-4">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="label">Elements</span>
            <button onClick={addText} className="btn-ghost px-2 py-1 text-xs">+ Add text</button>
          </div>
          <ul className="mt-2 space-y-1">
            {elements.map((e) => (
              <li key={e.id}>
                <button onClick={() => setSelected(e.id)} className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-sm ${e.id === selected ? 'bg-pine/10' : 'hover:bg-paper'}`}>
                  <span className="truncate">{e.text || '(empty)'}</span>
                  <span onClick={(ev) => { ev.stopPropagation(); remove(e.id); }} className="text-muted hover:text-red-600">✕</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {sel && (
          <div className="card space-y-3 p-4">
            <span className="label">Edit element</span>
            <input value={sel.text} onChange={(e) => update(sel.id, { text: e.target.value })} className="field" placeholder="Text" />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs">Font
                <select value={sel.fontFamily} onChange={(e) => update(sel.id, { fontFamily: e.target.value })} className="field mt-1">
                  {FONTS.map((f) => <option key={f}>{f}</option>)}
                </select>
              </label>
              <label className="text-xs">Size (pt)
                <input type="number" value={sel.fontSize} min={6} max={120} onChange={(e) => update(sel.id, { fontSize: Number(e.target.value) })} className="field mt-1" />
              </label>
              <label className="text-xs">Colour
                <input type="color" value={sel.color} onChange={(e) => update(sel.id, { color: e.target.value })} className="field mt-1 h-9 p-1" />
              </label>
              <label className="text-xs">Align
                <select value={sel.align} onChange={(e) => update(sel.id, { align: e.target.value as TextEl['align'] })} className="field mt-1">
                  <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label>X (mm)<input type="number" value={round(sel.rect.x)} onChange={(e) => updateRect(sel.id, { x: Number(e.target.value) })} className="field mt-1" /></label>
              <label>Y (mm)<input type="number" value={round(sel.rect.y)} onChange={(e) => updateRect(sel.id, { y: Number(e.target.value) })} className="field mt-1" /></label>
              <label>W (mm)<input type="number" value={round(sel.rect.w)} onChange={(e) => updateRect(sel.id, { w: Number(e.target.value) })} className="field mt-1" /></label>
              <label>H (mm)<input type="number" value={round(sel.rect.h)} onChange={(e) => updateRect(sel.id, { h: Number(e.target.value) })} className="field mt-1" /></label>
              <label className="col-span-2">Rotation (°)<input type="range" min={0} max={359} value={sel.rotation} onChange={(e) => update(sel.id, { rotation: Number(e.target.value) })} className="mt-1 w-full" /></label>
            </div>
          </div>
        )}

        <div className="card p-4">
          <input value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder="Design name" />
          {violations.length > 0 && <p className="mt-2 text-xs text-red-600">{violations.length} element(s) outside the print area.</p>}
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          {saved && <p className="mt-2 text-xs text-pine">Saved. It&apos;s in your dashboard design library.</p>}
          <button onClick={save} disabled={violations.length > 0} className="btn-accent mt-3 w-full">Save design</button>
        </div>
      </aside>
    </div>
  );
}

function round(n: number) { return Math.round(n * 10) / 10; }
