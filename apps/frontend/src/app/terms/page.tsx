import type { Metadata } from "next";
import { LegalPageLayout, H2, P, UL, Emphasis, Table, Th, Td, Toc } from "@/components/legal/LegalPageLayout";

export const metadata: Metadata = {
  title: "Terms and Conditions — LYFTRR",
};

const TOC_ITEMS = [
  { id: "definitions", label: "1. Definitions" },
  { id: "eligibility", label: "2. Eligibility and Account Registration" },
  { id: "nature-of-platform", label: "3. Nature of the Platform and Lyftrr's Role" },
  { id: "ai-content", label: "4. AI-Generated Content: Career Trajectories, Roadmaps and Insights" },
  { id: "subscriptions", label: "5. Subscriptions, Free Trial and Billing" },
  { id: "booking-sessions", label: "6. Booking Mentorship Sessions and Session Payments" },
  { id: "cancellations", label: "7. Cancellations, No-Shows, Rescheduling and Refunds" },
  { id: "lifter-terms", label: "8. Terms Applicable to Lifters (Mentors)" },
  { id: "payouts", label: "9. Payouts to Lifters, Taxes and Withholding" },
  { id: "non-circumvention", label: "10. Non-Circumvention" },
  { id: "user-content", label: "11. User Content, Community Features and Conduct" },
  { id: "prohibited", label: "12. Prohibited Content and Activities" },
  { id: "sessions-recordings", label: "13. Sessions, Webinars and Recordings" },
  { id: "ip", label: "14. Intellectual Property" },
  { id: "third-party", label: "15. Third-Party Services" },
  { id: "warranties", label: "16. Disclaimers of Warranties" },
  { id: "liability", label: "17. Limitation of Liability" },
  { id: "indemnification", label: "18. Indemnification" },
  { id: "suspension", label: "19. Suspension and Termination" },
  { id: "grievance", label: "20. Grievance Redressal" },
  { id: "governing-law", label: "21. Governing Law and Dispute Resolution" },
  { id: "general", label: "22. General Provisions" },
];

