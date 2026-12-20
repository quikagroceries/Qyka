import Link from "next/link";
import type { LegalDoc } from "@/components/marketing/legal/LegalPage";
import { CONTACT_EMAIL } from "@/lib/contact";

/*
 * Terms of use. Written to match what the product actually does (see backend/app/orders, payments, wallet):
 * paying the whole estimate upfront, the 7.5% service fee, the change back to the wallet, the payment window, cancelling before
 * shopping starts, refunds to the wallet, handover codes, and transfers to stalls.
 * Before launch, have a Nigerian lawyer review this page. Points to confirm are marked "LEGAL-CHECK".
 */

export const TERMS: LegalDoc = {
  slug: "terms",
  tab: "Terms of use",
  tag: "Terms of use",
  title: "The rules of",
  accent: "a market run",
  lede: "What you agree to when you use Qyka to shop, or to earn as an agent, rider or shopkeeper. Each part starts with a short version in plain words.",
  updated: "17 December 2026",
  sections: [
    {
      id: "who-we-are",
      title: "Who we are",
      short: "Qyka is run by Qyka Technologies Ltd in Ibadan. Using the app or website means you accept these terms.",
      body: (
        <>
          <p>
            Qyka (&ldquo;Qyka&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is operated by <strong>Qyka Technologies Ltd</strong>, a
            company in Nigeria based in Ibadan. {/* LEGAL-CHECK: add RC number and registered address. */}
            These terms cover the Qyka app, the Qyka Rider app and this website.
          </p>
          <p>
            By creating an account, placing an order or applying to work with us, you agree to these terms and to our{" "}
            <Link href="/legal/privacy">Privacy policy</Link>. If you don&rsquo;t agree, please don&rsquo;t use Qyka.
          </p>
        </>
      ),
    },
    {
      id: "your-account",
      title: "Your account",
      short: "You must be 18 or older, give true details, and keep your phone and sign-in codes to yourself.",
      body: (
        <>
          <ul>
            <li>You must be at least 18 years old to have an account.</li>
            <li>Give your real name, phone number and delivery address, and keep them up to date.</li>
            <li>
              We sign you in with one-time codes sent to your phone or email, or with Google. Never share a code with anyone,
              including someone who says they work for Qyka. We will never ask you for one.
            </li>
            <li>You are responsible for what happens on your account. Tell us straight away if you think someone else is using it.</li>
            <li>One person, one account. You can switch between shopping and earning on the same account where the app allows it.</li>
          </ul>
        </>
      ),
    },
    {
      id: "how-a-run-works",
      title: "How an order works",
      short: "You send a list and pay the estimate, a real agent shops the market for you, and a rider brings it to your door.",
      body: (
        <>
          <p>
            You write your list (or say it as a voice note), choose a market and an address, and see an estimate. Once you&rsquo;ve
            paid the estimate, an agent who knows that market shops for you. The agent pays the stalls by bank transfer and
            photographs what they buy. Purchases are checked against your list at a market hub, then a rider brings them to
            you.
          </p>
          <p>
            Market prices change from day to day, so the estimate is a guide, not a fixed price. What you finally pay is based
            on what was actually bought.
          </p>
          <h3>Substitutions and going over budget</h3>
          <p>
            If something isn&rsquo;t available, or costs more than expected, your agent will message you. They won&rsquo;t buy
            something different, or spend past your budget, without your OK in the app.
          </p>
        </>
      ),
    },
    {
      id: "prices-and-payment",
      title: "Prices, fees and payment",
      short: "Groceries cost what the market charges. We add a 7.5% service fee and a delivery fee, and show every amount before you pay.",
      body: (
        <>
          <ul>
            <li>
              <strong>Groceries</strong> are charged at what the agent actually paid the stall. We don&rsquo;t add a markup.
            </li>
            <li>
              <strong>Service fee:</strong> 7.5% of what was actually bought.
            </li>
            <li>
              <strong>Delivery fee:</strong> shown in the app before you order. It depends on how far you are from the market.
            </li>
            <li>
              <strong>Paying upfront:</strong> you pay the whole estimate before shopping starts: your list, the service fee,
              delivery, and the most bank stamp duty the stall payments could attract. It is held in Qyka&rsquo;s account, and your agent pays the stalls from it.
              {/* LEGAL-CHECK: confirm how customer money held before delivery should be described, and whether it needs a licensed partner. */}
            </li>
            <li>
              <strong>Your final bill:</strong> after shopping, your bill is what was bought, plus the fees. Anything you paid
              beyond that goes back to your Qyka wallet straight away. If the bill came to more (for example, a price rise you
              approved or an item you added), you pay the difference within the time shown in the app. Your order leaves the
              market once it&rsquo;s fully paid.
            </li>
          </ul>
          <p>
            Payments are processed by our payment partner. We never see or store your full card details. The app always shows
            the amounts before you pay; if anything looks wrong, contact us before paying.
          </p>
        </>
      ),
    },
    {
      id: "wallet-and-refunds",
      title: "Your wallet and refunds",
      short: "Money that isn't spent goes back to your Qyka wallet, and you can use it on your next order.",
      body: (
        <>
          <ul>
            <li>If your final bill is less than what you paid upfront, the rest goes back to your Qyka wallet.</li>
            <li>If nothing on your list could be bought, everything you paid goes back to your wallet.</li>
            <li>Wallet money can be used for future Qyka orders. It isn&rsquo;t a bank account and doesn&rsquo;t earn interest.</li>
            <li>
              If you close your account with money in your wallet, contact us and we&rsquo;ll arrange to return it to you.
              {/* LEGAL-CHECK: confirm the payout route and timeline for customer wallet balances. */}
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "cancelling",
      title: "Cancelling an order",
      short: "You can cancel until shopping starts and get your money back to your wallet. After that, the run goes ahead.",
      body: (
        <>
          <p>
            You can cancel in the app any time before your agent starts shopping. If you&rsquo;d already paid, the money goes
            back to your wallet in full.
          </p>
          <p>
            Once shopping has started, money has been sent to stalls on your behalf, so the order can&rsquo;t be cancelled.
            If something has gone wrong, message your agent or contact us and we&rsquo;ll help.
          </p>
        </>
      ),
    },
    {
      id: "delivery",
      title: "Delivery and handover",
      short: "A rider brings your order and gives it to you with a code. The order is done when you confirm you got it.",
      body: (
        <>
          <ul>
            <li>Give a clear address and, where it helps, a landmark or pin, so the rider can find you.</li>
            <li>
              The rider collects your order from the market hub with a code, and you get a code to give the rider at your door.
              Only share your code when you have your order in hand.
            </li>
            <li>
              Times shown in the app are estimates. Traffic, weather and market conditions can cause delays; we&rsquo;ll keep you
              updated in the app.
            </li>
            <li>If no one is there to receive the order, the rider will try to reach you through the app.</li>
          </ul>
        </>
      ),
    },
    {
      id: "problems",
      title: "If something is wrong",
      short: "Report it in the app. Missing items are refunded, quality problems are checked against the photos, and we aim to settle it within 48 hours.",
      body: (
        <>
          <ul>
            <li>
              <strong>Missing item:</strong> a full refund for that item.
            </li>
            <li>
              <strong>Quality problem:</strong> we review it against the purchase photos and arrange a replacement or a refund.
            </li>
            <li>
              <strong>Late delivery:</strong> a credit toward your service fee.
            </li>
          </ul>
          <p>
            Report problems in the app as soon as you can, ideally on the day of delivery, with photos if possible. We aim to
            resolve every report within 48 hours. Every order keeps a record of your list, the transfers to stalls, the photos
            and the hub check, and we use it to settle disagreements fairly.
          </p>
        </>
      ),
    },
    {
      id: "agents-riders-shopkeepers",
      title: "Agents, riders and shopkeepers",
      short: "People who earn with Qyka are approved first, pay stalls by transfer only, and follow the code of conduct they agreed to.",
      body: (
        <>
          <p>If you earn with Qyka as an agent, rider or hub shopkeeper, these extra rules apply:</p>
          <ul>
            <li>
              You must apply and be approved before taking orders. This can include identity checks, guarantors and a call with
              us. Give true information. False details mean the end of your account.
            </li>
            <li>Agents pay stalls by bank transfer through the app. Never take cash from a customer or pay a stall in cash.</li>
            <li>Take the purchase photos the app asks for, and follow the customer&rsquo;s list and approvals.</li>
            <li>Keep customers&rsquo; addresses, phone numbers and lists private, and use them only for the order you&rsquo;re on.</li>
            <li>Be respectful to customers, traders and other Qyka partners.</li>
          </ul>
          <p>
            What you earn, when you&rsquo;re paid and how you withdraw are shown in the app and in the agreement you accepted
            when you applied. {/* LEGAL-CHECK: confirm partners' status (independent contractors or otherwise). */}
          </p>
        </>
      ),
    },
    {
      id: "fair-use",
      title: "Using Qyka fairly",
      short: "Don't use Qyka to break the law, cheat anyone, or harm the service.",
      body: (
        <>
          <p>You must not:</p>
          <ul>
            <li>order anything illegal, or anything a market trader can&rsquo;t lawfully sell to you;</li>
            <li>give false information, pretend to be someone else, or use another person&rsquo;s account or payment method;</li>
            <li>abuse, threaten or harass an agent, rider, shopkeeper, trader or our team;</li>
            <li>try to get around payments, fees or handover codes, or arrange to pay a Qyka partner outside the app;</li>
            <li>copy, scrape, reverse-engineer or overload the app or website.</li>
          </ul>
        </>
      ),
    },
    {
      id: "your-content",
      title: "What you send us",
      short: "Your lists, voice notes, photos and messages stay yours. We only use them to run your orders and keep Qyka safe.",
      body: (
        <>
          <p>
            You keep ownership of what you send through Qyka, such as shopping lists, voice notes, chat messages and photos. You
            give us permission to store, show and share it with the people working on your order, to run that order, settle
            any problem, and keep the service safe. Our <Link href="/legal/privacy">Privacy policy</Link> explains how long we
            keep it.
          </p>
        </>
      ),
    },
    {
      id: "suspension",
      title: "Closing or pausing accounts",
      short: "You can leave any time. We may pause or close an account that breaks these terms.",
      body: (
        <>
          <p>
            You can stop using Qyka at any time, and ask us to close your account by emailing{" "}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Orders already in progress still need to be completed and
            paid for.
          </p>
          <p>
            We may pause or close an account that breaks these terms, puts others at risk, or doesn&rsquo;t pay for an order.
            Where we can, we&rsquo;ll tell you why first and give you a chance to explain.
          </p>
        </>
      ),
    },
    {
      id: "liability",
      title: "Our responsibility to you",
      short: "We'll do our best to get your order right, and put it right when we don't. There are limits to what we can be responsible for.",
      body: (
        <>
          <p>
            We work hard to keep Qyka running and your orders right, but we can&rsquo;t promise the service will never be
            interrupted, or that every item will always be in the market.
          </p>
          <p>
            As far as Nigerian law allows, we are not responsible for indirect losses, and our responsibility for any order is
            limited to the amount you paid for it. Nothing in these terms takes away rights you have by law as a consumer,
            including under the Federal Competition and Consumer Protection Act. {/* LEGAL-CHECK: lawyer to review this clause. */}
          </p>
        </>
      ),
    },
    {
      id: "changes-and-law",
      title: "Changes, and the law that applies",
      short: "If we change these terms, we'll tell you. Nigerian law applies.",
      body: (
        <>
          <p>
            We may update these terms as Qyka grows. When we make an important change, we&rsquo;ll tell you in the app or by
            message before it takes effect. The date at the top shows the latest version.
          </p>
          <p>
            These terms are governed by the laws of the Federal Republic of Nigeria. If we can&rsquo;t settle a disagreement
            between us, it will be handled by the courts of Nigeria.
          </p>
          <p>
            Questions? Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>
        </>
      ),
    },
  ],
};
