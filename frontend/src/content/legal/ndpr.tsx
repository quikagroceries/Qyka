import Link from "next/link";
import type { LegalDoc } from "@/components/marketing/legal/LegalPage";
import { CONTACT_EMAIL, mailto } from "@/lib/contact";

/*
 * Data protection (NDPR). Nigeria's main data law is now the Nigeria Data Protection Act 2023 (NDPA), enforced by the
 * Nigeria Data Protection Commission (NDPC); it replaced the NDPR 2019 as the governing law. People still search for
 * "NDPR", so the page keeps that name and explains the change. Rights below follow NDPA Part VI; breach notice NDPA s.40.
 * Points to confirm before launch are marked "LEGAL-CHECK" (DPO appointment, NDPC registration, audit filing).
 */

export const NDPR: LegalDoc = {
  slug: "ndpr",
  tab: "Data protection (NDPR)",
  tag: "Data protection",
  title: "Your rights under",
  accent: "Nigerian law",
  lede: "How Qyka follows the Nigeria Data Protection Act 2023 (which replaced the NDPR), the rights it gives you, and how to use them.",
  updated: "17 December 2026",
  sections: [
    {
      id: "the-law",
      title: "The law we follow",
      short: "Nigeria's data protection law protects your personal data. Qyka follows it.",
      body: (
        <>
          <p>
            Qyka follows the <strong>Nigeria Data Protection Act 2023</strong> (&ldquo;the Act&rdquo;) and the rules made under
            it. The Act took over from the Nigeria Data Protection Regulation 2019 (&ldquo;NDPR&rdquo;) as the main data
            protection law in Nigeria. It is enforced by the <strong>Nigeria Data Protection Commission</strong> (NDPC).
          </p>
          <p>
            Our <Link href="/legal/privacy">Privacy policy</Link> explains what we collect and why. This page explains your
            rights and our duties under the Act.
          </p>
        </>
      ),
    },
    {
      id: "principles",
      title: "Our promises about your data",
      short: "We collect only what we need, use it only for what we said, keep it safe, and don't keep it forever.",
      body: (
        <>
          <p>In line with the Act, we commit to the following:</p>
          <ul>
            <li><strong>Fair and open:</strong> we tell you what we collect and why, in plain words.</li>
            <li><strong>For a clear purpose:</strong> we use data only for the reasons in our Privacy policy.</li>
            <li><strong>Only what&rsquo;s needed:</strong> we don&rsquo;t ask for more than a task requires.</li>
            <li><strong>Accurate:</strong> you can correct your details at any time.</li>
            <li><strong>Not kept forever:</strong> chats, location history and activity are deleted automatically after 12 months.</li>
            <li><strong>Secure:</strong> encryption, private storage for identity documents, and strict access limits.</li>
            <li><strong>Accountable:</strong> we keep records of how we handle data, and answer for it.</li>
          </ul>
        </>
      ),
    },
    {
      id: "your-rights",
      title: "Your rights",
      short: "You can ask what we hold about you, fix it, delete it, take a copy, or tell us to stop using it.",
      body: (
        <>
          <p>Under the Act, you have the right to:</p>
          <ul>
            <li><strong>Be informed</strong> about how your data is used. That&rsquo;s what our Privacy policy is for.</li>
            <li><strong>Access</strong> your data: ask for a copy of the personal data we hold about you.</li>
            <li><strong>Correct</strong> data that is wrong or incomplete.</li>
            <li><strong>Delete</strong> your data when we no longer need it, or when you withdraw consent.</li>
            <li><strong>Restrict</strong> how we use your data while a complaint is being looked into.</li>
            <li><strong>Object</strong> to us using your data for our legitimate interests, or for marketing.</li>
            <li><strong>Data portability</strong>: receive your data in a common format, or have it sent to another company.</li>
            <li><strong>Withdraw consent</strong> at any time, where we rely on your consent. This doesn&rsquo;t undo what was done before.</li>
            <li>
              <strong>Not be subject to a decision made only by a computer</strong> that has legal or similarly serious effects
              on you. Decisions on applications to work with Qyka are made by a person.
            </li>
          </ul>
          <p>
            Some rights have limits. For example, we must keep payment records for as long as tax law requires, even if you ask
            us to delete them. If we can&rsquo;t do what you ask, we&rsquo;ll tell you why.
          </p>
        </>
      ),
    },
    {
      id: "how-to-ask",
      title: "How to use your rights",
      short: "Email us from the phone number or email on your account. It's free, and we reply within 30 days.",
      body: (
        <>
          <ul>
            <li>
              Email <a href={mailto("Data protection request")}>{CONTACT_EMAIL}</a> with the subject &ldquo;Data protection
              request&rdquo;, and tell us what you want: a copy, a correction, deletion, and so on.
            </li>
            <li>
              Send it from the email on your Qyka account, or include the phone number on your account. We may ask a question
              to confirm it&rsquo;s really you, so no one else can get your data.
            </li>
            <li>
              It&rsquo;s free. We&rsquo;ll reply within <strong>30 days</strong>. If a request is complicated, we&rsquo;ll tell
              you within that time why we need longer.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "legal-basis",
      title: "Our legal reasons for using data",
      short: "We only use data when the law allows it: to run your order, to keep Qyka safe, to follow the law, or with your OK.",
      body: (
        <>
          <p>The Act lets us use personal data only on a lawful basis. Ours are:</p>
          <ul>
            <li><strong>Contract:</strong> to deliver the orders you place, and to work with agents, riders and shopkeepers.</li>
            <li><strong>Legal obligation:</strong> to keep financial records and respond to lawful requests.</li>
            <li>
              <strong>Legitimate interests:</strong> to prevent fraud, check the identity of people who handle money and goods,
              and settle disputes. We balance these against your rights.
            </li>
            <li><strong>Consent:</strong> for optional things, such as offer notifications. You can withdraw it any time.</li>
          </ul>
          <p>
            Identity checks for agents, riders and shopkeepers can include sensitive data, such as your NIN and a selfie. We
            use it only to confirm who you are, keep it in private storage, and allow only the reviewers who need it to see it.
          </p>
        </>
      ),
    },
    {
      id: "transfers",
      title: "Sending data outside Nigeria",
      short: "Our servers are in Germany. We only send data abroad where the law allows, with protections in place.",
      body: (
        <p>
          Our servers are in Frankfurt, Germany, and some service providers process data in other countries. The Act allows
          this where the destination protects data adequately, or where safeguards such as binding contracts are in place.
          We rely on these grounds, and you can ask us for details. {/* LEGAL-CHECK: confirm basis per provider. */}
        </p>
      ),
    },
    {
      id: "breaches",
      title: "If something goes wrong",
      short: "If your data is exposed, we tell the regulator within 72 hours, and tell you quickly if you're at risk.",
      body: (
        <p>
          If there is a breach of personal data that is likely to put people&rsquo;s rights at risk, we will report it to the
          Nigeria Data Protection Commission within 72 hours of learning about it. If it&rsquo;s likely to put you at high
          risk, we&rsquo;ll also tell you directly and without delay, in plain language, with steps you can take to protect
          yourself.
        </p>
      ),
    },
    {
      id: "contact-and-complaints",
      title: "Our data protection contact, and complaints",
      short: "Talk to us first. If you're not happy with our answer, you can complain to the NDPC.",
      body: (
        <>
          <p>
            Questions or concerns about your data go to our data protection contact at{" "}
            <a href={mailto("Data protection")}>{CONTACT_EMAIL}</a>.
            {/* LEGAL-CHECK: name the appointed Data Protection Officer, and confirm NDPC registration status. */}
          </p>
          <p>
            If you&rsquo;re not satisfied with how we handle a request or complaint, you have the right to complain to the{" "}
            <strong>Nigeria Data Protection Commission</strong>:{" "}
            <a href="https://ndpc.gov.ng" target="_blank" rel="noopener noreferrer">ndpc.gov.ng</a>.
          </p>
        </>
      ),
    },
  ],
};
