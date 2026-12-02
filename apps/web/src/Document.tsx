import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SignedIn, SignedOut } from "@clerk/clerk-react";
import "./landing/landing.css";
import { usePageMeta } from "./lib/pageMeta";
import { FooterLinks } from "./landing/PublicFooter";

export const DOCUMENT_META = {
  title: "How Scaly works — Product guide",
  description:
    "The Scaly manual: set up your business, add customers, create and send invoices, track payment, use the AI assistant, schedule recurring billing, and connect with other businesses.",
  path: "/document",
};

/**
 * The manual, at /document. Public on purpose: it explains what the product
 * does before you have an account, and it's the page you send someone when
 * asking them to connect with your code.
 *
 * Content order follows the order a real account happens in — set up, invoice,
 * get paid, automate — and ends with the two-business connection flow, which is
 * the only part that needs both sides to do something.
 */

type Section = { id: string; label: string };

const SECTIONS: Section[] = [
  { id: "start", label: "Getting started" },
  { id: "business", label: "Your business" },
  { id: "customers", label: "Customers" },
  { id: "invoice", label: "Create an invoice" },
  { id: "statuses", label: "Statuses & payment" },
  { id: "assistant", label: "The assistant" },
  { id: "recurring", label: "Recurring invoices" },
  { id: "dashboard", label: "Dashboard & analytics" },
  { id: "connect", label: "Connect two businesses" },
  { id: "settings", label: "Settings" },
  { id: "reference", label: "Reference" },
];

