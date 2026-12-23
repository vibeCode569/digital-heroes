import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-ink text-paper/80">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-4">
        <div>
          <div className="font-display text-lg font-bold text-paper">Digital Heroes</div>
          <p className="mt-2 text-sm text-paper/60">Six print divisions, one platform. Configure, design, proof and order online.</p>
        </div>
        <div>
          <div className="label text-paper/50">Products</div>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href="/products?division=labels-stickers" className="hover:text-accent">Labels &amp; Stickers</Link></li>
            <li><Link href="/products?division=race-event-numbers" className="hover:text-accent">Race &amp; Event Numbers</Link></li>
            <li><Link href="/products?division=mtb-boards" className="hover:text-accent">MTB Boards</Link></li>
          </ul>
        </div>
        <div>
          <div className="label text-paper/50">Platform</div>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href="/calculator" className="hover:text-accent">Instant price</Link></li>
            <li><Link href="/gallery" className="hover:text-accent">Work gallery</Link></li>
            <li><Link href="/dashboard" className="hover:text-accent">Your account</Link></li>
          </ul>
        </div>
        <div>
          <div className="label text-paper/50">Legal</div>
          <p className="mt-3 text-sm text-paper/60">VAT-inclusive pricing. Secure checkout. Transactional, no subscriptions.</p>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-paper/40">
        © {new Date().getFullYear()} Digital Heroes — Sample build for PRD assessment.
      </div>
    </footer>
  );
}
