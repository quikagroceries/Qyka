import Link from "next/link";
import type { LegalDoc } from "@/components/marketing/legal/LegalPage";
import { CONTACT_EMAIL } from "@/lib/contact";

/*
 * Privacy policy. Every statement here matches the code as of the date below - check it again when these change:
 *   - what each role gives us: users table, orders (incl. voice notes), agent_applications/forms.py (NIN, ID, selfie,
 *     guarantors, bank, vehicle), kyc uploads (private Cloudinary, short-lived links), form_encrypted (encrypted at rest);
 *   - location: activity.LocationPing, only while an agent/rider has a live job, kept 12 months;
 *   - retention: jobs/registry.py "prune_activity" removes activity, location history and chat after 12 months;
 *   - service providers: Paystack, Termii, Resend, Google (sign-in, Maps), Expo/Firebase push, LiveKit, Cloudinary,
 *     Render (Frankfurt, render.yaml), Sentry, database backups;
 *   - website storage: the qyka_lang cookie (lib/locale.ts) and the sign-in token in local storage; no ad or analytics trackers.
 * Points to confirm before launch are marked "LEGAL-CHECK".
 */

export const PRIVACY: LegalDoc = {
  slug: "privacy",
  tab: "Privacy policy",
  tag: "Privacy policy",
  title: "Your data, in",
  accent: "plain words",
  lede: "What we collect when you shop or earn with Qyka, why we need it, who else sees it, and how long we keep it.",
  updated: "30 December 2026",
  sections: [
    {
      id: "who-we-are",
      title: "Who is responsible for your data",
      short: "Qyka Groceries Limited decides how your data is used, and answers for it.",
      body: (
        <>
          <p>
            <strong>Qyka Groceries Limited</strong>, Abuja, Nigeria, is the data controller for the personal data described
            here. {/* LEGAL-CHECK: RC number and registered address. */} You can reach us, including our data protection
            contact, at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
          <p>
            This policy covers the Qyka app, the Qyka Rider app and this website. Your rights under Nigerian data protection
            law are explained on our <Link href="/legal/ndpr">Data protection (NDPR)</Link> page.
          </p>
        </>
      ),
    },
    {
      id: "what-we-collect",
      title: "What we collect",
      short: "What you give us to shop or to earn, what happens on your orders, and a little about your device.",
      body: (
        <>
          <h3>If you shop with Qyka</h3>
          <ul>
            <li>Your name, phone number and email, and your Google account name and email if you sign in with Google.</li>
            <li>Delivery addresses, landmarks and the map pin you drop.</li>
            <li>Your orders: shopping lists, voice notes you record, budgets, substitutions you approve, and delivery confirmations.</li>
            <li>Messages, photos and in-app voice and video calls between you and your agent or rider. We don&rsquo;t record calls, sound or picture.</li>
            <li>Payments and wallet activity, such as amounts, dates and payment references. Your card details stay with our payment partner.</li>
            <li>Ratings and reports you send about an order.</li>
          </ul>
          <h3>If you apply to earn as an agent, rider or shopkeeper</h3>
          <ul>
            <li>Your contact details, home address and proof of address.</li>
            <li>Identity checks: your NIN, a photo of your ID document and a selfie.</li>
            <li>Bank details for your earnings.</li>
            <li>For riders, vehicle details and photos. For shopkeepers, details and photos of the stall or hub.</li>
            <li>Your agreements and signature, and an emergency contact.</li>
            <li>
              Guarantors&rsquo; names and phone numbers. If you&rsquo;re named as a guarantor, we&rsquo;ll call you to confirm,
              and keep a note of that call.
            </li>
          </ul>
          <h3>While you work on an order</h3>
          <ul>
            <li>
              Your location, about once a minute, <strong>only while you have an order in progress</strong>. We never track
              you when you&rsquo;re off duty.
            </li>
            <li>Purchase photos, transfers to stalls, and the hub check-in for each order.</li>
          </ul>
          <h3>From your device</h3>
          <ul>
            <li>
              A push-notification token, so we can send order updates. The microphone and camera are used only when you
              record a voice note, take a photo, or are on a call. A voice call never uses your camera, and you can turn it off
              at any time during a video call.
            </li>
            <li>Basic records of how you use the app (for example, sign-ins and order steps), and error reports if the app crashes.</li>
          </ul>
        </>
      ),
    },
    {
      id: "why",
      title: "Why we use it",
      short: "To run your orders, pay people, keep everyone safe, and follow the law.",
      body: (
        <>
          <p>We use your data only for these purposes, and only on these legal grounds:</p>
          <ul>
            <li>
              <strong>To run the service you asked for</strong> (performing our contract with you): taking your order, matching
              you with an agent and rider, delivering, handling payments, refunds and support.
            </li>
            <li>
              <strong>To keep Qyka safe and fair</strong> (our legitimate interests): checking the identity of people who
              handle money and goods, preventing fraud, settling disputes with the order record, and fixing problems.
            </li>
            <li>
              <strong>To follow the law</strong> (legal obligation): keeping financial records, and answering lawful requests
              from authorities.
            </li>
            <li>
              <strong>With your consent</strong>: for example, optional notifications about offers. You can turn these off in
              the app at any time.
            </li>
          </ul>
          <p>We don&rsquo;t sell your personal data, and we don&rsquo;t use it for advertising by others.</p>
        </>
      ),
    },
    {
      id: "who-sees-it",
      title: "Who sees your data",
      short: "Only the people working on your order, and the companies that help us run Qyka.",
      body: (
        <>
          <h3>People on your order</h3>
          <ul>
            <li>Your agent sees your list, voice note, budget and chat, and can voice or video call you in the app. On a video call you see each other, unless one of you turns the camera off.</li>
            <li>
              The hub shopkeeper sees what was bought, to check it against your list. Your rider sees your name, phone number
              and delivery address, to bring your order.
            </li>
            <li>Market traders receive bank transfers for what they sell. They don&rsquo;t get your contact details.</li>
          </ul>
          <h3>Companies that help us run Qyka</h3>
          <p>These providers handle data for us, only to provide their service:</p>
          <ul>
            <li><strong>Paystack</strong>: payments.</li>
            <li><strong>Termii</strong>: sign-in codes by text message. <strong>Resend</strong>: emails.</li>
            <li><strong>Google</strong>: &ldquo;Sign in with Google&rdquo;, and maps for addresses and routes.</li>
            <li><strong>Expo and Firebase</strong>: push notifications.</li>
            <li><strong>LiveKit</strong>: in-app voice and video calls. The sound and picture pass through its servers while you talk.</li>
            <li><strong>Cloudinary</strong>: storing photos and voice notes. Identity documents are kept in private storage.</li>
            <li><strong>Render</strong>: hosting our servers and database. <strong>Sentry</strong>: crash and error reports.</li>
          </ul>
          <p>
            We may also share data when the law requires it, to protect someone&rsquo;s safety, or if Qyka is reorganised or
            sold (in which case this policy continues to apply to your data).
          </p>
        </>
      ),
    },
    {
      id: "outside-nigeria",
      title: "Data stored outside Nigeria",
      short: "Our servers are in Germany, and some providers work from other countries. We only use ones that protect data properly.",
      body: (
        <>
          <p>
            Our main servers and database are in Frankfurt, Germany, which is close to Nigeria and covered by strong data
            protection law. Some of the providers above process data in other countries, including the United States.
          </p>
          <p>
            We only transfer personal data abroad as the Nigeria Data Protection Act 2023 allows, for example to countries with
            adequate protection or under contracts that protect your data. You can ask us for details of these safeguards.
            {/* LEGAL-CHECK: confirm the transfer basis for each provider (adequacy / standard clauses). */}
          </p>
        </>
      ),
    },
    {
      id: "how-long",
      title: "How long we keep it",
      short: "Chats and location history go after 12 months. Payment records stay as long as the law requires.",
      body: (
        <>
          <ul>
            <li>
              <strong>Chat messages, location history and app activity:</strong> deleted automatically after 12 months.
            </li>
            <li>
              <strong>Orders, payments and wallet records:</strong> kept as long as Nigerian tax and accounting law requires,
              generally six years.
            </li>
            <li>
              <strong>Applications and identity documents:</strong> kept while you work with Qyka, and for a limited time
              afterwards to handle any disputes or legal claims.
              {/* LEGAL-CHECK: set a specific period and build the deletion job for it. */}
            </li>
            <li><strong>Your account details:</strong> kept while your account is open.</li>
          </ul>
          <p>
            When you close your account, we delete or anonymise your data unless we must keep part of it for one of the reasons
            above.
          </p>
        </>
      ),
    },
    {
      id: "security",
      title: "How we protect it",
      short: "Encryption, private storage for ID documents, and strict limits on who at Qyka can look.",
      body: (
        <>
          <ul>
            <li>Data travels encrypted (HTTPS) between your phone, our servers and our providers.</li>
            <li>Application forms are encrypted when stored.</li>
            <li>
              Identity documents are kept in private storage. Our reviewers can only open them through links that expire after
              a short time.
            </li>
            <li>Only team members who need data for their work can see it, and admin accounts are protected with two-step sign-in.</li>
            <li>Agents pay stalls by bank transfer, never cash, so every payment leaves a record.</li>
          </ul>
          <p>
            No system is perfectly secure. If a breach puts your data at risk, we&rsquo;ll tell you and the Nigeria Data
            Protection Commission as the law requires.
          </p>
        </>
      ),
    },
    {
      id: "your-choices",
      title: "Your choices and rights",
      short: "You can see, correct or delete your data, and turn off notifications. Just ask.",
      body: (
        <>
          <ul>
            <li>Update your name, email, address and photo in the app at any time.</li>
            <li>Turn order, message and offer notifications on or off in the app&rsquo;s settings.</li>
            <li>Location, microphone and camera can be turned off in your phone&rsquo;s settings. Some features won&rsquo;t work without them.</li>
            <li>
              Ask for a copy of your data, or for it to be corrected or deleted, by emailing{" "}
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </li>
          </ul>
          <p>
            Your full rights, and how to complain to the regulator, are on our{" "}
            <Link href="/legal/ndpr">Data protection (NDPR)</Link> page.
          </p>
        </>
      ),
    },
    {
      id: "website",
      title: "Cookies on this website",
      short: "One cookie remembers your language. There are no advertising or tracking cookies.",
      body: (
        <>
          <ul>
            <li>
              <strong>qyka_lang</strong>: remembers whether you chose English or Pidgin, for one year.
            </li>
            <li>If you sign in on the website, your browser stores a sign-in token so you stay signed in. Signing out removes it.</li>
          </ul>
          <p>We don&rsquo;t use advertising cookies or third-party tracking on this website.</p>
        </>
      ),
    },
    {
      id: "children",
      title: "Children",
      short: "Qyka is for adults. We don't knowingly collect data from anyone under 18.",
      body: (
        <p>
          Qyka accounts are for people aged 18 and over. If you believe a child has given us personal data, contact us and
          we&rsquo;ll delete it.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes to this policy",
      short: "If we change how we use your data, we'll tell you first.",
      body: (
        <p>
          We&rsquo;ll update this page when our practices change, and tell you in the app or by message before an important
          change takes effect. The date at the top shows the latest version.
        </p>
      ),
    },
  ],
};
