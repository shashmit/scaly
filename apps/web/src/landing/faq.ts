import { MCP_DOCUMENT_PATH } from "../lib/routeShell";

// Shared by the visible FAQs and the prerendered FAQPage markup.
export const LANDING_FAQ: ReadonlyArray<{ q: string; a: string; guide?: { href: string; label: string } }> = [
  {
    q: "Can I create an invoice without AI?",
    a: "Yes. Open New invoice to enter the line items, dates, currency, tax, and discount yourself. You can preview a template, save the draft, and issue it when it’s ready.",
  },
  {
    q: "How does the AI assistant help?",
    a: "Describe the work and who to bill, and the assistant prepares an invoice proposal for you to review. You can also attach a PDF or image to extract its details in chat. Review any extracted information before billing from it.",
  },
  {
    q: "How do I send an invoice to my client?",
    a: "Issue the invoice, download the PDF, and share it by email or message yourself. For a customer connected through Scaly, use Send to deliver it directly to their Raised on me tab. Scaly does not email invoices on your behalf.",
  },
  {
    q: "Can Scaly handle GST and TDS?",
    a: "Enter invoice tax as a percentage or fixed amount and include the customer’s GST number. When a customer deducts TDS, record the withholding alongside the cash received. Both reduce the open balance. Only cash received counts as cash in reporting.",
  },
  {
    q: "Does Scaly collect payments?",
    a: "Scaly tracks payments rather than processing them. Record each payment after it arrives. A connected recipient can also submit a payment report for the issuer to confirm.",
  },
  {
    q: "Which currencies can I invoice in?",
    a: "Scaly supports USD, EUR, GBP, INR, JPY, AUD, CAD, and SGD. A customer can have a billing currency, and you choose your account’s reporting currency in Settings.",
  },
  {
    q: "Can I bill a client on a schedule?",
    a: "Yes. Choose a weekly, monthly, quarterly, six-monthly, or yearly schedule. Scaly generates drafts for you to review and issue.",
  },
  {
    q: "Can I connect my own AI client?",
    a: "Yes. Generate a key under Settings → Scaly MCP and connect a client that supports Streamable HTTP and bearer authentication. The key gives read-only access to invoices, customer lookup, and dashboard totals.",
    guide: { href: MCP_DOCUMENT_PATH, label: "Read the MCP setup guide" },
  },
];
