/**
 * The landing page's questions and answers. One list, used twice: rendered on
 * the page, and published as FAQPage structured data. Search and answer
 * engines only trust the markup when it matches text a visitor can read, so
 * both must come from here.
 *
 * Every answer describes what the product does today. When a feature ships or
 * changes, this is one of the places to update.
 */
export const LANDING_FAQ: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: "What is Scaly?",
    a: "Scaly is invoicing software for freelancers and small teams. You describe the work in a sentence, Scaly drafts the invoice, and you review it before anything is created. It then keeps track of what has been paid and what is still owed.",
  },
  {
    q: "How does the AI assistant create an invoice?",
    a: "You type what you did, for whom and for how much, or attach an invoice you already have as a PDF or image. The assistant matches the client, fills in the line items and tax, and shows you a draft. Nothing is saved until you confirm it, and you can open the draft in the editor to change anything first.",
  },
  {
    q: "How do I send an invoice to my client?",
    a: "Download it as a PDF in one of seven templates and send it the way you normally would. If your client also uses Scaly, connect with a code and the invoice arrives in their inbox directly. Scaly does not email invoices on your behalf.",
  },
  {
    q: "Can Scaly handle GST and TDS?",
    a: "You can add tax to an invoice as a percentage of the subtotal or as a fixed amount, and show a customer's GST number on the document. When a client deducts TDS before paying, you record the cash received and the tax withheld together, so the invoice settles for the right amount.",
  },
  {
    q: "Does Scaly collect payments?",
    a: "No. Scaly tracks payments rather than processing them. You record each payment as it arrives, in full or in part, and a connected client can report a payment for you to confirm.",
  },
  {
    q: "Which currencies can I invoice in?",
    a: "US dollars, euros, British pounds, Indian rupees, Japanese yen, and Australian, Canadian and Singapore dollars. Each customer has a billing currency, and your dashboard reports in the currency you choose.",
  },
  {
    q: "Can I bill a client on a schedule?",
    a: "Yes. Set an invoice to repeat weekly, monthly, every three or six months, or yearly. Scaly prepares each one as a draft on schedule, and you review and issue it.",
  },
];