export function Document({ staticRender = false }: { staticRender?: boolean } = {}) {
  usePageMeta(DOCUMENT_META);
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  // Highlight the section you're reading. rootMargin pulls the trigger line to
  // roughly a third down the viewport, so a heading counts as "current" once
  // it's comfortably on screen rather than the instant it touches the top.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-96px 0px -66% 0px", threshold: 0 }
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <div className="lp doc">
      <header className="lp-nav doc-nav">
        <Link className="lp-wordmark" to="/">
          <TramMark />
          <span>Scaly</span>
        </Link>
        <nav className="lp-navlinks">
          {staticRender ? <Link className="lp-navlink" to="/">Sign in</Link> : <>
          <SignedIn>
            <Link className="lp-navlink" to="/dashboard">Back to app</Link>
          </SignedIn>
          <SignedOut>
            <Link className="lp-navlink" to="/">Sign in</Link>
          </SignedOut>
          </>}
        </nav>
      </header>

      <div className="doc-shell">
        <aside className="doc-toc" aria-label="On this page">
          <span className="eyebrow doc-toc-title">On this page</span>
          <ol className="doc-toc-list">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className={`doc-toc-link ${active === s.id ? "doc-toc-link--active" : ""}`}>
                  {s.label}
                </a>
              </li>
            ))}
          </ol>
        </aside>

        <main className="doc-main">
          <p className="doc-eyebrow mono">Documentation</p>
          <h1 className="doc-h1">How Scaly works</h1>
          <p className="doc-lede">
            Everything from signing in to sending an invoice straight to another
            business's Scaly account. Read it top to bottom the first time — the
            order matches the order things happen in a real account.
          </p>

          <Section id="start" eyebrow="Step one" title="Getting started">
            <Steps
              items={[
                {
                  title: "Sign in",
                  body: "On the landing page, click Sign in to Scaly. The form opens inside the ticket — no separate page. Signing in for the first time creates your workspace; there's no separate sign-up step to hunt for.",
                },
                {
                  title: "Add the business you invoice as",
                  body: "Go to Customers → Business → Add your business. This is the From block on every invoice, so nothing can be sent until it exists.",
                },
                {
                  title: "Add someone to bill",
                  body: "Customers → Add customer. Or, if they also use Scaly, skip typing and use Connect with code instead.",
                },
              ]}
            />
            <Callout tone="info" title="Two sides, two lists">
              <strong>Business</strong> is who you invoice <em>as</em>.{" "}
              <strong>Customers</strong> are who you invoice <em>to</em>. Both live
              under Customers, as tabs. The word "business" always means your side.
            </Callout>
          </Section>

          <Section id="business" eyebrow="Your side" title="Your business">
            <p>
              You can hold more than one — a studio and a side consultancy, say.
              Each is a separate From block with its own connect code.
            </p>
            <Table
              head={["Field", "Where it shows up"]}
              rows={[
                ["Business name", "The bold first line of the From block"],
                ["Address", "Under the name, as typed, line breaks kept"],
                ["Billing email, Phone", "Under the address"],
                ["Tax ID / GST number", "Printed with your details for compliance"],
                ["Additional details", "A free-text block under From — bank details, payment terms"],
              ]}
            />
            <h3 className="doc-h3">Default, Edit, Archive</h3>
            <p>
              The one marked <Chip>Default</Chip> is pre-selected on new invoices;
              use <strong>Make Default</strong> to move it. <strong>Archive</strong>{" "}
              hides a business from new invoices without touching the ones it already
              issued — financial records keep their issuer. Archiving is refused while
              an active recurring schedule still points at it.
            </p>
          </Section>

          <Section id="customers" eyebrow="Their side" title="Customers">
            <p>
              A customer carries their own currency, addresses and notes. Two
              toggles, <strong>Show on invoice</strong>, decide whether the billing
              and shipping addresses print — some clients want a PO box on paper and
              a warehouse for delivery, some want neither.
            </p>
            <Callout tone="warn" title="Deleting is deliberately hard">
              A customer with invoices or an active recurring schedule can't be
              deleted. Deleting them would orphan financial records that still count
              toward your totals. Nothing is silently destroyed.
            </Callout>
            <p>
              Each customer's details are <strong>snapshotted onto the invoice</strong>{" "}
              when it's issued. Rename a client next year and last year's invoices
              still show the name you actually billed.
            </p>
          </Section>

          <Section id="invoice" eyebrow="The main event" title="Create an invoice">
            <p>
              <strong>New invoice</strong> sits on the dashboard and at the top of
              the Invoices page. The editor is one sheet you fill in from top to
              bottom, with a running summary beside it. <strong>Preview invoice</strong>{" "}
              shows the customer's copy in the template you choose — exactly what
              the PDF will look like.
            </p>
            <Steps
              items={[
                {
                  title: "Pick both parties",
                  body: "Open Parties and billing details at the top of the sheet. From and Bill to each have a New business / New customer shortcut if the one you want doesn't exist yet.",
                },
                {
                  title: "Set the meta",
                  body: "Under Invoice settings, pick the invoice date and payment terms; the due date follows (Edit sets one by hand). Tax can be a percentage of the subtotal or a fixed amount. Leave Invoice number blank and the server allocates the next number in your sequence (INV-0001, INV-0002, …) when you save. Currency defaults from the customer, then your account default.",
                },
                {
                  title: "Add line items",
                  body: "Item, unit price, quantity. Each line shows its total and the summary beside the sheet adds them up. Add item for more; Remove takes one out.",
                },
                {
                  title: "Save it",
                  body: "Save draft. It's saved as a Draft and opens on its own page — nothing has been sent to anyone yet. From there you can edit it, download the PDF, or issue it.",
                },
              ]}
            />
            <Callout tone="info" title="Why the number is blank">
              Most tax regimes require sequential, gapless invoice numbers. Letting
              the server allocate on save guarantees that; typing your own is allowed
              but must stay unique.
            </Callout>
          </Section>

          <Section id="statuses" eyebrow="Money" title="Statuses & payment">
            <p>There are five, and they mean exactly one thing each.</p>
            <Table
              head={["Status", "Meaning"]}
              rows={[
                ["Draft", "Created, not issued. Editable in full, deletable."],
                ["Sent", "Issued and awaiting payment."],
                ["Overdue", "Issued, past its due date, still unpaid. Set automatically."],
                ["Paid", "Settled. A payment exists covering the total."],
                ["Void", "Cancelled, kept for the audit trail."],
              ]}
            />
            <p>
              A draft's page has an <strong>Issue invoice</strong> button; issuing
              moves it to Sent. <strong>Mark overdue</strong> and{" "}
              <strong>Void invoice</strong> are in the ⋯ menu beside it. An invoice
              becomes Paid when the payments recorded against it cover its total —
              revenue reporting is payment-derived, so the status follows the cash.
            </p>
            <Callout tone="warn" title="Issued invoices freeze">
              Once an invoice leaves Draft, who it's from and to is fixed. Edit a note
              on a months-old invoice and it won't quietly restate the legal parties.
              To change them, void it and issue a new one. An invoice with payments
              can't be deleted either — void it.
            </Callout>
          </Section>

          <Section id="assistant" eyebrow="Shortcut" title="The assistant">
            <p>
              The bar at the bottom of every screen — <em>Chat with Scaly…</em> —
              drafts invoices from a sentence.
            </p>
            <Example>Invoice Meridian Studio for 12 hours of brand design at $95 an hour</Example>
            <p>
              It matches the client and the sending business, fills in the line items,
              and stops. You get <strong>Create invoice</strong>,{" "}
              <strong>Open in editor</strong> and <strong>Discard</strong>. Nothing is
              created until you choose. If it had to guess at a name it says which
              record it landed on.
            </p>
          </Section>

          <Section id="recurring" eyebrow="Automate" title="Recurring invoices">
            <p>
              In the editor, tick <strong>Repeat this invoice</strong> and pick an
              interval: weekly, monthly, every 3 months, every 6 months, or yearly.
              The schedule then lives under <strong>Recurring</strong>.
            </p>
            <p>
              A job runs <strong>daily at 00:00 UTC</strong> and issues whatever is
              due. The sending business is pinned when you create the schedule, so
              changing your default sender later doesn't retroactively change who
              future invoices come from.
            </p>
            <Table
              head={["Action", "What it does"]}
              rows={[
                ["Edit", "Change the interval, next run date or note"],
                ["Pause", "Stops issuing; keeps the schedule"],
                ["Resume / Restart", "Starts issuing again"],
                ["Stop", "Cancels the schedule for good"],
              ]}
            />
          </Section>

          <Section id="dashboard" eyebrow="Overview" title="Dashboard & analytics">
            <p>
              The dashboard opens on KPI tiles — overdue, paid this month, due soon,
              revenue, transactions, forecast — plus a revenue trend and your recent
              invoices. <strong>Customize</strong> adds and removes tiles, and the
              layout is saved to your account.
            </p>
            <p>
              <strong>Analytics</strong> is the same numbers with room to breathe: a
              12-month revenue curve and a month-by-month breakdown.{" "}
              <strong>Invoices</strong> is every invoice you've ever sent, paged.
            </p>
            <Callout tone="info" title="Revenue follows payments, not invoices">
              Issuing an invoice doesn't move revenue. Recording a payment does. That's
              why "Paid this month" and the trend can differ from what you've billed.
              A daily job at 02:00 UTC moves issued, unpaid, past-due invoices to
              Overdue; exchange rates refresh at 01:00 UTC for cross-currency
              reporting.
            </Callout>
          </Section>

          <Section id="connect" eyebrow="End to end" title="Connect two businesses">
            <p>
              If the business you bill also uses Scaly, you can skip email entirely.
              Connect once with a code, then invoices travel inside Scaly: you press
              Send, it appears in their Inbox, and when they mark it paid your books
              update.
            </p>

            <h3 className="doc-h3">Your connect code</h3>
            <p>
              Every business has one, shown on <strong>Customers → Business</strong>{" "}
              in the form <Chip mono>SCL-7K2M-9QX4</Chip> — hit <strong>Copy</strong>{" "}
              and send it however you like: a message, an email signature, a business
              card. Scaly never contacts anyone on your behalf.
            </p>
            <Callout tone="warn" title="Treat it like a password">
              Anyone holding the code can connect and send you invoices.{" "}
              <strong>Regenerate</strong> kills the old code immediately if it leaks.
              Connections already made keep working — they don't depend on the code.
            </Callout>

            <h3 className="doc-h3">The flow, both sides</h3>
            <Steps
              accent
              items={[
                {
                  title: "They connect",
                  body: "Customers → Connect with code → paste your code → Connect. Case, spaces and hyphens don't matter. If they hold several businesses they pick which one is connecting.",
                },
                {
                  title: "Both sides get a customer",
                  body: "You appear in their Customers, they appear in yours, each pre-filled from the other's business profile and badged Connected. Neither of you typed the other's details.",
                },
                {
                  title: "Someone sends an invoice",
                  body: "Create an invoice to that connected customer as normal, open it, and press the Send button — it names them, e.g. “Send to Meridian Studio”. The invoice becomes Sent and the button turns into a dated “Sent to Meridian Studio” line.",
                },
                {
                  title: "It lands in their Inbox",
                  body: "Inbox appears in their sidebar with a count of unpaid received invoices. They can open it, read the same invoice you see, and download the PDF.",
                },
                {
                  title: "They mark it paid",
                  body: "Mark as paid records the full balance against your invoice — tagged as confirmed by them — and flips it to Paid. Your dashboard, analytics and history all update.",
                },
              ]}
            />

            <h3 className="doc-h3">What each side can do</h3>
            <Table
              head={["", "Sender", "Recipient"]}
              rows={[
                ["See the invoice & PDF", "Yes", "Yes"],
                ["Edit line items, dates, notes", "Yes", "No"],
                ["Change the status", "Yes", "Mark as paid only"],
                ["See your other invoices or customers", "—", "No"],
              ]}
            />
            <p>
              No copy of the invoice is handed over. The recipient reads your record
              through a grant tied to that one invoice, which is why they can never
              see anything else in your account.
            </p>

            <h3 className="doc-h3">Disconnecting</h3>
            <p>
              Either side can <strong>Disconnect</strong> from the customer's row.
              Neither can send new invoices afterwards, but invoices already sent stay
              readable to both — a delivered invoice is a record. The customer rows
              remain, badged <Chip>Disconnected</Chip> — and reconnecting with the
              code later revives the same connection rather than creating duplicates.
            </p>
            <Callout tone="info" title="If a code doesn't work">
              "That code doesn't match any business" means it's wrong, regenerated, or
              belongs to an archived business. Your own code is refused — you can't
              connect to yourself. Entering a code you're already connected to is
              harmless and simply says so.
            </Callout>
          </Section>

          <Section id="settings" eyebrow="Preferences" title="Settings">
            <p>
              <strong>Account</strong> shows who you're signed in as.{" "}
              Edit your name with <strong>Save profile</strong>; your
              verified email is read-only. <strong>Sign out</strong> returns you to the landing page.
            </p>
            <p>
              <strong>Defaults</strong> holds your default currency — used for new
              invoices and customers that don't set their own — and the light/dark
              theme. Both apply once you press <strong>Save settings</strong>.
            </p>
          </Section>

          <Section id="reference" eyebrow="Cheat sheet" title="Reference">
            <Table
              head={["I want to…", "Go to"]}
              rows={[
                ["Bill someone new", "Customers → Add customer"],
                ["Change my From block", "Customers → Business → Edit"],
                ["Find my connect code", "Customers → Business"],
                ["Add a business that uses Scaly", "Customers → Connect with code"],
                ["Send an invoice inside Scaly", "Open the invoice → Send to …"],
                ["See invoices sent to me", "Inbox"],
                ["Set up a retainer", "New invoice → Repeat this invoice"],
                ["Check what's overdue", "Dashboard → Overdue tile"],
                ["Find an old invoice", "Invoices"],
                ["Change currency or theme", "Settings → Defaults"],
              ]}
            />
            {!staticRender && <SignedIn>
              <div className="doc-cta">
                <Link className="lp-signin lp-signin--cta" to="/dashboard">
                  Back to your dashboard
                  <Arrow />
                </Link>
              </div>
            </SignedIn>}
          </Section>
        </main>
      </div>

      <footer className="lp-foot">
        <picture style={{ display: "contents" }}>
          <source type="image/avif" srcSet="/illustrations/footer-landscape.avif" />
          <img className="lp-foot-art" src="/illustrations/footer-landscape.webp" alt="" width={2172} height={724} loading="lazy" decoding="async" />
        </picture>
        <div className="lp-foot-inner">
          <span className="lp-wordmark lp-wordmark--foot">
            <TramMark />
            <span>Scaly</span>
          </span>
          <FooterLinks />
          <span className="lp-foot-note">Invoicing for freelancers and small teams · © 2026</span>
        </div>
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------- pieces */

