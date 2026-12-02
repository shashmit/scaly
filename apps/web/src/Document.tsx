import { Link } from "react-router-dom";
import { SignedIn } from "@clerk/clerk-react";
import { usePageMeta } from "./lib/pageMeta";
import { DocumentLayout, Section, Steps } from "./docs/DocumentLayout";
import { MCP_DOCUMENT_PATH } from "./lib/routeShell";

export const DOCUMENT_META = {
  title: "How Scaly works — Product guide",
  description:
    "Learn how to set up Scaly, issue and share invoices, record payments and TDS, schedule recurring drafts, and connect an AI client with MCP.",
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

const SECTIONS = [
  { id: "start", label: "Getting started" },
  { id: "business", label: "Your business" },
  { id: "customers", label: "Customers" },
  { id: "invoice", label: "Create an invoice" },
  { id: "statuses", label: "Statuses and payments" },
  { id: "assistant", label: "The assistant" },
  { id: "recurring", label: "Recurring invoices" },
  { id: "dashboard", label: "Dashboard and analytics" },
  { id: "connect", label: "Connect two businesses" },
  { id: "settings", label: "Settings" },
  { id: "mcp", label: "Scaly MCP" },
  { id: "reference", label: "Quick reference" },
];

export function Document({ staticRender = false }: { staticRender?: boolean } = {}) {
  usePageMeta(DOCUMENT_META);
  return (
    <DocumentLayout sections={SECTIONS} staticRender={staticRender}>
      <h1 className="doc-h1">How Scaly works</h1>
      <p className="doc-lede">
        Set up your billing details, create and share an invoice, and keep a record of what gets paid.
      </p>

      <Section id="start" title="Getting started">
        <Steps items={[
          { title: "Open your workspace", body: "Choose Sign in to Scaly on the home page. Use Sign up in the form if you’re creating an account." },
          { title: "Add your business", body: "Enter the business you invoice from during setup, or open Customers → Business to add one later." },
          { title: "Add a customer", body: "Choose Customers → Add customer. If you already have a connect code from another Scaly business, use Connect with code." },
        ]} />
      </Section>

      <Section id="business" title="Your business">
        <p>
          Under <strong>Customers → Business</strong>, set up the company name, contact details, billing and shipping addresses,
          and tax ID. Use <strong>Additional details</strong> for information such as bank instructions that should appear on your invoices.
        </p>
        <p>
          Each business profile has its own connect code. Use <strong>Make default</strong> to choose the sender preselected on new invoices.
          <strong> Archive</strong> removes a profile from new invoice choices. Pause or reassign active schedules that use it before archiving.
          Issued invoices keep the sender details they were issued with.
        </p>
      </Section>

      <Section id="customers" title="Customers">
        <p>
          Keep a billing currency, contact details, addresses, and tax information for each customer.
          Use <strong>Show on invoice</strong> beside each address to control whether it appears on the document.
          Changes apply to future invoices. Issued invoices keep their original billing details.
        </p>
        <p>
          A customer must be free of invoice and schedule references before you can delete it. For customers added through a connect code,
          use <strong>Disconnect</strong> to stop future in-app deliveries while retaining both businesses’ invoice history.
        </p>
      </Section>

      <Section id="invoice" title="Create an invoice">
        <p>
          Choose <strong>New invoice</strong> from Dashboard or Invoices. You can also start with an invoice proposal from the assistant.
        </p>
        <Steps items={[
          { title: "Choose who’s billing whom", body: "Select your business in From and your customer in Bill to. Use the shortcuts in the pickers to add either record." },
          { title: "Enter the line items and terms", body: "Enter a description, quantity, and unit price for each line. Choose the invoice date, payment terms, and currency. Add a discount or enter tax as a percentage of the subtotal or as a fixed amount." },
          { title: "Preview and save", body: "Open Preview invoice to choose from seven templates. Use Save draft to create an editable invoice. Leave the number blank to use Scaly’s next available number, or enter your own unique number." },
          { title: "Issue and share", body: "Open the draft and choose Issue invoice. Download PDF to share it yourself. For a connected customer, Send to their business delivers it inside Scaly." },
        ]} />
      </Section>

      <Section id="statuses" title="Statuses and payments">
        <Table
          head={["Status", "Meaning"]}
          rows={[
            ["Draft", "Saved and editable. It becomes a receivable when issued."],
            ["Sent", "Issued and awaiting settlement, including invoices you share yourself."],
            ["Overdue", "Issued and still open after its due date."],
            ["Paid", "The balance is fully settled by recorded cash and any withholding."],
            ["Void", "Cancelled and retained in the invoice history."],
          ]}
        />
        <h3 className="doc-h3">Record cash and withholding</h3>
        <p>
          Open an issued invoice and choose <strong>Record payment</strong>. Enter the amount being settled and the payment date.
          You can add a method or reference. For a partial payment, enter the portion being settled.
          If the customer withheld tax, choose <strong>Deduct TDS</strong>, enter the rate, and choose the amount it applies to.
          Scaly calculates the cash and withholding from those inputs.
        </p>
        <Callout tone="info" title="Cash and settlement">
          A ₹10,000 balance settled with ₹9,000 cash and ₹1,000 TDS is fully paid. Cash reporting shows ₹9,000.
          A connected customer’s report affects the balance after the issuer confirms it.
        </Callout>
        <h3 className="doc-h3">Correct an issued invoice</h3>
        <p>
          An issued invoice is locked. Use <strong>Revise invoice</strong> on an unpaid invoice with no settlements
          to void the original and create a linked draft with a new invoice number. Review and issue the replacement separately.
          Use <strong>Delete invoice</strong> only when you intend to remove the record. Deletion also removes its payments,
          activity, and access for a connected recipient. Its payments disappear from reports.
        </p>
      </Section>

      <Section id="assistant" title="The assistant">
        <p>
          Use <strong>Chat with Scaly</strong> to propose an invoice or a recurring schedule.
          Include the customer, the work, the amount, and the currency.
        </p>
        <Example>Invoice Kaveri Studio INR 40,000 for brand design, plus 18% GST</Example>
        <p>
          Review which customer and sending business Scaly matched, then confirm the proposal
          or open the invoice editor to make changes. Confirming an invoice proposal saves a draft.
          You can also ask about overdue invoices, cash received, or existing schedules.
        </p>
        <p>
          Attach a PDF, PNG, JPEG, or WebP up to 4 MB to extract details from an existing invoice.
          The assistant summarizes the attachment first. Ask it to reuse specific details in a follow-up.
        </p>
      </Section>

      <Section id="recurring" title="Recurring invoices">
        <p>
          In the editor, turn on <strong>Repeat this invoice</strong> and choose weekly, monthly, every three months,
          every six months, or yearly. Saving from the editor creates the schedule and prepares the first draft.
          Manage the schedule under <strong>Recurring</strong>. On mobile, open <strong>Account → Recurring</strong>.
        </p>
        <p>
          A daily job checks schedules at 00:00 UTC and generates due drafts.
          Each draft uses the schedule’s sender, template, currency, and amounts. Open the draft to review and issue it.
        </p>
        <Table
          head={["Action", "What it does"]}
          rows={[
            ["Edit schedule", "Change the schedule details or next run date."],
            ["Generate invoice now", "Prepare the next draft now and advance the schedule by one period."],
            ["Pause schedule", "Suspend draft generation while keeping the schedule."],
            ["Resume or restart", "Make a paused or stopped schedule active again."],
            ["Stop schedule", "Cancel upcoming runs. Existing drafts and issued invoices stay on file."],
          ]}
        />
      </Section>

      <Section id="dashboard" title="Dashboard and analytics">
        <p>
          The dashboard shows outstanding and overdue balances, cash received this month, and recent invoices.
          Choose <strong>Customize</strong> to arrange the figures you want to see.
          Open the Overdue or Outstanding tile to see the matching invoices.
        </p>
        <p>
          Under <strong>Analytics</strong>, <strong>Received</strong> shows confirmed cash from invoices you issued.
          <strong> Paid</strong> shows confirmed outgoing cash on invoices you received.
          Use the charts and monthly breakdowns to review the past 12 months.
        </p>
        <Callout tone="info" title="Reporting currency">
          Scaly uses the reporting currency in Settings and the saved exchange rates where available.
          A warning appears when a total excludes entries without a usable rate or legacy unverified payments.
        </Callout>
      </Section>

      <Section id="connect" title="Connect two businesses">
        <p>
          Open <strong>Customers → Business</strong> and copy your business’s connect code.
          Share it with the business you want to connect. If it’s shared more widely than intended,
          use <strong>Regenerate</strong> to replace it. Existing connections keep working.
        </p>
        <Steps items={[
          { title: "Connect the accounts", body: "The other business opens Customers → Connect with code, chooses its sending business if prompted, and enters the code. Each side gets a Connected customer using the other’s business details." },
          { title: "Send an invoice", body: "Create a draft for the connected customer, then choose Send to their business. The recipient sees it under Invoices → Raised on me and can download the PDF." },
          { title: "Report and confirm a payment", body: "The recipient opens the received invoice and submits a payment report. The issuer reviews it under Invoices → Raised on me → Payments reported to you, then confirms or rejects it. Confirmation updates the balance and reporting." },
        ]} />
        <p>
          Either business can disconnect from its customer record. Both can still read invoices already delivered.
          Reconnecting with a valid code restores the existing connection.
        </p>
      </Section>

      <Section id="settings" title="Settings">
        <p>
          Update your name in <strong>Profile</strong>. Under <strong>Defaults</strong>, set your reporting currency,
          theme, and default invoice template, then choose <strong>Save settings</strong>.
          <strong> Sign out</strong> ends the current browser session.
        </p>
        <p>
          <strong>Delete account</strong> permanently removes the sign-in and closes access to the workspace. Scaly retains financial records.
        </p>
      </Section>

      <Section id="mcp" title="Connect an AI client with MCP">
        <p>
          Use Scaly MCP to look up invoices, find customers, and check dashboard totals from a compatible AI client.
          The tools have read-only access. <a href={MCP_DOCUMENT_PATH}>Read the Scaly MCP guide</a>.
        </p>
      </Section>

      <Section id="reference" title="Quick reference">
        <Table
          head={["To", "Go to"]}
          rows={[
            ["Add a sender or find a connect code", "Customers → Business"],
            ["Find an invoice or filter by status", "Invoices → Raised by me"],
            ["Find a received invoice or review a report", "Invoices → Raised on me"],
            ["Record a payment", "Open an issued invoice → Record payment"],
            ["Manage scheduled drafts", "Recurring"],
            ["Connect an AI client", "Settings → Scaly MCP"],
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
    </DocumentLayout>
  );
}

/* ---------------------------------------------------------------- pieces */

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

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 10h11M11 5l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
