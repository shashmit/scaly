import { buildInvoiceView, type InvoiceView } from "../lib/invoiceView";

/** Static data for picker thumbnails. Realistic lengths so layouts show honestly. */
export const SAMPLE_INVOICE_VIEW: InvoiceView = buildInvoiceView({
  invoice: {
    invoiceNumber: "INV-0042",
    issueDate: "2026-09-03",
    dueDate: "2026-10-03",
    note: "Payment due within 30 days. Thank you.",
    taxCents: 0,
    discountCents: 0,
    lineItems: [
      { description: "Brand identity design", quantity: 1, unitPriceCents: 240000 },
      { description: "Website build, 5 pages", quantity: 1, unitPriceCents: 380000 },
      { description: "Hosting setup", quantity: 2, unitPriceCents: 15000 },
    ],
  },
  customer: {
    name: "Northwind Traders",
    billingAddress: "12 Harbour Street\nAuckland 1010",
    email: "accounts@northwind.example",
    showShippingAddress: false,
  },
  business: {
    name: "Studio Meridian",
    address: "4 Lantern Lane\nWellington 6011",
    email: "hello@meridian.example",
    phone: "+64 4 555 0199",
  },
  currencySymbol: "$",
});