function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="doc-section" id={id}>
      <span className="eyebrow doc-section-eyebrow">{eyebrow}</span>
      <h2 className="doc-h2">{title}</h2>
      {children}
    </section>
  );
}

/** A real sequence, so the numbers carry information. */
function Steps({ items, accent }: { items: Array<{ title: string; body: string }>; accent?: boolean }) {
  return (
    <ol className={`doc-steps ${accent ? "doc-steps--accent" : ""}`}>
      {items.map((item, i) => (
        <li key={item.title} className="doc-step">
          <span className="doc-step-num mono">{String(i + 1).padStart(2, "0")}</span>
          <div>
            <h4 className="doc-step-title">{item.title}</h4>
            <p className="doc-step-body">{item.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Callout({
  tone,
  title,
  children,
}: {
  tone: "info" | "warn";
  title: string;
  children: React.ReactNode;
}) {
  return (
    <aside className={`doc-callout doc-callout--${tone}`}>
      <p className="doc-callout-title">{title}</p>
      <p className="doc-callout-body">{children}</p>
    </aside>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="doc-table-wrap">
      <table className="doc-table">
        <thead>
          <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Example({ children }: { children: React.ReactNode }) {
  return (
    <div className="doc-example">
      <span className="eyebrow">You type</span>
      <p className="doc-example-text">“{children}”</p>
    </div>
  );
}

function Chip({ children, mono }: { children: React.ReactNode; mono?: boolean }) {
  return <span className={`doc-chip ${mono ? "mono" : ""}`}>{children}</span>;
}

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 10h11M11 5l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TramMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M14 3v3M11 6h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="5" y="7" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 15h18" stroke="currentColor" strokeWidth="1.8" />
      <rect x="8" y="10" width="3.5" height="3" fill="currentColor" />
      <rect x="12.25" y="10" width="3.5" height="3" fill="currentColor" />
      <rect x="16.5" y="10" width="3.5" height="3" fill="currentColor" />
      <circle cx="10" cy="23" r="1.8" fill="currentColor" />
      <circle cx="18" cy="23" r="1.8" fill="currentColor" />
    </svg>
  );
}
