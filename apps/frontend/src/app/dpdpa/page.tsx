import type { Metadata } from "next";
import { LegalPageLayout, H2, P, UL, Emphasis, Toc } from "@/components/legal/LegalPageLayout";
import Link from "next/link";

export const metadata: Metadata = {
  title: "DPDPA Compliance — LYFTRR",
};

const TOC_ITEMS = [
  { id: "what-it-means", label: "1. What the DPDP Act Means for You" },
  { id: "data-fiduciary", label: "2. Lyftrr's Role as Data Fiduciary" },
  { id: "your-rights", label: "3. Your Rights Under the DPDP Act" },
  { id: "consent", label: "4. Consent" },
  { id: "grievance", label: "5. Grievance Officer and Data Protection Board" },
  { id: "full-policy", label: "6. Read the Full Privacy Policy" },
];

// Summary page for the footer's "DPDPA" link — a condensed view of the same
// facts already established in the full Privacy Policy (Sections 1, 4, 5, 11
// there), never a separate source of truth. Anything more detailed points
// back to /privacy rather than being restated or extended here.
export default function DpdpaPage() {
  return (
    <LegalPageLayout
      title="DPDPA Compliance"
      meta="Lyftrr Networks Private Limited · Effective Date: 1 August 2026 · Last Updated: 1 August 2026 · Version 1.0"
      toc={<Toc items={TOC_ITEMS} />}
      intro={
        <P>
          This page summarises how <Emphasis>Lyftrr Networks Private Limited</Emphasis> (&quot;
          <Emphasis>Lyftrr</Emphasis>&quot;), CIN: U63999UP2025PTC227838, complies with the Digital
          Personal Data Protection Act, 2023 (&quot;<Emphasis>DPDP Act</Emphasis>&quot;) when it
          collects and processes your personal data. For the full detail behind every point below,
          see our <Link href="/privacy" className="text-brand-cyan hover:underline">Privacy Policy</Link>.
        </P>
      }
    >
      <section className="flex flex-col gap-3">
        <H2 id="what-it-means">1. What the DPDP Act Means for You</H2>
        <P>
          The DPDP Act is India&apos;s law governing how organisations collect, use, and protect your
          personal data. It gives you specific rights over your data and places specific obligations
          on Lyftrr as the entity that decides how and why your data is processed.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="data-fiduciary">2. Lyftrr&apos;s Role as Data Fiduciary</H2>
        <P>
          Under the DPDP Act, Lyftrr is the &quot;<Emphasis>Data Fiduciary</Emphasis>&quot; for the
          personal data of Risers, Lifters, and visitors to the Lyftrr website and apps. That data
          includes account and identity data, career and professional data, session and payment data,
          and — for Lifters — verification and payout data. What we collect, why, and who we share it
          with is set out in full in Sections 2, 3 and 6 of the Privacy Policy.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="your-rights">3. Your Rights Under the DPDP Act</H2>
        <P>You have the right to:</P>
        <UL>
          <li><Emphasis>Access</Emphasis> a summary of your personal data and how it&apos;s processed.</li>
          <li><Emphasis>Correction and updating</Emphasis> of inaccurate or incomplete data.</li>
          <li><Emphasis>Erasure</Emphasis> of your data once it&apos;s no longer needed, or on withdrawal of consent.</li>
          <li><Emphasis>Grievance redressal</Emphasis> through our Grievance Officer, below.</li>
          <li><Emphasis>Nomination</Emphasis> of someone to exercise these rights on your behalf if you die or become incapacitated.</li>
        </UL>
        <P>
          Exercise any of these through Settings &gt; Privacy in the app, or by emailing
          grievance@lyftrr.com. You can also delete your account and data directly at{" "}
          <Emphasis>lyftrr.com/delete-account</Emphasis>.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="consent">4. Consent</H2>
        <P>
          We ask for your consent through a clear affirmative action, with an itemised notice, at
          sign-up and at each specific collection point — never a pre-ticked box, and never as a
          condition for using features that don&apos;t need that data. You can withdraw consent at any
          time from Settings &gt; Privacy or by emailing grievance@lyftrr.com; this stops the related
          processing going forward, though it won&apos;t undo processing already completed.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="grievance">5. Grievance Officer and Data Protection Board</H2>
        <P>
          <Emphasis>Grievance Officer:</Emphasis> Dipti Kaushal, Director of Admin &amp; Ops —
          grievance@lyftrr.com. We acknowledge privacy complaints within 24 hours and resolve them
          within 15 days or sooner where the law requires. If you&apos;re not satisfied with our
          response, you can complain to the <Emphasis>Data Protection Board of India</Emphasis> through
          its complaints portal.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="full-policy">6. Read the Full Privacy Policy</H2>
        <P>
          This page is a summary. The complete Privacy Policy — including what we collect, our AI
          processing, data retention periods, and cross-border transfers — is at{" "}
          <Link href="/privacy" className="text-brand-cyan hover:underline">lyftrr.com/privacy</Link>.
        </P>
      </section>
    </LegalPageLayout>
  );
}