export default function TermsPage() {
  return (
    <LegalPageLayout
      title="Terms and Conditions"
      meta="Lyftrr Networks Private Limited · Effective Date: 1 August 2026 · Last Updated: 1 August 2026 · Version 1.0"
      toc={<Toc items={TOC_ITEMS} />}
      intro={
        <div className="flex flex-col gap-4">
          <P>
            These Terms and Conditions (&quot;<Emphasis>Terms</Emphasis>&quot;) govern your access to
            and use of the Lyftrr platform, including our website (lyftrr.com), mobile applications,
            and all related services (collectively, the &quot;<Emphasis>Platform</Emphasis>&quot;),
            operated by <Emphasis>Lyftrr Networks Private Limited</Emphasis>, a company incorporated
            under the Companies Act, 2013 (CIN: U63999UP2025PTC227838), having its registered office
            at 9246, 24th Floor, Tower 9, ATS Happytrails, NEPZ Post Office, Greater Noida, District
            Gautam Buddha Nagar, Uttar Pradesh 201305, India (&quot;<Emphasis>Lyftrr</Emphasis>&quot;,
            &quot;<Emphasis>we</Emphasis>&quot;, &quot;<Emphasis>us</Emphasis>&quot;,
            &quot;<Emphasis>our</Emphasis>&quot;).
          </P>
          <P>
            By creating an account, accessing, or using the Platform, you agree to be bound by these
            Terms and our Privacy Policy (available at lyftrr.com/privacy), which is incorporated
            into these Terms by reference. If you do not agree, do not use the Platform.
          </P>
        </div>
      }
    >
      <section className="flex flex-col gap-3">
        <H2 id="definitions">1. Definitions</H2>
        <P>
          &quot;<Emphasis>Riser</Emphasis>&quot; means a user who accesses the Platform to receive
          career guidance, mentorship, or related services. &quot;<Emphasis>Lifter</Emphasis>&quot;
          means a user who has been onboarded by Lyftrr to offer mentorship sessions, webinars,
          workshops, masterclasses, or other content or services to Risers through the Platform.
          &quot;<Emphasis>Session</Emphasis>&quot; means a scheduled 1-on-1 video interaction between
          a Riser and a Lifter booked through the Platform. &quot;<Emphasis>AI Content</Emphasis>&quot;
          means any output generated wholly or partly by automated or artificial intelligence systems
          on the Platform, including career trajectories, roadmaps, Pulse insights, recommendations,
          and suggestions. &quot;<Emphasis>User Content</Emphasis>&quot; means any content you create,
          upload, post, share, or transmit on the Platform, including profiles, posts, articles,
          comments, messages, questions, reviews, and feedback. &quot;<Emphasis>User</Emphasis>&quot;
          or &quot;<Emphasis>you</Emphasis>&quot; means any Riser or Lifter or other person accessing
          the Platform.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="eligibility">2. Eligibility and Account Registration</H2>
        <P>
          2.1. The Platform is available only to persons who are{" "}
          <Emphasis>18 years of age or older</Emphasis>{" "}and competent to contract under the Indian
          Contract Act, 1872. By using the Platform you represent that you meet these requirements.
          We do not knowingly permit use of the Platform by minors, and we may terminate any account
          we reasonably believe is held by or on behalf of a minor.
        </P>
        <P>
          2.2. You agree to provide accurate, current, and complete information during registration
          and to keep it updated. You are responsible for maintaining the confidentiality of your
          login credentials and for all activities under your account. You must notify us
          immediately at support@lyftrr.com of any unauthorised use of your account.
        </P>
        <P>
          2.3. You may not create an account using another person&apos;s identity, create multiple
          accounts to evade restrictions, or transfer your account to any other person without our
          written consent.
        </P>
        <P>
          2.4. <Emphasis>Dual roles.</Emphasis>{" "}A single account may hold both a Riser profile and a
          Lifter profile. Both profiles belong to the same account holder, information common to both
          (such as your identity and professional background) is shared between them, and your
          obligations under these Terms apply to your conduct in either role.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="nature-of-platform">3. Nature of the Platform and Lyftrr&apos;s Role</H2>
        <P>
          3.1. <Emphasis>Lyftrr is a technology platform and an &quot;intermediary&quot;</Emphasis>{" "}
          within the meaning of Section 2(1)(w) of the Information Technology Act, 2000, entitled to
          the protections of Section 79 of that Act. Lyftrr provides an online marketplace and
          related technology that enables Risers to discover and connect with Lifters, and enables
          Lifters to offer their services. Except for the AI Content and features we provide
          directly, the services rendered in Sessions, webinars, workshops, and masterclasses are
          provided by Lifters, and User Content is provided by Users.
        </P>
        <P>
          3.2. <Emphasis>Lyftrr is not a party to the mentorship relationship</Emphasis>{" "}between a
          Riser and a Lifter. Lyftrr is not an educational institution, a placement or recruitment
          agency, an employer, a labour contractor, a career counselling body, or a professional
          advisory firm, and does not itself provide career, educational, legal, financial, medical,
          or psychological advice.
        </P>
        <P>
          3.3. <Emphasis>Verification is limited.</Emphasis>{" "}Lyftrr conducts a verification process
          on Lifters&apos; stated credentials and professional experience before permitting them to
          accept bookings. However, verification is based on documents and information supplied by
          the Lifter and third-party sources, and Lyftrr does not and cannot warrant or guarantee any
          Lifter&apos;s identity, credentials, competence, conduct, or the quality, accuracy,
          usefulness, or outcome of any advice or service they provide. The designation
          &quot;verified&quot; indicates completion of our onboarding checks and is not an
          endorsement, certification, or guarantee.
        </P>
        <P>
          3.4. <Emphasis>No outcome guarantees.</Emphasis>{" "}Lyftrr does not promise or guarantee any
          outcome from use of the Platform, including any job, interview, admission, promotion,
          salary increase, funding, or other career or business result.
        </P>
        <P>
          3.5. <Emphasis>Not for emergencies.</Emphasis>{" "}The Platform is not intended for emergencies
          or crisis situations, including mental health crises. If you are in crisis, contact
          appropriate emergency or professional services.
        </P>
        <P>
          3.6. Advice, opinions, and information provided by Lifters or other Users, whether in
          Sessions, webinars, posts, articles, comments, or messages, are those of the individual
          providing them and not of Lyftrr. Any reliance you place on such advice, opinions, or
          information is at your own risk.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="ai-content">4. AI-Generated Content: Career Trajectories, Roadmaps and Insights</H2>
        <P>
          4.1. The Platform uses artificial intelligence systems to generate career trajectories,
          adaptive roadmaps, Pulse insights, recommendations (including recommendations of Lifters,
          content, and actions), and other AI Content, based on the information you provide and your
          use of the Platform.
        </P>
        <P>
          4.2. <Emphasis>
            AI Content is machine-generated and probabilistic in nature. It may be inaccurate,
            incomplete, outdated, misleading, or unsuitable for your circumstances.
          </Emphasis>{" "}
          Similar or identical AI Content may be generated for other users, and no exclusivity in
          any trajectory or roadmap is granted to you.
        </P>
        <P>
          4.3. AI Content is provided <Emphasis>for informational and guidance purposes only</Emphasis>.
          It does not constitute professional career counselling, educational, legal, financial, tax,
          medical, or psychological advice, and is not a substitute for advice from a qualified
          professional or for your own judgment.
        </P>
        <P>
          4.4. <Emphasis>
            You must independently evaluate AI Content before relying on it.
          </Emphasis>{" "}
          You agree that you will not treat AI Content as a sole source of truth, and that you will
          apply your own judgment, and where appropriate seek human or professional advice, before
          making decisions that may have a legal, financial, educational, employment, or other
          material impact on you or any other person, including decisions to leave a job, decline or
          accept an offer, choose a course of study, relocate, or make financial commitments.
        </P>
        <P>
          4.5. <Emphasis>No guarantee of results.</Emphasis>{" "}Lyftrr makes no representation that
          following any trajectory, roadmap, insight, or recommendation will lead to any particular
          career outcome.
        </P>
        <P>
          4.6.{" "}
          <Emphasis>
            To the maximum extent permitted by law, your use of and reliance on AI content is at your
            sole risk, and Lyftrr will not be liable for any loss or damage arising from decisions
            made or actions taken in reliance on AI content.
          </Emphasis>
        </P>
        <P>
          4.7. AI features on the Platform are labelled as AI-generated. Where the Platform generates
          any synthetically generated audio, video, or visual content, such content will carry labels
          and embedded identifiers as required under applicable law, and you must not remove, alter,
          or suppress such labels or identifiers.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="subscriptions">5. Subscriptions, Free Trial and Billing</H2>
        <P>
          5.1. The Platform offers a free tier (&quot;<Emphasis>Discover</Emphasis>&quot;) and a paid
          subscription tier (&quot;<Emphasis>Rise</Emphasis>&quot;). Features included in each tier
          are described on the Platform and may be modified prospectively by Lyftrr.
        </P>
        <P>
          5.2. New users may be offered a one-time free trial of Rise for the duration stated at
          sign-up. At the end of the trial, the subscription converts to a paid auto-renewing
          subscription at the then-displayed price unless cancelled before the trial ends.
        </P>
        <P>
          5.3. Subscriptions purchased through our mobile applications are billed through the Google
          Play or Apple App Store billing systems and are governed additionally by the respective
          store&apos;s terms. Subscriptions purchased on our website are billed through our payment
          processor. Prices are stated inclusive or exclusive of GST as indicated at checkout;
          applicable GST will be charged in accordance with law.
        </P>
        <P>
          5.4. Subscriptions renew automatically for successive periods equal to the initial billing
          period until cancelled. You may cancel at any time through your store account settings (for
          store purchases) or Platform settings (for web purchases); cancellation takes effect at the
          end of the current billing period, and{" "}
          <Emphasis>no refunds or credits are provided for partial billing periods</Emphasis>, except
          where required by applicable law or the applicable store&apos;s refund policy.
        </P>
        <P>
          5.5. Subscription prices may be revised prospectively. For auto-renewing subscriptions,
          revised prices apply from the next renewal after notice to you.
        </P>
        <P>
          5.6. Promotional, discounted, or introductory pricing is offered for the period stated in
          the offer and does not create any entitlement to the same price in future periods.
          Promotional credits, if any, have no cash value, are non-transferable, and remain the
          property of Lyftrr.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="booking-sessions">6. Booking Mentorship Sessions and Session Payments</H2>
        <P>
          6.1. Risers may book Sessions with Lifters at the price set by the Lifter and displayed at
          the time of booking. Session fees are payable in Indian Rupees through the payment methods
          available on the Platform (including UPI, cards, net banking, and wallets), processed by
          RBI-authorised payment aggregators. Lyftrr does not itself collect, store, or process your
          full card details; card payments are processed and, where applicable, tokenized by the
          payment aggregator in accordance with RBI directions.
        </P>
        <P>
          6.2. <Emphasis>Escrow-protected flow.</Emphasis>{" "}Session fees paid by a Riser are held in
          accordance with applicable RBI payment aggregator regulations and are released to the
          Lifter only after the Session is completed, subject to Section 7 (Cancellations and
          Refunds) and Section 9 (Payouts). This protects both parties: the Lifter is assured the fee
          has been collected, and the Riser is assured the fee is not released for an undelivered
          Session.
        </P>
        <P>
          6.3. Applicable GST and statutory levies will be added to or collected from payments as
          required by law. Lyftrr may issue invoices and receipts electronically.
        </P>
        <P>
          6.4. <Emphasis>Chargebacks.</Emphasis>{" "}Raising a payment chargeback without first using the
          refund and grievance mechanisms in these Terms, or raising a fraudulent or abusive
          chargeback, may result in suspension or termination of your account and recovery of related
          amounts and costs.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="cancellations">7. Cancellations, No-Shows, Rescheduling and Refunds</H2>
        <P>
          7.1. Sessions are confirmed instantly on payment; there is no acceptance step by the
          Lifter. The applicable refund amount is displayed to you before you confirm a cancellation.
          The following rules apply to Sessions unless a different policy is displayed at the time of
          booking:
        </P>
        <Table>
          <thead>
            <tr>
              <Th>Scenario</Th>
              <Th>Outcome</Th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <Td>Lifter cancels a confirmed Session, or fails to join within 10 minutes of the scheduled start time</Td>
              <Td>Automatic full refund of the Session fee to the Riser; repeated occurrences may result in penalties to the Lifter, including reduced visibility, suspension, or removal</Td>
            </tr>
            <tr>
              <Td>Riser cancels more than 24 hours before the scheduled start</Td>
              <Td>100% refund of the Session fee</Td>
            </tr>
            <tr>
              <Td>Riser cancels between 12 and 24 hours before the scheduled start</Td>
              <Td>50% refund to the Riser; 50% of the Session fee is paid to the Lifter for the blocked time</Td>
            </tr>
            <tr>
              <Td>Riser cancels less than 12 hours before the scheduled start</Td>
              <Td>No refund; the Session fee is paid to the Lifter</Td>
            </tr>
            <tr>
              <Td>Riser fails to join within 10 minutes of the scheduled start while the Lifter is present</Td>
              <Td>Session is treated as completed; the Session fee is payable to the Lifter and no refund is due</Td>
            </tr>
            <tr>
              <Td>Both parties fail to join the Session</Td>
              <Td>No refund is due and no payout is made; the occurrence is recorded and may be reviewed on request</Td>
            </tr>
            <tr>
              <Td>Session fails due to a technical failure of the Platform not attributable to either party</Td>
              <Td>Free reschedule, or a 100% refund if rescheduling is not possible</Td>
            </tr>
            <tr>
              <Td>Rescheduling requested more than 12 hours before the scheduled start</Td>
              <Td>Free; the booking and fee carry over to the new time with no refund logic triggered. Rescheduling is the primary option offered before cancellation</Td>
            </tr>
            <tr>
              <Td>Rescheduling requested less than 12 hours before the scheduled start</Td>
              <Td>At the Lifter&apos;s discretion</Td>
            </tr>
          </tbody>
        </Table>
        <P>
          7.2. Refunds are processed to the original payment method within 5 to 7 business days of
          approval, subject to processing timelines of banks and payment aggregators.
        </P>
        <P>
          7.3. Fees for webinars, workshops, and masterclasses, and any recorded, digital, or
          instant-access content, are non-refundable once access has been granted or the event has
          commenced, except where the event is cancelled by Lyftrr or the Lifter, in which case a
          full refund will be issued.
        </P>
        <P>
          7.4. Refund disputes between a Riser and a Lifter may be referred to Lyftrr through the
          grievance mechanism in Section 20. Lyftrr will review the dispute, may request evidence
          from both parties, and will make a determination within a reasonable period, which the
          parties agree to accept as final for purposes of releasing or refunding the escrowed
          Session fee. Refund requests must be raised within 30 days of the relevant Session.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="lifter-terms">8. Terms Applicable to Lifters (Mentors)</H2>
        <P>
          8.1. <Emphasis>Independent contractor.</Emphasis>{" "}Lifters are independent service
          providers. Nothing in these Terms or in a Lifter&apos;s use of the Platform creates any
          employment, agency, partnership, joint venture, or fiduciary relationship between the
          Lifter and Lyftrr. Lifters are not entitled to any employment benefits from Lyftrr,
          determine their own availability and pricing within Platform parameters, use their own
          equipment, and are solely responsible for their own taxes, registrations, and compliance.
        </P>
        <P>
          8.2. <Emphasis>Onboarding and verification.</Emphasis>{" "}Lifters must complete Lyftrr&apos;s
          onboarding process, including identity verification, credential verification, and KYC
          checks required by Lyftrr and its payment aggregators. Lyftrr may decline, suspend, or
          revoke Lifter status at its discretion, including where information provided is found to
          be false, misleading, or unverifiable.
        </P>
        <P>
          8.3. <Emphasis>Accuracy of profile.</Emphasis>{" "}Lifters represent and warrant that all
          information in their profile, including qualifications, certifications, employers, roles,
          and experience, is true, accurate, and current, and agree to update it promptly upon any
          change. Where a Lifter provides the details of a professional reference or colleague for
          verification purposes, the Lifter represents that they have obtained that person&apos;s
          consent to share their details with Lyftrr and to be contacted for a reference check.
          Misrepresentation of credentials is a material breach and grounds for immediate termination
          and forfeiture of pending payouts, in addition to any legal remedies available to affected
          Users or Lyftrr.
        </P>
        <P>
          8.4. <Emphasis>Professional conduct.</Emphasis>{" "}Lifters must provide services diligently
          and professionally, must not guarantee outcomes to Risers, must not present AI-generated
          text as their own personal communication without disclosure, must not provide advice on
          matters requiring a professional licence they do not hold, and must comply with the conduct
          rules in Sections 11 and 12.
        </P>
        <P>
          8.5. <Emphasis>No solicitation.</Emphasis>{" "}Lifters must not use Sessions, webinars, or the
          Platform to solicit Risers for services, products, or engagements outside the Platform, or
          to promote third-party products or services unrelated to the mentorship, without
          Lyftrr&apos;s written consent.
        </P>
        <P>
          8.6. Lyftrr may specify additional terms for Lifters in a separate Lifter Agreement or
          policies, which will prevail over these Terms in case of conflict with respect to Lifters.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="payouts">9. Payouts to Lifters, Taxes and Withholding</H2>
        <P>
          9.1. <Emphasis>Platform fee.</Emphasis>{" "}Lyftrr deducts a platform fee from each Session fee
          and other amounts payable to Lifters, at the rates communicated to Lifters at onboarding or
          on the Platform. Rates may be revised prospectively with notice.
        </P>
        <P>
          9.2. <Emphasis>KYC and PAN precondition.</Emphasis>{" "}Payouts will be made only after the
          Lifter has provided and we have verified: (a) identity and KYC information required by
          Lyftrr and its payment aggregators; (b) a valid Permanent Account Number (PAN), linked to
          Aadhaar where required by law; and (c) valid Indian bank account details in the
          Lifter&apos;s own name (or such other payout method as Lyftrr supports). Pending such
          verification, payouts are withheld, not forfeited.
        </P>
        <P>
          9.3. <Emphasis>Tax withholding.</Emphasis>{" "}Lyftrr will deduct tax at source (TDS) from
          amounts payable to Lifters at the rates applicable under the Income-tax law from time to
          time, including provisions applicable to e-commerce operators.{" "}
          <Emphasis>
            Where a valid PAN (linked to Aadhaar where required) is not furnished, TDS will be
            deducted at the higher rate prescribed by law.
          </Emphasis>{" "}
          Lyftrr will deposit deducted taxes with the government and provide or make available TDS
          certificates or statements as required. Lifters are responsible for their own income tax
          filings and may claim credit for TDS in accordance with law. Lyftrr will also collect or
          deduct GST TCS and any other statutory amounts where applicable.
        </P>
        <P>
          9.4. <Emphasis>Payout schedule and holds.</Emphasis>{" "}Session earnings become eligible for
          payout after Session completion and expiry of a hold period of seven (7) days from
          completion (the standard refund/dispute window for payout purposes). Refunds approved
          after payout, including under Section 7.4, remain recoverable by set-off under this
          Section. Lyftrr may withhold or delay payouts, in whole or part, where: (a) a refund
          request, dispute, or chargeback relating to the earnings is pending; (b) fraud, abuse, or
          breach of these Terms is suspected, pending investigation; (c) required by law, court
          order, or a payment aggregator; or (d) KYC or tax information is incomplete. Amounts
          refunded to Risers, chargebacks, and related costs may be set off against pending or future
          payouts, and any resulting negative balance is a debt recoverable from the Lifter.
        </P>
        <P>9.5. Funds held pending payout do not accrue interest for the benefit of the Lifter.</P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="non-circumvention">10. Non-Circumvention</H2>
        <P>
          10.1. The Platform&apos;s fees fund the services that make safe mentorship possible,
          including verification, escrow protection, and dispute resolution. Accordingly, for a
          period of <Emphasis>12 months</Emphasis>{" "}from the date a Riser and a Lifter first connect
          through the Platform, both parties agree to use the Platform as the exclusive method to
          book, deliver, and pay for mentorship sessions and related services between them.
        </P>
        <P>
          10.2. It is a material breach of these Terms to pay or accept payment for such services
          outside the Platform,{" "}
          <Emphasis>
            or to request, offer, or suggest doing so, whether or not any off-platform transaction
            actually occurs
          </Emphasis>
          , including by sharing personal payment details, external booking links, or off-platform
          contact channels for that purpose.
        </P>
        <P>
          10.3. Breach of this Section may result in suspension or permanent termination of the
          accounts involved, forfeiture of platform protections (including escrow and dispute
          support) for the off-platform transaction, withholding of related payouts, and recovery of
          fees that would have been payable to Lyftrr.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="user-content">11. User Content, Community Features and Conduct</H2>
        <P>
          11.1. The Platform includes community and interaction features, including profiles, posts,
          articles, comments, reviews, direct messaging, group discussions, webinars, and Sessions.
          You are solely responsible for your User Content and your interactions with other Users.
        </P>
        <P>
          11.2. <Emphasis>Licence to Lyftrr.</Emphasis>{" "}You retain ownership of your User Content.
          You grant Lyftrr a non-exclusive, worldwide, royalty-free, sublicensable licence to host,
          store, reproduce, adapt, publish, translate, distribute, and display your User Content as
          reasonably necessary to operate, provide, promote, and improve the Platform. This licence
          ends when you delete the relevant User Content or your account, except that: (a) content
          already shared with or re-shared by other Users may remain visible to them; (b) we may
          retain copies as required for legal, safety, backup, or dispute-resolution purposes; and
          (c) anonymised or aggregated data derived from User Content may continue to be used.
        </P>
        <P>
          11.3. You represent that you own or have the necessary rights to your User Content and
          that it does not infringe any third party&apos;s rights, including intellectual property,
          privacy, and confidentiality rights (including any obligation you owe to a current or
          former employer). This applies in particular to documents, links, and work samples you
          upload as evidence of milestone completion: do not upload material that is confidential or
          proprietary to your employer or any third party.
        </P>
        <P>
          11.4. <Emphasis>Moderation.</Emphasis>{" "}Lyftrr does not pre-screen User Content and has no
          general obligation to monitor it, but reserves the right (without obligation) to review,
          moderate, restrict, remove, or disable access to any User Content that violates these Terms
          or applicable law, and to suspend or terminate the accounts of violators, with or without
          notice.
        </P>
        <P>
          11.5. Reviews and ratings must reflect genuine experiences. Fake, incentivised (unless
          disclosed), or retaliatory reviews are prohibited and may be removed.
        </P>
        <P>
          11.6. Your interactions with other Users, whether in Sessions, messages, webinars, or
          otherwise, are your responsibility.{" "}
          <Emphasis>
            Lyftrr is not responsible for the conduct of any user, online or offline, and disclaims
            all liability arising from user interactions,
          </Emphasis>{" "}
          subject to applicable law. Exercise caution when sharing personal or sensitive information
          with other Users.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="prohibited">12. Prohibited Content and Activities</H2>
        <P>
          12.1. In compliance with Rule 3(1)(b) of the Information Technology (Intermediary
          Guidelines and Digital Media Ethics Code) Rules, 2021, as amended, you must not host,
          display, upload, modify, publish, transmit, store, update, or share any information that:
        </P>
        <UL>
          <li>belongs to another person and to which you do not have any right;</li>
          <li>
            is obscene, pornographic, paedophilic, invasive of another&apos;s privacy (including
            bodily privacy), insulting or harassing on the basis of gender, racially or ethnically
            objectionable, or encouraging money laundering, gambling, or betting;
          </li>
          <li>is harmful to a child;</li>
          <li>infringes any patent, trademark, copyright, or other proprietary rights;</li>
          <li>
            deceives or misleads the addressee about the origin of the message, or knowingly and
            intentionally communicates any misinformation or information which is patently false and
            untrue or misleading in nature;
          </li>
          <li>impersonates another person;</li>
          <li>
            threatens the unity, integrity, defence, security or sovereignty of India, friendly
            relations with foreign states, or public order, or causes incitement to the commission of
            any cognizable offence, or prevents investigation of any offence, or is insulting to any
            other nation;
          </li>
          <li>
            contains a software virus or any other computer code, file, or program designed to
            interrupt, destroy, or limit the functionality of any computer resource;
          </li>
          <li>violates any law for the time being in force.</li>
        </UL>
        <P>
          12.2. In addition, you must not: (a) harass, threaten, stalk, abuse, discriminate against,
          or make unwelcome sexual advances toward any User, in any Session, webinar, message, or
          other interaction; (b) use the Platform for any commercial solicitation, advertising, or
          recruitment unrelated to its intended purpose without our written consent; (c) scrape,
          crawl, data-mine, or use automated means to access or extract data from the Platform, or
          use Platform data to train machine-learning models; (d) reverse engineer, decompile, or
          interfere with the Platform or its security features; (e) misrepresent your identity,
          qualifications, or affiliation; (f) upload or share synthetically generated audio, video, or
          images without the labels required by law, or remove such labels; (g) attempt to contact
          Users off-platform to evade these Terms; or (h) use the Platform while impaired in a manner
          that disrupts Sessions or events.
        </P>
        <P>
          12.3. Violations are handled through a graduated enforcement framework at Lyftrr&apos;s
          discretion: warnings, content removal, feature restrictions, temporary suspension, and
          permanent termination. Severe violations, including harassment, hate speech, threats,
          credential fraud, and payment fraud, may result in immediate permanent termination and
          reporting to law enforcement. A terminated User may not register a new account without
          Lyftrr&apos;s written consent.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="sessions-recordings">13. Sessions, Webinars and Recordings</H2>
        <P>
          13.1. Sessions take place through the Platform&apos;s in-app video facility. You must join
          Sessions on time, behave professionally and respectfully, and not record, photograph,
          screenshot, or transcribe a Session or webinar by any means unless a recording feature
          provided by the Platform is used with the disclosure and consent described below.
        </P>
        <P>
          13.2. <Emphasis>Lyftrr does not currently record 1-on-1 Sessions.</Emphasis>{" "}If recording,
          transcription, or AI-assisted note features are introduced, recording will occur only with
          clear notice to all participants and the consent required by applicable law, and recordings
          will be handled in accordance with our Privacy Policy.
        </P>
        <P>
          13.3. Webinars, workshops, and masterclasses may be recorded by Lyftrr or the hosting
          Lifter for delivery, quality, and (where stated) replay purposes; participants will be
          informed before or at the start of the event. Attendee questions and chat messages in such
          events may form part of the recording.
        </P>
        <P>
          13.4. Lyftrr may monitor metadata about Sessions (such as start time, duration, and
          completion status) to operate the escrow, refund, and safety mechanisms described in these
          Terms.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="ip">14. Intellectual Property</H2>
        <P>
          14.1. The Platform, including its software, design, text, graphics, logos, trademarks
          (including &quot;Lyftrr&quot;, &quot;We Lift. You Rise.&quot;, &quot;Riser&quot;,
          &quot;Lifter&quot;, and &quot;Pulse&quot;), AI systems, and all content provided by Lyftrr,
          is owned by or licensed to Lyftrr and protected by intellectual property laws. Except for
          the limited right to use the Platform per these Terms, no rights are granted to you.
        </P>
        <P>
          14.2. Subject to your compliance with these Terms, Lyftrr grants you a limited, personal,
          non-exclusive, non-transferable, revocable licence to use AI Content generated for you
          (such as your trajectory and roadmap) for your personal, non-commercial career development.
          You may not resell, republish at scale, or use AI Content to build or train a competing
          product or dataset.
        </P>
        <P>
          14.3. Content provided by Lifters in webinars, masterclasses, and articles remains the
          Lifter&apos;s (or its licensors&apos;), and is licensed to attendees for personal,
          non-commercial use only, unless stated otherwise.
        </P>
        <P>
          14.4. If you believe content on the Platform infringes your copyright or other rights,
          notify our Grievance Officer (Section 20) with details of the work, the allegedly
          infringing material, and your rights; we will process such notices in accordance with
          applicable law.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="third-party">15. Third-Party Services</H2>
        <P>
          15.1. The Platform integrates third-party services, including payment aggregators, app
          store billing, video infrastructure, cloud hosting, analytics, and AI service providers.
          Your use of those services may be subject to their own terms and privacy policies. Lyftrr
          is not responsible for third-party services it does not control, though we choose our
          providers with reasonable care.
        </P>
        <P>
          15.2. Links to external websites or resources (including in User Content) are provided for
          convenience; Lyftrr does not endorse and is not responsible for their content.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="warranties">16. Disclaimers of Warranties</H2>
        <P>
          16.1.{" "}
          <Emphasis>
            The Platform, all AI content, and all content and services available through the
            Platform are provided on an &quot;as is&quot; and &quot;as available&quot; basis, without
            warranties of any kind, whether express, implied, or statutory, including warranties of
            merchantability, fitness for a particular purpose, accuracy, non-infringement, and
            uninterrupted or error-free operation, to the maximum extent permitted by applicable law.
          </Emphasis>
        </P>
        <P>
          16.2. Without limiting the foregoing, Lyftrr does not warrant: (a) the accuracy,
          completeness, or usefulness of any AI Content, User Content, or advice received on the
          Platform; (b) that any Lifter will perform to your expectations; (c) any employment,
          admission, or career outcome; or (d) that the Platform will be secure, uninterrupted, or
          free of viruses or defects.
        </P>
        <P>
          16.3. Nothing in these Terms limits any warranty, right, or remedy which cannot be excluded
          under applicable law, including under the Consumer Protection Act, 2019.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="liability">17. Limitation of Liability</H2>
        <P>
          17.1.{" "}
          <Emphasis>
            To the maximum extent permitted by law, Lyftrr and its directors, officers, employees,
            and agents will not be liable for any indirect, incidental, special, consequential,
            punitive, or exemplary damages, or for loss of profits, revenue, goodwill, data, or
            opportunities
          </Emphasis>
          , arising out of or relating to the Platform, any Session, event, AI Content, User Content,
          or these Terms, even if advised of the possibility of such damages.
        </P>
        <P>
          17.2. Without limiting Section 17.1, Lyftrr will not be liable for any loss or damage
          arising from: (a) your reliance on any AI Content, User Content, or advice, information, or
          services provided by any Lifter or other User; (b) the conduct of any User, online or
          offline; (c) any dispute between Users, except to the extent of Lyftrr&apos;s express
          obligations regarding escrowed Session fees; (d) unauthorised access to your account
          resulting from your failure to secure your credentials; or (e) events beyond Lyftrr&apos;s
          reasonable control.
        </P>
        <P>
          17.3.{" "}
          <Emphasis>
            To the maximum extent permitted by law, Lyftrr&apos;s aggregate liability for all claims
            arising out of or relating to the Platform or these Terms will not exceed the greater of:
            (a) the total fees paid by you to Lyftrr (excluding amounts passed on to Lifters and
            taxes) in the twelve (12) months preceding the event giving rise to the claim; or (b) INR
            5,000 (Indian Rupees five thousand).
          </Emphasis>
        </P>
        <P>
          17.4. These limitations apply regardless of the theory of liability (contract, tort,
          negligence, statute, or otherwise) and even if a limited remedy fails of its essential
          purpose, and are subject always to any non-excludable rights under applicable law.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="indemnification">18. Indemnification</H2>
        <P>
          18.1. You agree to indemnify, defend, and hold harmless Lyftrr and its affiliates,
          directors, officers, employees, and agents from and against all claims, demands, actions,
          losses, liabilities, damages, costs, and expenses (including reasonable legal fees) arising
          out of or relating to: (a) your User Content; (b) your use or misuse of the Platform; (c)
          your breach of these Terms or applicable law; (d) your violation of any third party&apos;s
          rights, including intellectual property, privacy, confidentiality, or employment
          obligations; (e) if you are a Lifter, the services, content, and advice you provide, any
          misrepresentation of your credentials, and any failure to meet your own tax or regulatory
          obligations; and (f) any dispute between you and another User.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="suspension">19. Suspension and Termination</H2>
        <P>
          19.1. You may stop using the Platform and delete your account at any time through Platform
          settings or at lyftrr.com/delete-account. Deletion of your account is subject to the
          retention provisions of our Privacy Policy and completion of pending transactions and
          obligations.
        </P>
        <P>
          19.2. Lyftrr may suspend or terminate your access, or remove your content, with or without
          notice, where: (a) you breach these Terms or applicable law; (b) we are required to do so
          by law, court order, or government direction; (c) we reasonably suspect fraud, credential
          misrepresentation, harassment, payment abuse, or risk to other Users or the Platform; or
          (d) your account has been inactive for more than 24 consecutive months, after notice to
          your registered email.
        </P>
        <P>
          19.3. On termination: accrued rights and obligations survive; amounts properly payable to a
          Lifter for completed Sessions (net of set-offs under Section 9.4) will be paid out; Sections
          3, 4, 9.4, 10, 11.2, 14, and 16 to 22 survive termination.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="grievance">20. Grievance Redressal</H2>
        <P>
          20.1. In accordance with the Information Technology Act, 2000 and rules made thereunder,
          and the Consumer Protection (E-Commerce) Rules, 2020, Lyftrr has appointed a Grievance
          Officer:
        </P>
        <P>
          <Emphasis>Grievance Officer:</Emphasis>{" "}Dipti Kaushal
          <br />
          <Emphasis>Designation:</Emphasis>{" "}Director of Admin &amp; Ops
          <br />
          <Emphasis>Email:</Emphasis>{" "}grievance@lyftrr.com
          <br />
          <Emphasis>Address:</Emphasis>{" "}Lyftrr Networks Private Limited, 9246, 24th Floor, Tower 9,
          ATS Happytrails, NEPZ Post Office, Greater Noida, District Gautam Buddha Nagar, Uttar
          Pradesh 201305, India
        </P>
        <P>
          20.2. Complaints will be acknowledged within 24 hours with a ticket number, and resolved
          within 15 days of receipt, or within such shorter timelines as are prescribed under
          applicable law for specific categories of complaints (including expedited timelines for
          complaints regarding removal of unlawful content and content in the nature of
          non-consensual intimate imagery).
        </P>
        <P>
          20.3. Nothing in these Terms limits your right to approach any consumer forum, the Data
          Protection Board of India, or other competent authority under applicable law.
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="governing-law">21. Governing Law and Dispute Resolution</H2>
        <P>21.1. These Terms are governed by the laws of India.</P>
        <P>
          21.2. <Emphasis>Tiered resolution.</Emphasis>{" "}Before initiating formal proceedings, you
          agree to first raise the dispute through the grievance mechanism in Section 20 and to
          negotiate in good faith for 30 days. If unresolved, the parties may mutually agree to
          mediation. Subject to the foregoing, and to any non-waivable rights you may have under
          consumer protection law to approach a consumer forum of competent jurisdiction, all disputes
          arising out of or relating to these Terms or the Platform will be subject to the exclusive
          jurisdiction of the courts at Gautam Budh Nagar, Uttar Pradesh (the district of
          Lyftrr&apos;s registered office).
        </P>
      </section>

      <section className="flex flex-col gap-3">
        <H2 id="general">22. General Provisions</H2>
        <P>
          22.1. <Emphasis>Amendments.</Emphasis>{" "}We may amend these Terms from time to time. Material
          changes will be notified through the Platform or by email at least 7 days before taking
          effect, and the &quot;Last Updated&quot; date will be revised. Continued use after the
          effective date constitutes acceptance. We will also periodically (at least once a year)
          remind Users of these Terms and the consequences of non-compliance, as required by
          applicable rules.
        </P>
        <P>
          22.2. <Emphasis>Entire agreement.</Emphasis>{" "}These Terms, the Privacy Policy, and any
          additional policies or agreements referenced herein (including any Lifter Agreement)
          constitute the entire agreement between you and Lyftrr regarding the Platform.
        </P>
        <P>
          22.3. <Emphasis>Severability.</Emphasis>{" "}If any provision is held invalid or unenforceable,
          it will be enforced to the maximum extent permissible and the remaining provisions will
          remain in full force.
        </P>
        <P>
          22.4. <Emphasis>No waiver.</Emphasis>{" "}Failure to enforce any provision is not a waiver of
          the right to enforce it later.
        </P>
        <P>
          22.5. <Emphasis>Assignment.</Emphasis>{" "}You may not assign these Terms without our written
          consent. Lyftrr may assign these Terms in connection with a merger, acquisition,
          restructuring, or sale of assets, subject to applicable law.
        </P>
        <P>
          22.6. <Emphasis>Force majeure.</Emphasis>{" "}Lyftrr is not liable for delay or failure caused
          by events beyond its reasonable control.
        </P>
        <P>
          22.7. <Emphasis>Notices.</Emphasis>{" "}Notices to you may be given through the Platform, your
          registered email, or SMS/messaging to your registered number. Notices to Lyftrr should be
          sent to the Grievance Officer&apos;s address above or support@lyftrr.com.
        </P>
        <P>
          22.8. <Emphasis>Contact.</Emphasis>{" "}Lyftrr Networks Private Limited (CIN:
          U63999UP2025PTC227838), 9246, 24th Floor, Tower 9, ATS Happytrails, NEPZ Post Office,
          Greater Noida, District Gautam Buddha Nagar, Uttar Pradesh 201305, India. Email:
          support@lyftrr.com.
        </P>
      </section>
    </LegalPageLayout>
  );
}
