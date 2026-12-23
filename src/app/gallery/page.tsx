import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// Gallery of real work by product family (PRD §12). Uses clearly-labelled SAMPLE
// artwork — no fabricated customer work or testimonials (decision A12).
const SAMPLES: { division: string; title: string; hue: string }[] = [
  { division: 'Labels & Stickers', title: 'Die-cut vinyl set', hue: '#c9772f' },
  { division: 'Race & Event Numbers', title: 'Marathon bib run', hue: '#3f6b57' },
  { division: 'MTB Boards', title: 'Enduro number board', hue: '#14181b' },
  { division: 'Stamps', title: 'Self-inking address stamp', hue: '#b5661f' },
  { division: 'Trophies', title: 'Laser-etched acrylic', hue: '#3f6b57' },
  { division: 'Laser-Cut Work', title: 'Plywood signage', hue: '#c9772f' },
];

export default async function GalleryPage() {
  let divisions: { name: string }[] = [];
  try { divisions = await db.division.findMany({ where: { active: true }, select: { name: true }, orderBy: { sortOrder: 'asc' } }); } catch {}

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="label">§ Work gallery</p>
      <h1 className="mt-3 text-3xl font-bold">Real work, organised by division</h1>
      <p className="mt-2 max-w-xl text-muted">
        A look at the kind of output each division produces. Images below are clearly-labelled
        <strong> sample artwork</strong>, not customer work.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SAMPLES.map((s) => (
          <figure key={s.title} className="card overflow-hidden">
            <div className="relative aspect-[4/3]" style={{ background: `linear-gradient(135deg, ${s.hue}, #0e1113)` }}>
              <svg viewBox="0 0 400 300" className="h-full w-full">
                <rect x="40" y="40" width="320" height="220" rx="12" fill="none" stroke="rgba(255,255,255,0.3)" strokeDasharray="6 6" />
                <text x="200" y="160" textAnchor="middle" fill="rgba(255,255,255,0.9)" fontFamily="sans-serif" fontSize="26" fontWeight="700">{s.division.split(' ')[0]}</text>
                <text x="200" y="190" textAnchor="middle" fill="rgba(255,255,255,0.55)" fontFamily="monospace" fontSize="11">SAMPLE ARTWORK</text>
              </svg>
            </div>
            <figcaption className="p-4">
              <div className="label">{s.division}</div>
              <div className="mt-1 font-semibold">{s.title}</div>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
