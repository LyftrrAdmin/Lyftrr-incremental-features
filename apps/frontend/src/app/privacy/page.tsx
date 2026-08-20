import type { Metadata } from "next";
import { LegalPageLayout, H2, H3, P, UL, Emphasis, Table, Th, Td, Toc } from "@/components/legal/LegalPageLayout";

export const metadata: Metadata = {
  title: "Privacy Policy — LYFTRR",
};

const TOC_ITEMS = [
  { id: "who-this-covers", label: "1. Who This Policy Covers" },
  { id: "data-we-collect", label: "2. Personal Data We Collect" },
  { id: "purposes", label: "3. Purposes For Which We Use Your Data" },
  { id: "consent", label: "4. Consent and How to Withdraw It" },
  { id: "your-rights", label: "5. Your Rights" },
  { id: "who-we-share-with", label: "6. Who We Share Your Data With" },
  { id: "cross-border", label: "7. Cross-Border Transfers" },
  { id: "retention", label: "8. Data Retention" },
  { id: "cookies", label: "9. Cookies and Tracking" },
  { id: "security", label: "10. How We Protect Your Data" },
  { id: "grievances", label: "11. Grievances and Contact" },
  { id: "changes", label: "12. Changes to This Policy" },
];

export default function PrivacyPage() {
  return (
    <LegalPageLayout
      title="Privacy Policy"
      meta="Lyftrr Networks Private Limited · Effective Date: 1 August 2026 · Last Updated: 1 August 2026 · Version 1.0"
      toc={<Toc items={TOC_ITEMS} />}
      intro={
        <div className="flex flex-col gap-4">
          <P>
            This Privacy Policy explains how <Emphasis>Lyftrr Networks Private Limited</Emphasis>{" "}
            (&quot;<Emphasis>Lyftrr</Emphasis>&quot;, &quot;<Emphasis>we</Emphasis>&quot;,
            &quot;<Emphasis>us</Emphasis>&quot;), CIN: U63999UP2025PTC227838, registered office at
            9246, 24th Floor, Tower 9, ATS Happytrails, NEPZ Post Office, Greater Noida, District
            Gautam Buddha Nagar, Uttar Pradesh 201305, India, collects, uses, shares, and protects
            your personal data when you use the Lyftrr website (lyftrr.com), mobile applications, and
            related services (the &quot;<Emphasis>Platform</Emphasis>&quot;). Lyftrr is the &quot;Data
            Fiduciary&quot; for your personal data under the Digital Personal Data Protection Act,
            2023 (&quot;<Emphasis>DPDP Act</Emphasis>&quot;).
          </P>
          <P>
            This Policy is available in English, and on request in any language listed in the Eighth
            Schedule to the Constitution of India. Short-form notices will also appear at the points
            where we collect your data; those notices and this Policy together form our privacy
            notice to you. This Policy should be read with our Terms and Conditions
            (lyftrr.com/terms).
          </P>
        </div>
      }
    >
      <section className="flex flex-col gap-3">
        <H2 id="who-this-covers">1. Who This Policy Covers</H2>
        <P>
          This Policy applies to Risers (career seekers), Lifters (mentors), webinar and event
          attendees, and visitors to our website and apps. Some sections apply only to Lifters (in
          particular Sections 3.3 and 6.4 on payout, PAN, and tax data). If you hold both a Riser and
          a Lifter profile, they operate under a single account: information common to both (such as
          your identity, contact details, and professional background) is shared between your two
          profiles, while role-specific data (such as payout details) is used only for the relevant
          role.
        </P>
        <P>
          The Platform is intended for persons aged <Emphasis>18 and over</Emphasis>{" "}only. We do not
          knowingly collect personal data of children. If we learn that data of a person under 18 has
          been collected, we will delete it. We do not undertake tracking, behavioural monitoring, or
          targeted advertising directed at children.
        </P>
      </section>

      <section className="flex flex-col gap-4">
        <H2 id="data-we-collect">2. Personal Data We Collect</H2>

        <div className="flex flex-col gap-2">
          <H3>2.1 Data you provide to us</H3>
          <UL>
            <li>
              <Emphasis>Account and identity data:</Emphasis>{" "}name, email address, mobile number,
              password, date of birth, gender (optional), profile photograph, city and state,
              preferred languages.
            </li>
            <li>
              <Emphasis>Career and professional data:</Emphasis>{" "}education, qualifications,
              certifications, employment history, current role and organisation, skills, salary band
              (where you choose to provide it), career aspirations, goals, constraints and preferences
              you share for trajectory generation (including learning budget, weekly time
              availability, and learning preferences), assessment or questionnaire responses,
              periodic check-in responses, resume or profile documents you upload, and documents,
              links, and notes you upload as evidence of milestone completion. Some questionnaire
              fields are free-text: please do not enter sensitive personal information (such as
              health, caste, or religious details) in free-text fields; whatever you choose to write
              there is processed only to personalise your trajectory and roadmap.
            </li>
            <li>
              <Emphasis>Content and interaction data:</Emphasis>{" "}posts, articles, comments, reviews,
              ratings, questions, messages you send through the Platform, webinar chat and Q&amp;A,
              session booking details, feedback, and support requests.
            </li>
            <li>
              <Emphasis>Session and event data:</Emphasis>{" "}bookings, attendance, start and end
              times, completion status, and, for webinars/workshops/masterclasses that are recorded
              (with notice), the recording of the event including your audio, video, and chat
              participation. 1-on-1 mentorship Sessions are not recorded by Lyftrr; if recording
              features are introduced, they will operate only with prior notice and consent.
            </li>
            <li>
              <Emphasis>Payment-related data (Risers):</Emphasis>{" "}transaction amounts, payment
              method type, payment status, billing details, and invoices.{" "}
              <Emphasis>We do not collect or store your full card number, CVV, or UPI PIN.</Emphasis>{" "}
              Payment instruments are collected and processed directly by RBI-authorised payment
              aggregators and app store billing systems; card storage, where you opt for it, is by
              way of tokenization with the payment aggregator or card network.
            </li>
            <li>
              <Emphasis>Lifter verification and payout data (Lifters only):</Emphasis>{" "}identity
              documents and KYC information, credential and employment proof, professional title,
              expertise areas, mentoring experience, session offerings and pricing, availability, the
              name and contact details of a professional reference you nominate for verification
              (you are responsible for obtaining that person&apos;s consent before sharing their
              details with us), bank account details, <Emphasis>Permanent Account Number (PAN)</Emphasis>{" "}
              and, where applicable, Aadhaar-linkage status of PAN, GSTIN (if registered), and tax
              residency details. Verification and payout data is mandatory for Lifters who wish to
              receive payouts; see Section 3.3 for why.
            </li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>2.2 Data collected automatically</H3>
          <UL>
            <li>
              <Emphasis>Device and technical data:</Emphasis>{" "}device model, operating system, app
              version, device identifiers, IP address, browser type, time zone, and language
              settings.
            </li>
            <li>
              <Emphasis>Usage data:</Emphasis>{" "}pages and screens viewed, features used, trajectory
              and roadmap interactions, search queries and filters, content engagement metrics
              (impressions, likes, saves, comments on your posts and articles), your connections on
              the Platform, session logs, crash reports, and performance data.
            </li>
            <li>
              <Emphasis>Cookies and similar technologies</Emphasis>{" "}on our website, as described in
              Section 9.
            </li>
            <li>
              <Emphasis>Approximate location</Emphasis>{" "}derived from IP address (we do not collect
              precise GPS location).
            </li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>2.3 Data from third parties</H3>
          <UL>
            <li>
              Sign-in providers (Google, LinkedIn, or Apple), if you use social login: name, email,
              and profile photo as authorised by you.
            </li>
            <li>
              <Emphasis>LinkedIn profile import (where you connect LinkedIn):</Emphasis>{" "}your role,
              company, experience, and related profile information, imported to autofill your Lyftrr
              profile. You can review and edit imported data before it is saved. For Lifters,
              LinkedIn profile data is also cross-referenced against the details you provide as part
              of credential verification.
            </li>
            <li>Payment aggregators and app stores: payment confirmation and subscription status.</li>
            <li>Verification service providers (for Lifters): results of credential and identity checks.</li>
            <li>Referral or partner programmes (such as college partnerships), where you register through them.</li>
          </UL>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <H2 id="purposes">3. Purposes For Which We Use Your Data</H2>
        <P>
          We process your personal data for the following specified purposes, on the basis of your
          consent given at sign-up or at the relevant collection point, or as otherwise permitted by
          law. Each purpose is listed separately so you know exactly what you are consenting to:
        </P>

        <div className="flex flex-col gap-2">
          <H3>3.1 Core service purposes</H3>
          <UL>
            <li>Creating and managing your account, and authenticating you.</li>
            <li>
              <Emphasis>Generating AI Content for you:</Emphasis>{" "}your career and professional data,
              goals, and usage patterns are processed by our artificial intelligence systems
              (including third-party AI service providers listed in Section 6) to generate your
              career trajectory, adaptive roadmap, Pulse insights, and related suggestions. AI
              Content is machine-generated guidance, not professional advice.
            </li>
            <li>
              <Emphasis>Personalisation and recommendations:</Emphasis>{" "}we analyse your profile,
              stated goals, and Platform activity to recommend relevant Lifters, sessions, webinars,
              content, and next steps, and to adapt your roadmap as you progress. You may limit
              personalisation through your settings, though core features (such as trajectory
              generation) inherently require processing of the data you provide for them.
            </li>
            <li>
              Enabling discovery and booking of Lifters, conducting Sessions and events, messaging,
              community features, and progress tracking.
            </li>
            <li>
              Processing payments, managing the escrow-protected session fee flow, subscriptions and
              free trials, and issuing invoices and receipts.
            </li>
            <li>
              Providing customer support and resolving disputes between users, including reviewing
              relevant booking, payment, and communication records where a dispute is raised.
            </li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>3.2 Communications purposes</H3>
          <UL>
            <li>
              <Emphasis>Service communications</Emphasis>{" "}(always sent): booking confirmations,
              session reminders, payment receipts, security alerts, and material changes to terms or
              policies.
            </li>
            <li>
              <Emphasis>Promotional communications (with your consent, which you may withdraw at
              any time):</Emphasis>{" "}we may use your name, contact details, and Platform activity to
              send you offers, new feature announcements, event invitations, newsletters, and other
              marketing about Lyftrr&apos;s own products and services, via email, SMS, WhatsApp, push
              notification, or in-app message.{" "}
              <Emphasis>You can opt out of promotional communications at any time</Emphasis>, per
              channel, through your notification settings, the unsubscribe link in emails, or by
              writing to grievance@lyftrr.com. Opting out does not affect service communications. We
              do not sell your personal data, and we do not send you third-party marketing without
              separate consent.
            </li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>3.3 Lifter payout and tax purposes (Lifters only)</H3>
          <UL>
            <li>Verifying your identity and credentials before you may accept bookings.</li>
            <li>Completing KYC required by our payment aggregators under RBI directions.</li>
            <li>
              <Emphasis>Processing payouts and complying with tax law:</Emphasis>{" "}we collect your
              PAN and bank details because, as an e-commerce operator facilitating payments to you,
              Lyftrr is required under the Income-tax law to deduct tax at source (TDS) on amounts
              payable to you and to report these deductions against your PAN. Where a valid PAN
              (linked to Aadhaar where required) is not provided, the law requires deduction at a
              higher rate. We also use this data for GST-related collection and reporting obligations
              where applicable, and to issue TDS certificates and statements.
            </li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>3.4 Safety, integrity and legal purposes</H3>
          <UL>
            <li>
              Detecting and preventing fraud, credential misrepresentation, payment abuse,
              circumvention, spam, and violations of our Terms.
            </li>
            <li>Moderating content and handling grievances, including under the IT Rules, 2021.</li>
            <li>Complying with applicable law, court orders, and lawful requests from government authorities.</li>
            <li>
              Improving the Platform: debugging, analytics, research, and service improvement, using
              aggregated or de-identified data wherever feasible.{" "}
              <Emphasis>
                We may use your personal data
              </Emphasis>{" "}
              (including your profile, career information, platform activity, and content you post
              publicly){" "}
              <Emphasis>
                to improve and train the AI systems that power trajectories, personalisation,
                recommendations, and the relevance of communications on the Platform. We do not use
                the content of your private 1-on-1 messages or your mentorship sessions to train AI
                models without your specific consent.
              </Emphasis>
            </li>
          </UL>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="consent">4. Consent and How to Withdraw It</H2>
        <P>
          4.1. We collect your consent through clear affirmative action at sign-up and at specific
          collection points, accompanied by an itemised notice. We do not use pre-ticked boxes or
          make consent to non-essential processing a condition of using the Platform.
        </P>
        <P>
          4.2. <Emphasis>You may withdraw your consent at any time</Emphasis>, with effect for the
          future, as easily as you gave it: through your account settings (Settings &gt; Privacy), or
          by writing to grievance@lyftrr.com. Withdrawal does not affect the lawfulness of processing
          already carried out. If you withdraw consent for processing that is necessary to provide
          the Platform (for example, processing your career data to generate your trajectory), the
          corresponding features will stop being available to you.
        </P>
        <P>
          4.3. Once the system of registered Consent Managers under the DPDP Act is operational, you
          will also be able to give, manage, review, and withdraw consent through a Consent Manager
          registered with the Data Protection Board of India.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="your-rights">5. Your Rights</H2>
        <P>Under the DPDP Act, you have the right to:</P>
        <UL>
          <li>
            <Emphasis>Access:</Emphasis>{" "}obtain a summary of your personal data being processed and
            the processing activities undertaken.
          </li>
          <li>
            <Emphasis>Correction and updating:</Emphasis>{" "}have inaccurate or incomplete data
            corrected, completed, or updated.
          </li>
          <li>
            <Emphasis>Erasure:</Emphasis>{" "}have your personal data erased when it is no longer
            necessary for the specified purpose, or on withdrawal of consent, unless retention is
            required by law.
          </li>
          <li>
            <Emphasis>Grievance redressal:</Emphasis>{" "}have your privacy grievances addressed through
            the mechanism in Section 11.
          </li>
          <li>
            <Emphasis>Nomination:</Emphasis>{" "}nominate another individual to exercise your rights in
            the event of your death or incapacity (Settings &gt; Privacy &gt; Nominee).
          </li>
        </UL>
        <P>
          You can exercise these rights through Settings &gt; Privacy in the app, or by emailing
          grievance@lyftrr.com from your registered email address. We will verify your identity
          before acting on a request and will respond within the timelines prescribed by law, and in
          any event within 90 days. If you are not satisfied with our response, you have the right to
          complain to the <Emphasis>Data Protection Board of India</Emphasis>{" "}through its complaints
          portal.
        </P>
        <P>
          <Emphasis>Account and data deletion:</Emphasis>{" "}you can delete your account and associated
          data at any time from Settings &gt; Account &gt; Delete Account in the app, or without
          reinstalling the app at <Emphasis>lyftrr.com/delete-account</Emphasis>. Deletion is subject
          to the retention rules in Section 8.
        </P>
      </section>

      <section className="flex flex-col gap-4">
        <H2 id="who-we-share-with">6. Who We Share Your Data With</H2>
        <P>
          We do not sell your personal data. We share it only as described below, with parties bound
          by contractual and legal safeguards:
        </P>

        <div className="flex flex-col gap-2">
          <H3>6.1 Other users, as part of the service</H3>
          <UL>
            <li>
              Your profile information (name, photo, headline, and career highlights you choose to
              display) is visible to other users as configured in your settings.
            </li>
            <li>
              When you book a Session, relevant booking details and the context you choose to share
              are visible to the Lifter, and vice versa. Content you post publicly (posts, articles,
              comments, reviews) is visible to other users.
            </li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>6.2 Service providers (Data Processors)</H3>
          <UL>
            <li>
              <Emphasis>Payment aggregators and billing:</Emphasis>{" "}Razorpay (RBI-authorised payment
              aggregator), Google Play Billing, and Apple In-App Purchase, for payments, the escrow
              flow, subscriptions, and payouts.
            </li>
            <li>
              <Emphasis>Cloud hosting and infrastructure:</Emphasis>{" "}Google Cloud Platform, for
              storage and computing.
            </li>
            <li>
              <Emphasis>Video infrastructure</Emphasis>{" "}for in-app sessions and webinars: 100ms.
            </li>
            <li>
              <Emphasis>AI processing:</Emphasis>{" "}Google Cloud (Vertex AI, including Gemini models),
              which processes data to generate trajectories, roadmaps, and insights.
            </li>
            <li>
              <Emphasis>Analytics, crash reporting, and notification services</Emphasis>{" "}engaged
              from time to time; the specific providers will be named in the next revision of this
              Policy.
            </li>
            <li><Emphasis>Credential and identity verification providers</Emphasis>{" "}for Lifter checks.</li>
            <li><Emphasis>Communication providers</Emphasis>{" "}for email, SMS, and WhatsApp delivery.</li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>6.3 Legal, tax and government</H3>
          <UL>
            <li>Tax authorities: TDS reporting against Lifter PANs, GST reporting, and statutory filings.</li>
            <li>Law enforcement, courts, and government bodies, where required by applicable law or valid legal process.</li>
            <li>Professional advisers (auditors, lawyers) under confidentiality obligations.</li>
          </UL>
        </div>

        <div className="flex flex-col gap-2">
          <H3>6.4 Business changes</H3>
          <UL>
            <li>
              In connection with a merger, acquisition, restructuring, or sale of assets, personal
              data may be transferred to the successor entity, subject to this Policy and applicable
              law, with notice to you.
            </li>
          </UL>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="cross-border">7. Cross-Border Transfers</H2>
        <P>
          Our primary infrastructure is Google Cloud Platform, and your personal data is stored and
          processed primarily in India. Certain services (such as AI processing, analytics, or
          message delivery) may involve processing in other jurisdictions through the providers
          listed in Section 6. Where personal data is transferred outside India (for example, to
          cloud or AI service providers), we do so in accordance with Section 16 of the DPDP Act and
          any restrictions or conditions notified by the Central Government, and we require our
          providers to protect it to standards no less protective than this Policy.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="retention">8. Data Retention</H2>
        <Table>
          <thead>
            <tr>
              <Th>Data category</Th>
              <Th>Retention period</Th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <Td>Account, profile, and career data</Td>
              <Td>For the life of your account; deleted or anonymised within 30 days of account deletion or a valid erasure request, except as below</Td>
            </tr>
            <tr>
              <Td>AI trajectory and roadmap data</Td>
              <Td>Same as account data; regenerated content replaces prior versions</Td>
            </tr>
            <tr>
              <Td>Messages and community content</Td>
              <Td>Until you delete them or your account; content shared with other users may remain visible to those users; public content may be anonymised rather than deleted</Td>
            </tr>
            <tr>
              <Td>Payment, invoice, payout, TDS and tax records</Td>
              <Td>Retained for the period required by tax, accounting, and company law (generally 8 years), even after account deletion</Td>
            </tr>
            <tr>
              <Td>KYC records (Lifters)</Td>
              <Td>As required by applicable KYC and payment regulations after the relationship ends</Td>
            </tr>
            <tr>
              <Td>Event recordings (webinars etc.)</Td>
              <Td>For the period stated at the event, or until no longer needed for the stated purpose</Td>
            </tr>
            <tr>
              <Td>Grievance, dispute and safety records</Td>
              <Td>For the period necessary to resolve the matter and as required by the IT Rules and other law</Td>
            </tr>
            <tr>
              <Td>Technical logs and analytics</Td>
              <Td>12 months, then deleted or aggregated</Td>
            </tr>
          </tbody>
        </Table>
        <P>
          When your personal data is no longer necessary for its specified purpose and no legal
          retention requirement applies, we erase it and cause our processors to erase it. Where a
          notified user-threshold retention rule under the DPDP Rules applies to us, we will comply
          with the prescribed timelines and advance notification requirements.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="cookies">9. Cookies and Tracking</H2>
        <P>
          Our website uses cookies and similar technologies for: (a) essential functions (login,
          security, load balancing) which cannot be disabled; (b) preferences; and (c) analytics and
          performance measurement, which are used only with your consent, managed through the cookie
          banner and Settings. We honour your choices and do not use cookies for third-party
          behavioural advertising. Our mobile apps use device identifiers for equivalent purposes as
          disclosed in the app stores&apos; data safety sections.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="security">10. How We Protect Your Data</H2>
        <P>
          We implement reasonable security safeguards appropriate to the nature of the data,
          including encryption of data in transit, encryption at rest for sensitive data, access
          controls and role-based access, logging and monitoring, segregation of payment flows to
          RBI-authorised aggregators, secure development practices, and contractual security
          obligations on processors. No system is perfectly secure; you should also protect your
          credentials and report suspected compromise to support@lyftrr.com.
        </P>
        <P>
          <Emphasis>Breach notification:</Emphasis>{" "}in the event of a personal data breach, we will
          notify affected users without delay in plain language, describing the nature of the breach,
          likely consequences, mitigation undertaken, and steps you can take, and will notify the
          Data Protection Board of India within the timelines prescribed under the DPDP Rules
          (including a detailed report within 72 hours).
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="grievances">11. Grievances and Contact</H2>
        <P>
          <Emphasis>Privacy queries and rights requests:</Emphasis>{" "}grievance@lyftrr.com
        </P>
        <P>
          <Emphasis>Grievance Officer</Emphasis>{" "}(under the IT Act/Rules, the Consumer Protection
          (E-Commerce) Rules, 2020, and for DPDP grievances):
          <br />
          Name: Dipti Kaushal
          <br />
          Designation: Director of Admin &amp; Ops
          <br />
          Email: grievance@lyftrr.com
          <br />
          Address: Lyftrr Networks Private Limited, 9246, 24th Floor, Tower 9, ATS Happytrails, NEPZ
          Post Office, Greater Noida, District Gautam Buddha Nagar, Uttar Pradesh 201305, India
        </P>
        <P>
          We will acknowledge complaints within 24 hours (48 hours for consumer complaints under the
          E-Commerce Rules, with a ticket number) and resolve them within 15 days or such shorter
          period as applicable law prescribes. If you are not satisfied, you may complain to the{" "}
          <Emphasis>Data Protection Board of India</Emphasis>{" "}(for personal data matters) or approach
          any other competent authority or consumer forum.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="changes">12. Changes to This Policy</H2>
        <P>
          We may update this Policy from time to time. Material changes will be notified through the
          Platform or by email before they take effect, and the &quot;Last Updated&quot; date will be
          revised. We will also remind you of this Policy periodically (at least once a year). Where
          a change involves a new purpose of processing, we will seek your consent as required by
          law. Previous versions will be available on request.
        </P>
      </section>
    </LegalPageLayout>
  );
}
