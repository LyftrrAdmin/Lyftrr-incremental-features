import Link from "next/link";

const LINKS = {
  Product: [
    { label: "Discover", href: "/product/discover" },
    { label: "Rise", href: "/product/rise" },
    { label: "For a Riser", href: "/product/for-a-riser" },
    { label: "For a Lifter", href: "/product/for-a-lifter" },
    { label: "Roadmap", href: "/product/roadmap" },
  ],
  Company: [
    { label: "About", href: "/about" },
    { label: "Blog", href: "/blog" },
    { label: "Careers", href: "/careers" },
    { label: "Contact", href: "/contact" },
  ],
  Legal: [
    { label: "Privacy", href: "/privacy" },
    { label: "Terms", href: "/terms" },
    { label: "GDPR", href: "/gdpr" },
    { label: "DPDPA", href: "/dpdpa" },
  ],
};

export function LandingFooter() {
  return (
    <footer className="w-full border-t border-white/8 bg-[var(--color-dash-header-bg)] px-6 py-12">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 sm:grid-cols-4">
          {/* Brand */}
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="mb-2 h-6 w-auto object-contain" />
            <p className="text-xs leading-relaxed text-[var(--color-dash-text-dim)]">
              AI-powered career growth.<br />Built for India&apos;s professionals.
            </p>
          </div>

          {/* Link columns */}
          {Object.entries(LINKS).map(([category, links]) => (
            <div key={category}>
              <p className="mb-3 text-xs font-bold uppercase tracking-widest text-[var(--color-dash-text-dim)]">
                {category}
              </p>
              <ul className="space-y-2">
                {links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="inline-flex items-center py-3 text-sm text-[var(--color-dash-text-body)] hover:text-white transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 border-t border-white/8 pt-6 text-center text-xs text-[var(--color-dash-text-dim)]">
          © 2026 LYFTRR · lyftrr.com
        </div>
      </div>
    </footer>
  );
}
