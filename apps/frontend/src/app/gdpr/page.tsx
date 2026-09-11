import type { Metadata } from "next";
import { LegalPageLayout, H2, P, UL, Emphasis, Toc } from "@/components/legal/LegalPageLayout";
import Link from "next/link";

export const metadata: Metadata = {
  title: "GDPR Compliance — LYFTRR",
};

const TOC_ITEMS = [
  { id: "who-this-covers", label: "1. Who This Page Covers" },
  { id: "controller", label: "2. Lyftrr's Role as Data Controller" },
  { id: "legal-bases", label: "3. Legal Bases For Processing" },
  { id: "your-rights", label: "4. Your Rights Under the GDPR" },
  { id: "cross-border", label: "5. International Data Transfers" },
  { id: "complaints", label: "6. Grievance Officer and Supervisory Authorities" },
  { id: "full-policy", label: "7. Read the Full Privacy Policy" },
];

// Summary page for the footer's "GDPR" link — a condensed view of the same
// facts already established in the full Privacy Policy (Sections 1, 3, 5, 6,
// 7, 11 there), reframed under GDPR's own terminology (Controller, legal
// bases, Data Subject Rights) for the EU/EEA/UK individuals it applies to.
// Never a separate source of truth — anything more detailed points back to
// /privacy rather than being restated or extended here.
export default function GdprPage() {
  return (
    <LegalPageLayout
      title="GDPR Compliance"
      meta="Lyftrr Networks Private Limited · Effective Date: 1 August 2026 · Last Updated: 1 August 2026 · Version 1.0"
      toc={<Toc items={TOC_ITEMS} />}
      intro={
        <P>
          This page summarises how <Emphasis>Lyftrr Networks Private Limited</Emphasis> (&quot;
          <Emphasis>Lyftrr</Emphasis>&quot;), CIN: U63999UP2025PTC227838, complies with the EU General
          Data Protection Regulation (Regulation (EU) 2016/679, the &quot;<Emphasis>GDPR</Emphasis>&quot;)
          — and, where applicable, the UK GDPR — for the personal data of individuals it covers. For the
          full detail behind every point below, see our{" "}
          <Link href="/privacy" className="text-brand-cyan hover:underline">Privacy Policy</Link>.
        </P>
      }
    >
      <section className="flex flex-col gap-3">
        <H2 id="who-this-covers">1. Who This Page Covers</H2>
        <P>
          The GDPR protects individuals located in the European Economic Area (EEA) and, under the UK
          GDPR, the United Kingdom. Lyftrr is based in India and primarily serves users in India, but the
          GDPR can still apply to us where we process the personal data of an EEA/UK-based individual — for
          example, someone who visits our website or creates an account while located there. Where that is
          the case, this page and the rights below apply to that processing, in addition to (not instead
          of) the protections described in our Privacy Policy, which apply to every user regardless of
          location.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="controller">2. Lyftrr&apos;s Role as Data Controller</H2>
        <P>
          For the personal data covered by this page, Lyftrr Networks Private Limited, registered office
          at 9246, 24th Floor, Tower 9, ATS Happytrails, NEPZ Post Office, Greater Noida, District Gautam
          Buddha Nagar, Uttar Pradesh 201305, India, is the &quot;<Emphasis>Data Controller</Emphasis>&quot;
          — the entity that decides how and why your personal data is processed. What we collect, why, and
          who we share it with is set out in full in Sections 2, 3 and 6 of the Privacy Policy; nothing
          about what is collected changes under this page, only the legal framework and rights that apply
          to it.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="legal-bases">3. Legal Bases For Processing</H2>
        <P>The GDPR requires us to identify a lawful basis for each purpose we process your data for. Ours are:</P>
        <UL>
          <li>
            <Emphasis>Consent</Emphasis> — for optional processing such as promotional communications,
            withdrawable at any time (Settings &gt; Privacy, or emailing grievance@lyftrr.com), with no
            effect on processing already carried out.
          </li>
          <li>
            <Emphasis>Performance of a contract</Emphasis> — processing needed to actually provide the
            Platform you signed up for: creating your account, generating your career trajectory,
            enabling bookings and sessions, processing payments.
          </li>
          <li>
            <Emphasis>Legal obligation</Emphasis> — where we must retain or disclose data to comply with
            applicable law (for example, tax and KYC records for Lifter payouts).
          </li>
          <li>
            <Emphasis>Legitimate interests</Emphasis> — for purposes like fraud prevention, service
            improvement, and de-identified analytics, balanced against your rights and never overriding
            them; you can object to processing on this basis (Section 4 below).
          </li>
        </UL>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="your-rights">4. Your Rights Under the GDPR</H2>
        <P>As a Data Subject, you have the right to:</P>
        <UL>
          <li><Emphasis>Access</Emphasis> a copy of the personal data we hold about you.</li>
          <li><Emphasis>Rectification</Emphasis> of inaccurate or incomplete data.</li>
          <li><Emphasis>Erasure</Emphasis> (&quot;right to be forgotten&quot;) of your data once it&apos;s no longer needed, or on withdrawal of consent, subject to our legal retention obligations (Section 8 of the Privacy Policy).</li>
          <li><Emphasis>Restriction of processing</Emphasis> in certain circumstances, such as while a dispute about accuracy is resolved.</li>
          <li><Emphasis>Data portability</Emphasis> — receiving the data you provided to us in a structured, commonly-used, machine-readable format, or having it transmitted to another controller where technically feasible.</li>
          <li><Emphasis>Objection</Emphasis> to processing based on legitimate interests, and to direct marketing at any time.</li>
          <li><Emphasis>Rights related to automated decision-making</Emphasis> — our AI-generated trajectories, roadmaps and recommendations are decision-support, not automated decisions with legal or similarly significant effect on you; you are always free to disregard, edit, or regenerate them, and no account, booking, or payout decision is made by automated means alone.</li>
          <li><Emphasis>Withdraw consent</Emphasis> at any time, with no effect on the lawfulness of processing carried out before withdrawal.</li>
        </UL>
        <P>
          Exercise any of these through Settings &gt; Privacy in the app, or by emailing
          grievance@lyftrr.com. We will verify your identity before acting on a request and will respond
          within one month (extendable by two further months for complex requests, with notice to you), as
          required by the GDPR. You can also delete your account and data directly at{" "}
          <Emphasis>lyftrr.com/delete-account</Emphasis>.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="cross-border">5. International Data Transfers</H2>
        <P>
          Our primary infrastructure is Google Cloud Platform, and personal data is stored and processed
          primarily in India. Certain services (AI processing, analytics, message delivery) may involve
          processing in other jurisdictions through the providers listed in Section 6 of the Privacy
          Policy. Where personal data of an EEA/UK individual is transferred outside those regions, we rely
          on appropriate safeguards recognised under the GDPR (such as the European Commission&apos;s
          Standard Contractual Clauses) and require our providers to protect it to standards no less
          protective than this page and the Privacy Policy describe.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="complaints">6. Grievance Officer and Supervisory Authorities</H2>
        <P>
          <Emphasis>Grievance Officer:</Emphasis> Dipti Kaushal, Director of Admin &amp; Ops —
          grievance@lyftrr.com. We acknowledge privacy complaints within 24 hours and aim to resolve them
          within 15 days. If you are not satisfied with our response, and the GDPR applies to your data,
          you also have the right to lodge a complaint with the supervisory authority in your EEA/UK member
          state of residence, work, or where the alleged infringement occurred.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="full-policy">7. Read the Full Privacy Policy</H2>
        <P>
          This page is a summary. The complete Privacy Policy — including what we collect, our AI
          processing, data retention periods, and cookies — is at{" "}
          <Link href="/privacy" className="text-brand-cyan hover:underline">lyftrr.com/privacy</Link>. For
          how the same data practices are framed under India&apos;s own data protection law, see{" "}
          <Link href="/dpdpa" className="text-brand-cyan hover:underline">lyftrr.com/dpdpa</Link>.
        </P>
      </section>
    </LegalPageLayout>
  );
}
