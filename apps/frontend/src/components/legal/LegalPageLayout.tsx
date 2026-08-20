import Link from "next/link";
import { LandingFooter } from "@/components/landing/LandingFooter";

interface LegalPageLayoutProps {
  title: string;
  meta: string;
  intro: React.ReactNode;
  toc?: React.ReactNode;
  children: React.ReactNode;
}

// Shared shell for standalone legal/content pages (Terms, Privacy, and future
// Support/Account-Deletion pages) — public, unauthenticated, reachable from the
// pre-auth Register screen, so this must never sit behind proxy.ts's auth guard.
export function LegalPageLayout({ title, meta, intro, toc, children }: LegalPageLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-base)]">
      <header className="fixed inset-x-0 top-0 z-50 h-[72px] border-b border-white/8 bg-[var(--color-base)] px-6">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/lyftrr-wordmark-tm.png" alt="Lyftrr" className="h-6 w-auto object-contain" />
          </Link>
          <Link
            href="/auth/register"
            className="font-outfit text-sm text-text-secondary transition-colors hover:text-white"
          >
            ← Back to sign up
          </Link>
        </div>
      </header>

      {/* pt-[72px] clears the fixed header above; the rest (pt-10/14) is the same
          breathing room the page had before the header became fixed */}
      <main className="flex-1 px-6 pt-[112px] pb-10 sm:pt-[128px] sm:pb-14">
        <div className="mx-auto max-w-[860px]">
          <h1 className="font-outfit font-medium text-3xl xl:text-[36px] text-white m-0 mb-2">
            {title}
          </h1>
          <p className="font-urbanist text-sm text-text-muted m-0 mb-8">{meta}</p>

          <div className="font-urbanist text-[15px] leading-relaxed text-text-secondary mb-8">
            {intro}
          </div>

          {toc && (
            <div className="mb-10 rounded-xl border border-divider bg-surface-2 p-5 sm:p-6">
              <p className="font-outfit font-semibold text-sm text-white m-0 mb-3">Contents</p>
              {toc}
            </div>
          )}

          <div className="flex flex-col gap-6">{children}</div>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}

export function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="font-outfit font-medium text-xl xl:text-2xl text-white m-0 mt-4 scroll-mt-[96px]"
    >
      {children}
    </h2>
  );
}

export function H3({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="font-outfit font-medium text-[15px] text-white m-0 -mb-2">{children}</h3>
  );
}

export function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-urbanist text-[15px] leading-relaxed text-text-secondary m-0">{children}</p>
  );
}

export function UL({ children }: { children: React.ReactNode }) {
  return (
    <ul className="font-urbanist text-[15px] leading-relaxed text-text-secondary m-0 pl-5 flex flex-col gap-1.5 list-disc">
      {children}
    </ul>
  );
}

// The source documents use ALL-CAPS spans for statutory liability/warranty
// disclaimers — preserved verbatim (not paraphrased), styled as emphasis
// rather than literally re-cased, since walls of caps are hard to read.
export function Emphasis({ children }: { children: React.ReactNode }) {
  return <span className="font-semibold text-text-primary">{children}</span>;
}

export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-divider">
      <table className="w-full border-collapse font-urbanist text-sm">{children}</table>
    </div>
  );
}

export function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="border-b border-divider bg-surface-2 px-4 py-2.5 text-left font-outfit font-medium text-white">
      {children}
    </th>
  );
}

export function Td({ children }: { children: React.ReactNode }) {
  return (
    <td className="border-b border-divider px-4 py-2.5 align-top text-text-secondary">
      {children}
    </td>
  );
}

export function Toc({ items }: { items: { id: string; label: string }[] }) {
  return (
    <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 font-urbanist text-sm list-decimal pl-5 m-0">
      {items.map((item) => (
        <li key={item.id}>
          <a href={`#${item.id}`} className="text-brand-cyan hover:underline">
            {item.label}
          </a>
        </li>
      ))}
    </ol>
  );
}
