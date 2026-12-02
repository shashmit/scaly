/**
 * The blog, as data. Each post is plain structured content so that one source
 * feeds the page, the prerendered HTML, the sitemap and the structured data.
 *
 * Writing rules for anything added here:
 *  - Open with `answer`: the question answered in two or three sentences. It
 *    is what a search or answer engine quotes, so it must stand on its own.
 *  - No invented statistics, quotes or customers.
 *  - Tax and legal detail is described in general terms and points the reader
 *    to current official rules; rates and thresholds change.
 *  - Anything said about Scaly must be true of the product today.
 *
 * Inline text supports [links](/path) and **bold**.
 */
export type Block =
  | { p: string }
  | { h: string }
  | { list: string[] }
  | { steps: string[] }
  | { table: { head: string[]; rows: string[][] } }
  | { note: string }
  | { quote: string };

export interface Post {
  slug: string;
  title: string;
  /** Meta description and index summary, around 150 characters. */
  description: string;
  /** YYYY-MM-DD. */
  date: string;
  readMinutes: number;
  answer: string;
  body: Block[];
  faq: Array<{ q: string; a: string }>;
  related: string[];
}

export const POSTS: readonly Post[] = [
  {
    slug: "how-to-write-an-invoice",
    title: "How to write an invoice: the nine things every invoice needs",
    description: "The nine details every invoice should carry, the mistakes that get invoices sent back, and what to do when you need to correct one.",
    date: "2026-12-02",
    readMinutes: 4,
    answer:
      "An invoice needs nine things: who is billing, who is being billed, a unique invoice number, the date it was issued, when payment is due, what was supplied with its quantity and price, any tax charged, the total owed, and how to pay. Leave one out and you have given the client a reason to send it back.",
    body: [
      { h: "The nine details" },
      {
        steps: [
          "**Your details.** Your name or business name, address and a contact. If you are registered for tax, your tax number goes here too.",
          "**The client's details.** The legal name of whoever is paying, and the address their accounts team expects to see.",
          "**An invoice number.** Unique, and part of a sequence. It is how both of you will refer to this bill from now on.",
          "**The issue date.** The day the invoice is raised. Payment terms are counted from it.",
          "**The due date.** Write the actual date as well as the terms. \"Due 16 December 2026\" is harder to misread than \"Net 14\".",
          "**What you supplied.** One line per thing, each with a description, a quantity and a unit price. Be specific enough that someone who was not in the room can approve it.",
          "**Tax.** The rate and the amount, shown separately from the subtotal.",
          "**The total.** The one figure the client has to pay, in a named currency.",
          "**How to pay.** Bank details or another payment method, plus any reference they should quote.",
        ],
      },
      { h: "What gets invoices sent back" },
      {
        list: [
          "A vague line item such as \"Services\". Approvers reject what they cannot recognise.",
          "The wrong legal entity. Large clients often have several, and only one of them is on your contract.",
          "A missing purchase order number, when the client's process requires one.",
          "Arithmetic that does not add up, usually tax worked out on the wrong base.",
          "No due date, which leaves payment to the client's default cycle.",
        ],
      },
      { h: "If you need to change an invoice after sending it" },
      {
        p: "Do not quietly edit it. The client may already have recorded the original, and two documents with the same number and different totals is how disputes start. Cancel the original and issue a corrected invoice with a new number, or issue a credit note for the difference. Keep the cancelled one on file.",
      },
      {
        p: "This is why Scaly locks an invoice once it is issued. To change it you revise it, which voids the original and opens a corrected draft, so there is always a clean trail. See [how invoice numbering works](/blog/invoice-numbering) for why the gap matters.",
      },
    ],
    faq: [
      {
        q: "Is an invoice a legal document?",
        a: "An invoice is a commercial record of a sale and a request for payment. Whether particular details are legally required depends on your country and on whether you are registered for tax, so check the rules that apply to you.",
      },
      {
        q: "Does an invoice need a signature?",
        a: "Usually not for the invoice to be payable, though some tax regimes require a signature or digital signature on a tax invoice. A client's internal process may also ask for one.",
      },
      {
        q: "What is the difference between an invoice date and a due date?",
        a: "The invoice date is when the bill was raised. The due date is the last day payment is expected, worked out from the invoice date and the payment terms.",
      },
    ],
    related: ["net-30-payment-terms", "invoice-numbering", "invoice-vs-receipt-vs-estimate"],
  },
  {
    slug: "net-30-payment-terms",
    title: "Net 30 explained: choosing payment terms that get you paid",
    description: "What Net 30, Net 14, due on receipt and 2/10 Net 30 mean, when the clock starts, and how to pick terms your clients will actually meet.",
    date: "2026-12-02",
    readMinutes: 4,
    answer:
      "Net 30 means the full invoice amount is due 30 calendar days after the invoice date. It is a common default between businesses, but it is a choice, not a rule: shorter terms such as Net 14 or due on receipt are normal for freelancers and small suppliers.",
    body: [
      { h: "The common terms" },
      {
        table: {
          head: ["Term", "Meaning", "Typical use"],
          rows: [
            ["Due on receipt", "Pay as soon as the invoice arrives", "Small jobs, new clients, deposits"],
            ["Net 7", "Due 7 days after the invoice date", "Freelance and short projects"],
            ["Net 14", "Due 14 days after the invoice date", "A reasonable default for small suppliers"],
            ["Net 30", "Due 30 days after the invoice date", "Established business customers"],
            ["Net 60", "Due 60 days after the invoice date", "Large buyers with long approval cycles"],
            ["2/10 Net 30", "2% off if paid within 10 days, otherwise the full amount in 30", "When you want cash sooner and can afford the discount"],
          ],
        },
      },
      { h: "When does the clock start?" },
      {
        p: "From the invoice date, unless your contract says otherwise. Not from when the work was delivered, and not from when the client opened the email. That is why raising the invoice promptly matters: every day you wait to send it is a day added to when you are paid.",
      },
      { h: "How to choose" },
      {
        list: [
          "**Start from your own costs.** If you pay people or suppliers monthly, Net 60 means financing your client for a month.",
          "**Ask about their payment run.** Many companies pay on fixed dates. Net 14 means little if they only pay on the last Friday of the month.",
          "**Be shorter with new clients.** Trust is earned. You can lengthen terms later; shortening them is an awkward conversation.",
          "**Put the terms in the contract, then repeat them on the invoice.** Terms that appear only on the invoice are easy to dispute.",
        ],
      },
      { h: "Write the date, not just the term" },
      {
        p: "\"Net 30\" asks the reader to do arithmetic. \"Due 1 January 2027\" does not. Put both on the invoice. In Scaly you pick the terms and the due date follows the invoice date, and both are printed on the document.",
      },
      {
        note: "Late fees and interest are only enforceable if they were agreed beforehand or the law where you trade provides for them. Adding a penalty to an invoice after the fact rarely holds.",
      },
    ],
    faq: [
      {
        q: "Is Net 30 thirty business days or calendar days?",
        a: "Calendar days, including weekends and holidays, unless your contract defines it differently.",
      },
      {
        q: "What does 2/10 Net 30 mean?",
        a: "The client may take 2% off the invoice if they pay within 10 days. If they do not, the full amount is due within 30 days.",
      },
      {
        q: "Can I change payment terms for an existing client?",
        a: "Yes, for future invoices, with notice. Terms on invoices already issued stay as they were unless the client agrees to change them.",
      },
    ],
    related: ["how-to-chase-a-late-invoice", "how-to-write-an-invoice", "deposits-and-part-payments"],
  },
  {
    slug: "gst-invoice-format-india",
    title: "GST invoice format: what a tax invoice in India must contain",
    description: "The details a GST tax invoice must show, how CGST, SGST and IGST differ, and the common mistakes that hold up a buyer's input tax credit.",
    date: "2026-12-02",
    readMinutes: 5,
    answer:
      "A GST tax invoice must show the supplier's name, address and GSTIN, a unique serial number, the date of issue, the recipient's details, the HSN or SAC code, a description with quantity and value, the taxable value, the rate and amount of each tax, the place of supply, and the supplier's signature.",
    body: [
      { h: "The required details" },
      {
        list: [
          "Name, address and GSTIN of the supplier.",
          "A consecutive serial number of no more than 16 characters, unique within the financial year.",
          "The date of issue.",
          "Name, address and GSTIN of the recipient, where the recipient is registered.",
          "The HSN code for goods or the SAC for services.",
          "A description of the goods or services, with quantity and unit where they apply.",
          "The total value, and the taxable value after any discount.",
          "The rate and the amount of tax, shown separately as CGST, SGST or UTGST, or IGST.",
          "The place of supply, with the state name, for a supply between states.",
          "Whether tax is payable under reverse charge.",
          "The signature or digital signature of the supplier or an authorised person.",
        ],
      },
      { h: "CGST and SGST, or IGST?" },
      {
        table: {
          head: ["Supply", "Tax shown on the invoice"],
          rows: [
            ["Within one state", "CGST and SGST, each at half the total rate"],
            ["Within a union territory", "CGST and UTGST"],
            ["Between two states", "IGST at the full rate"],
          ],
        },
      },
      {
        p: "The split depends on the place of supply, not on where your office happens to be. Getting it wrong is one of the commonest reasons a buyer cannot claim the credit.",
      },
      { h: "When to issue it" },
      {
        p: "For goods, at or before the time the goods are removed for supply. For services, within thirty days of the service being supplied. Raising the invoice late does not move the tax date in your favour.",
      },
      { h: "Mistakes that block the buyer's credit" },
      {
        list: [
          "A wrong or missing GSTIN for the recipient.",
          "IGST charged where CGST and SGST applied, or the reverse.",
          "A serial number reused, or a gap the buyer's auditor asks about.",
          "A taxable value that does not match what was reported in your return.",
        ],
      },
      {
        note: "This is a general guide, not tax advice. E-invoicing applies above a turnover threshold that has been lowered more than once, and the number of HSN digits required also depends on turnover. Check the current rules on the GST portal or with your accountant.",
      },
      {
        p: "If part of your payment is then held back as income tax, that is a separate matter from GST. See [TDS on invoices](/blog/tds-on-invoices).",
      },
    ],
    faq: [
      {
        q: "What is the difference between a tax invoice and a bill of supply?",
        a: "A tax invoice is issued for a taxable supply and shows the tax charged. A bill of supply is issued when no tax can be charged, for example for exempt supplies or by a supplier under the composition scheme.",
      },
      {
        q: "How long can a GST invoice number be?",
        a: "Up to 16 characters. It can use letters, numbers, a hyphen and a slash, and must be consecutive and unique within the financial year.",
      },
      {
        q: "Do I need the customer's GSTIN on the invoice?",
        a: "Yes when the customer is registered. Without it they cannot claim input tax credit on your invoice.",
      },
    ],
    related: ["tds-on-invoices", "invoice-numbering", "how-to-write-an-invoice"],
  },
  {
    slug: "tds-on-invoices",
    title: "TDS on invoices: why your client paid less than you billed",
    description: "What tax deducted at source means for a freelancer or small business in India, a worked example, and how to record a payment that arrives short.",
    date: "2026-12-02",
    readMinutes: 4,
    answer:
      "TDS, or tax deducted at source, is income tax your client withholds from your payment and deposits with the government in your name. You still earned the full invoice amount. The part held back is a tax credit that you claim when you file your return.",
    body: [
      { h: "A worked example" },
      {
        p: "You invoice ₹1,00,000 for consulting, plus 18% GST of ₹18,000. The invoice total is ₹1,18,000. Suppose TDS applies at 10%, used here only as an illustration.",
      },
      {
        table: {
          head: ["", "Amount"],
          rows: [
            ["Fee before GST", "₹1,00,000"],
            ["GST at 18%", "₹18,000"],
            ["Invoice total", "₹1,18,000"],
            ["TDS at 10% of the fee", "₹10,000"],
            ["Cash you receive", "₹1,08,000"],
          ],
        },
      },
      {
        p: "When GST is shown separately on the invoice, TDS is generally worked out on the fee and not on the GST. The client pays you ₹1,08,000 and deposits ₹10,000 against your PAN. The invoice is fully settled: ₹1,08,000 in cash plus ₹10,000 in tax credit equals ₹1,18,000.",
      },
      { h: "How to record it" },
      {
        p: "Do not mark the invoice as part paid, and do not write off the difference. Record one settlement made of two parts: the cash received and the tax withheld. Your books then show the whole invoice cleared, and the withheld amount is tracked separately for your tax return.",
      },
      {
        p: "In Scaly, tick **Deduct TDS** when you record the payment, enter the rate, and choose what it is calculated on. The balance, the cash figure and the withheld figure are kept apart, so revenue reports count only the cash while the invoice still settles in full.",
      },
      { h: "What to check afterwards" },
      {
        steps: [
          "Ask the client for the TDS certificate for the quarter.",
          "Check that the credit appears in your tax statement on the income tax portal. If it does not, the client has not deposited it or has used the wrong PAN.",
          "Claim the credit when you file. If it exceeds the tax you owe, the difference comes back as a refund.",
        ],
      },
      {
        note: "Rates depend on the kind of payment and on who is paying, and they change with budgets. The 10% above is an example, not the rate for your work. Confirm the current rate and threshold with your accountant or on the income tax portal.",
      },
    ],
    faq: [
      {
        q: "Is TDS deducted on the GST amount?",
        a: "Generally not, when the GST is shown separately on the invoice. TDS is then calculated on the amount before GST.",
      },
      {
        q: "Is TDS an extra cost to me?",
        a: "No. It is your own income tax paid in advance by your client. You claim it as a credit against the tax you owe for the year.",
      },
      {
        q: "What if my client deducted TDS but it does not show in my tax statement?",
        a: "Follow up with the client. The credit only appears once they have deposited the tax and filed their return with your correct PAN. Keep the invoice and proof of the short payment.",
      },
    ],
    related: ["gst-invoice-format-india", "deposits-and-part-payments", "how-to-write-an-invoice"],
  },
  {
    slug: "invoice-vs-receipt-vs-estimate",
    title: "Invoice, receipt, estimate, proforma: which document when",
    description: "The difference between an estimate, a quote, a proforma invoice, an invoice and a receipt, and the point in a job where each one belongs.",
    date: "2026-12-02",
    readMinutes: 3,
    answer:
      "An estimate or quote comes before the work and says what it will cost. An invoice comes after the work, or at an agreed milestone, and asks for payment. A receipt comes after payment and confirms the money arrived. A proforma invoice sits in between: it looks like an invoice but is a preview, not a demand.",
    body: [
      { h: "Side by side" },
      {
        table: {
          head: ["Document", "Sent", "Says", "Asks for payment?"],
          rows: [
            ["Estimate", "Before work starts", "Roughly what the job will cost", "No"],
            ["Quote", "Before work starts", "A fixed price, valid until a stated date", "No"],
            ["Proforma invoice", "Before delivery", "What the final invoice will look like", "Not formally"],
            ["Invoice", "On delivery or at a milestone", "What is owed, and by when", "Yes"],
            ["Receipt", "After payment", "What was paid, when and how", "No"],
            ["Credit note", "After an invoice", "That part or all of an invoice is cancelled", "No, it reduces what is owed"],
          ],
        },
      },
      { h: "Estimate or quote?" },
      {
        p: "An estimate is your best judgement and can move. A quote is a price you are committing to if the client accepts in time. If you mean one, do not label it as the other: clients hold you to the word at the top of the page.",
      },
      { h: "When a proforma is useful" },
      {
        list: [
          "The client needs a document to raise a purchase order or release an advance.",
          "Goods are crossing a border and customs wants a declared value.",
          "You want to agree every line before the real invoice takes a number in your sequence.",
        ],
      },
      {
        p: "A proforma does not belong in your invoice sequence and is not a tax invoice. In Scaly the nearest equivalent is a draft: it has every detail of the invoice and can be downloaded as a PDF, but it does not count as owed until you issue it.",
      },
      { h: "Do you need to send a receipt?" },
      {
        p: "Between businesses, often not: the paid invoice and the bank record are enough. Send one when the client asks, when the payment was in cash, or when the law where you trade requires it. A receipt should reference the invoice number it settles.",
      },
    ],
    faq: [
      {
        q: "Is a proforma invoice legally binding?",
        a: "No. It is a statement of intent that shows what will be charged. It does not create a debt the way an issued invoice does.",
      },
      {
        q: "Can an invoice also be a receipt?",
        a: "An invoice marked as paid, with the date and method of payment, is commonly accepted as proof of payment. Some tax regimes still require a separate receipt for certain transactions.",
      },
      {
        q: "What is a credit note?",
        a: "A document that cancels all or part of an invoice already issued. It is how you correct an invoice without deleting or rewriting it.",
      },
    ],
    related: ["how-to-write-an-invoice", "deposits-and-part-payments", "invoice-numbering"],
  },
  {
    slug: "how-to-chase-a-late-invoice",
    title: "How to chase a late invoice without souring the relationship",
    description: "A four-step follow-up sequence for overdue invoices, with wording you can copy, and what to put in place so fewer invoices run late.",
    date: "2026-12-02",
    readMinutes: 5,
    answer:
      "Follow up the day after the due date with a short, friendly note. Send a firmer message a week later, phone at two weeks, and give a final written notice at thirty days. Most late invoices are not refusals: they are stuck in an approval queue, sent to the wrong person, or missing a reference.",
    body: [
      { h: "The sequence" },
      {
        table: {
          head: ["When", "What to do", "Tone"],
          rows: [
            ["1 day overdue", "Short email with the invoice attached again", "Assume an oversight"],
            ["7 days overdue", "Second email asking for a payment date", "Direct"],
            ["14 days overdue", "Phone call to the person who approves payment", "Problem-solving"],
            ["30 days overdue", "Written final notice stating the next step", "Formal"],
          ],
        },
      },
      { h: "Wording you can use" },
      { p: "**The day after the due date:**" },
      {
        quote:
          "Hi Priya, invoice INV-1042 for ₹48,000 was due yesterday and I have not seen the payment yet. I have attached it again in case it went astray. Could you let me know when it is scheduled?",
      },
      { p: "**A week later:**" },
      {
        quote:
          "Hi Priya, following up on INV-1042, now seven days overdue. Is anything holding it up on your side, such as a missing PO number or approval? If you can give me a payment date I will note it.",
      },
      { p: "**At thirty days:**" },
      {
        quote:
          "Invoice INV-1042 for ₹48,000 is now thirty days overdue. Please arrange payment by Friday 15 January. If I have not received it by then I will pause work on the current project until the account is brought up to date.",
      },
      { h: "Before you escalate, check the boring reasons" },
      {
        list: [
          "Did it reach the person who pays, or only the person who commissioned the work?",
          "Does the client need a purchase order number on the invoice?",
          "Are your bank details on it, and are they correct?",
          "Is the invoice addressed to the right legal entity?",
        ],
      },
      { h: "Making late payment rarer" },
      {
        list: [
          "Agree the terms in writing before the work starts. See [choosing payment terms](/blog/net-30-payment-terms).",
          "Take a deposit on new clients and large projects. See [deposits and part payments](/blog/deposits-and-part-payments).",
          "Invoice the day the work is delivered, not at the end of the month.",
          "Look at what is overdue once a week. Scaly's dashboard shows the overdue total and opens the list of invoices behind it.",
        ],
      },
      {
        note: "Some countries give suppliers a legal right to interest on late commercial payments, including the UK, and India for registered micro and small enterprises. Find out what applies to you before you quote it in a reminder.",
      },
    ],
    faq: [
      {
        q: "How soon should I follow up on an unpaid invoice?",
        a: "The day after it falls due. A prompt, polite reminder is normal business practice and is the point at which most oversights get fixed.",
      },
      {
        q: "Can I charge interest on a late invoice?",
        a: "Only if your contract provides for it or the law where you trade gives you that right. State it in your terms before the work starts.",
      },
      {
        q: "Should I stop work when a client has not paid?",
        a: "It is reasonable to pause new work once an invoice is well overdue, provided you give notice first and your contract does not say otherwise.",
      },
    ],
    related: ["net-30-payment-terms", "deposits-and-part-payments", "retainer-invoicing"],
  },
  {
    slug: "retainer-invoicing",
    title: "Retainer invoicing: how to bill the same client every month",
    description: "How to set up a retainer, whether to bill in advance or in arrears, what to put on the invoice, and how to stop the monthly admin from slipping.",
    date: "2026-12-02",
    readMinutes: 4,
    answer:
      "A retainer is a fixed fee paid on a regular schedule for an agreed amount of work or availability. Bill it in advance, on the same date each period, with a line item that names the period it covers. The invoice should need no negotiation, because the scope was settled in the agreement.",
    body: [
      { h: "In advance or in arrears?" },
      {
        table: {
          head: ["", "Billed in advance", "Billed in arrears"],
          rows: [
            ["Invoice sent", "Before the period starts", "After the period ends"],
            ["Cash flow", "You are paid before you work", "You fund a month of work"],
            ["Best for", "Fixed scope or reserved availability", "Hours that vary and are billed as used"],
          ],
        },
      },
      {
        p: "A true retainer is paid in advance: the client is reserving your time. If you are billing for hours already worked, that is ordinary time-based invoicing on a regular schedule, and it is worth calling it that.",
      },
      { h: "What the invoice should say" },
      {
        list: [
          "The period covered: \"Monthly retainer, January 2027\".",
          "What is included, briefly, or a reference to the agreement.",
          "Anything billed on top, such as extra hours or expenses, as separate lines.",
          "The same payment terms every time.",
        ],
      },
      { h: "Decide these before the first invoice" },
      {
        list: [
          "**Unused time.** Does it roll over, and for how long? Most agreements let it expire.",
          "**Going over.** What rate applies, and does the client approve it first?",
          "**Reviews.** A date, usually every three or six months, to adjust scope and price.",
          "**Notice.** How much either side gives to end the arrangement.",
        ],
      },
      { h: "Keeping it regular" },
      {
        p: "The risk with a retainer is not the client. It is you forgetting to send the invoice in a busy month. Put it on a schedule. In Scaly you set an invoice to repeat weekly, monthly, every three or six months, or yearly. A draft is prepared on each date, and you review and issue it, so an invoice never goes out with last quarter's figures on it.",
      },
      {
        p: "If a client starts paying late on a retainer, deal with it early. See [how to chase a late invoice](/blog/how-to-chase-a-late-invoice).",
      },
    ],
    faq: [
      {
        q: "Should a retainer be paid upfront?",
        a: "Usually yes. A retainer reserves your time for the coming period, so it is normally invoiced and paid before that period begins.",
      },
      {
        q: "What happens to unused retainer hours?",
        a: "Whatever your agreement says. The common arrangement is that unused time expires at the end of the period, sometimes with a short carry-over.",
      },
      {
        q: "How is a retainer different from a subscription?",
        a: "A subscription is a fixed product or service at a fixed price. A retainer reserves a professional's time or availability, and its scope is usually reviewed and adjusted.",
      },
    ],
    related: ["net-30-payment-terms", "how-to-chase-a-late-invoice", "deposits-and-part-payments"],
  },
  {
    slug: "deposits-and-part-payments",
    title: "Deposits and part payments: how to invoice and record them",
    description: "Two ways to bill a deposit, when to use each, and how to record a payment that covers only part of an invoice so your books stay right.",
    date: "2026-12-02",
    readMinutes: 4,
    answer:
      "There are two clean ways to handle a deposit. Issue one invoice for the whole job and record each payment against it as it arrives, or issue a separate invoice for the deposit and another for the balance. Use the first when the total is fixed, and the second when the final amount may change.",
    body: [
      { h: "The two approaches" },
      {
        table: {
          head: ["", "One invoice, several payments", "Deposit invoice, then balance invoice"],
          rows: [
            ["Documents", "One", "Two"],
            ["Best when", "The price is fixed from the start", "The final amount depends on the work"],
            ["Client sees", "One total and a falling balance", "Two bills at two moments"],
            ["Watch for", "The invoice showing as outstanding for the whole project", "Referring to the deposit on the final invoice"],
          ],
        },
      },
      { h: "Recording a part payment" },
      {
        p: "A part payment does not settle an invoice and should not change its total. Record the amount received and the date, and leave the invoice open with the remaining balance. When the last payment arrives the balance reaches zero and the invoice is paid.",
      },
      {
        p: "In Scaly you record each payment against the invoice, for the full balance or a lower amount. The invoice shows what has been received and what is still outstanding, and it settles when payments cover the total.",
      },
      { h: "How big should a deposit be?" },
      {
        p: "Enough to cover what you would lose if the client walked away after you had started: materials, subcontractors, and the time you turned other work down for. For services this is often a third to a half. For work with heavy upfront costs it can be more. State whether the deposit is refundable, and under what conditions.",
      },
      { h: "Common mistakes" },
      {
        list: [
          "Editing the invoice total down to match what was paid. The original amount is still what was owed.",
          "Issuing a balance invoice for the full price and forgetting to deduct the deposit.",
          "Treating money withheld as tax as an unpaid balance. See [TDS on invoices](/blog/tds-on-invoices).",
          "Starting work before the deposit has arrived.",
        ],
      },
    ],
    faq: [
      {
        q: "Is a deposit the same as a part payment?",
        a: "A deposit is a part payment made before the work starts. Both are recorded the same way: as money received against the amount owed.",
      },
      {
        q: "Should I invoice for a deposit?",
        a: "Yes. A client's accounts team generally needs a document to pay against, and you need a record. Either invoice the whole job and take the deposit as a first payment, or raise a separate deposit invoice.",
      },
      {
        q: "How do I show a deposit on the final invoice?",
        a: "List the full price of the work, then show the deposit already received as a deduction, leaving the balance due.",
      },
    ],
    related: ["tds-on-invoices", "net-30-payment-terms", "how-to-chase-a-late-invoice"],
  },
  {
    slug: "invoice-numbering",
    title: "Invoice numbering: how to number invoices and why gaps matter",
    description: "How to choose an invoice numbering format, why the sequence should be unbroken, and what to do with a number when an invoice is cancelled.",
    date: "2026-12-02",
    readMinutes: 3,
    answer:
      "Number invoices in one unbroken sequence, give each number to one invoice only, and never reuse a number, even for an invoice you cancelled. The format is up to you. What matters to an auditor or tax office is that every number is unique and none are unaccounted for.",
    body: [
      { h: "Formats that work" },
      {
        table: {
          head: ["Format", "Example", "Good for"],
          rows: [
            ["Plain sequence", "INV-0042", "Most freelancers and small businesses"],
            ["Year prefix", "2026-0042", "Restarting the count each financial year"],
            ["Client prefix", "MER-0007", "A few large clients who each want their own run"],
            ["Business prefix", "NWS-0042", "Running more than one business"],
          ],
        },
      },
      {
        p: "Pick one and keep it. Pad the number with leading zeros so invoices sort in order, and keep it short: some tax regimes cap the length. India's GST rules allow at most 16 characters.",
      },
      { h: "Why gaps matter" },
      {
        p: "A missing number looks like a missing invoice. To an auditor, that raises the question of whether income went unrecorded. You can have a gap, but you need to be able to say what happened to that number.",
      },
      { h: "What to do with a cancelled invoice" },
      {
        p: "Keep it, marked as void, with its number. Do not delete it and do not give its number to the next invoice. If the invoice had already gone to the client, issue a credit note or a corrected invoice with a new number so their records and yours still agree.",
      },
      {
        p: "Scaly assigns the next number in your sequence when you save an invoice, so two invoices can never share one. An issued invoice cannot be edited: revising it voids the original, which stays on file under its own number, and opens a new draft.",
      },
      { h: "Starting again each year" },
      {
        p: "You may restart the sequence at the beginning of a financial year, provided the year is part of the number so the two runs cannot collide. Some tax regimes require the number to be unique within each financial year, which a year prefix handles neatly.",
      },
    ],
    faq: [
      {
        q: "Do invoice numbers have to be sequential?",
        a: "Many tax regimes require a consecutive sequence, and it is good practice everywhere. Sequential numbers show that no invoice has been left out.",
      },
      {
        q: "Can I start invoice numbers at something other than 1?",
        a: "Yes. Starting at 1001 or with a year prefix is common. What matters is that the sequence continues without reuse from wherever you start.",
      },
      {
        q: "Can I delete an invoice and reuse its number?",
        a: "Do not reuse a number that has been issued. Void the invoice and keep it on record, so the sequence stays explainable.",
      },
    ],
    related: ["how-to-write-an-invoice", "gst-invoice-format-india", "invoice-vs-receipt-vs-estimate"],
  },
  {
    slug: "invoicing-in-foreign-currency",
    title: "Invoicing a client abroad: which currency, which rate, who pays the fees",
    description: "How to choose the currency for an international invoice, who carries the exchange-rate risk, and how to record what actually reaches your account.",
    date: "2026-12-02",
    readMinutes: 4,
    answer:
      "Invoice in the currency your contract names. Billing in the client's currency makes you easier to pay but leaves you carrying the exchange-rate risk. Billing in your own currency protects your income and moves that risk, and the conversion work, to the client.",
    body: [
      { h: "Which currency to bill in" },
      {
        table: {
          head: ["", "Client's currency", "Your currency"],
          rows: [
            ["Easier for", "The client", "You"],
            ["Exchange-rate risk", "Yours", "The client's"],
            ["What you receive", "Varies with the rate on the day", "The amount you invoiced, less any fees"],
            ["Common when", "The client is large or will not negotiate", "You are small and your costs are local"],
          ],
        },
      },
      {
        p: "Whichever you choose, write the three-letter currency code on the invoice. A bare \"$\" could be one of several dollars.",
      },
      { h: "Who pays the bank fees?" },
      {
        p: "International transfers can lose money at three points: the sending bank's fee, an intermediary bank's fee, and your bank's conversion margin. Agree in advance who covers them. If your contract says you are to receive the invoiced amount in full, say so on the invoice too.",
      },
      { h: "Recording what arrives" },
      {
        p: "Record the payment for what the client actually paid in the invoice's currency, on the date it arrived. If your bank converted it, the difference between the invoiced value and what landed in your home currency is an exchange gain or loss, not an unpaid balance.",
      },
      {
        p: "In Scaly each customer has a billing currency, so their invoices are raised in it automatically, and your dashboard reports in the currency you choose. Scaly supports US dollars, euros, British pounds, Indian rupees, Japanese yen, and Australian, Canadian and Singapore dollars.",
      },
      { h: "Tax on cross-border invoices" },
      {
        p: "Selling to a client in another country often changes how sales tax, VAT or GST applies, and exports are frequently treated differently from domestic sales. The rules depend on both countries and on what you are selling. Get this confirmed once by an accountant, then apply it consistently.",
      },
      {
        note: "Exchange rates in any invoicing tool are for reporting. The rate that determines what you receive is the one your bank applies on the day.",
      },
    ],
    faq: [
      {
        q: "Should I invoice international clients in USD?",
        a: "Only if that is what you agreed. US dollars are a common neutral choice, but the right currency is the one in your contract, weighed against who is better placed to carry the exchange-rate risk.",
      },
      {
        q: "Which exchange rate should I use on an invoice?",
        a: "If the invoice is in one currency, no rate needs to appear on it. For your own books, use the rate on the date of the transaction, as your accounting rules require.",
      },
      {
        q: "Why did I receive less than I invoiced?",
        a: "Usually bank charges or a conversion margin taken along the way. Ask the client for the transfer confirmation to see what was sent and what was deducted.",
      },
    ],
    related: ["how-to-write-an-invoice", "net-30-payment-terms", "deposits-and-part-payments"],
  },
];

export function findPost(slug: string | undefined): Post | undefined {
  return POSTS.find((post) => post.slug === slug);
}

export const BLOG_META = {
  title: "The Scaly blog — invoicing and getting paid, explained plainly",
  description:
    "Practical guides to invoicing for freelancers and small teams: payment terms, GST and TDS, deposits, retainers, late payments and billing clients abroad.",
  path: "/blog",
};

export const postPath = (slug: string) => `/blog/${slug}`;
