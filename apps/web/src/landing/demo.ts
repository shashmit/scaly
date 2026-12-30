import { taxFromRate } from "../lib/invoiceForm";
import { buildInvoiceView, formatMoney, type InvoiceView } from "../lib/invoiceView";
import { currencySymbol } from "../lib/constants";

/** What a visitor can change on the landing page's invoice. Typed values stay strings. */
export type DemoDraft = { client: string; work: string; amount: string; taxRate: string; currency: string };

export const DEMO_DRAFT: DemoDraft = {
  client: "Kaveri Studio", work: "Brand design", amount: "40000", taxRate: "18", currency: "INR",
};

const MAX_AMOUNT = 10_000_000;

/** A typed number, or 0 while the field is empty or not a number yet. */
function typed(value: string, max: number): number {
  const number = Number(value.replace(/,/g, "").trim());
  return Number.isFinite(number) && number > 0 ? Math.min(number, max) : 0;
}

/**
 * The invoice, and one believable way it gets paid: a round part payment, then
 * the rest less 10% of the subtotal withheld as tax. Always adds up to the total.
 */
export function demoAmounts(draft: DemoDraft) {
  const subtotalCents = Math.round(typed(draft.amount, MAX_AMOUNT) * 100);
  const taxCents = taxFromRate(subtotalCents, typed(draft.taxRate, 100));
  const totalCents = subtotalCents + taxCents;
  const target = totalCents * 0.45;
  const step = target >= 1 ? 10 ** Math.floor(Math.log10(target)) : 1;
  const firstCents = Math.floor(target / step) * step;
  const withheldCents = Math.round(subtotalCents / 10);
  return { subtotalCents, taxCents, totalCents, firstCents, withheldCents, lastCents: totalCents - firstCents - withheldCents };
}

/** Written as the invoice beside it writes money: "₹47,200", and "₹47,200.50" only when there is something after the point. */
export const demoMoney = (cents: number, currency: string) => formatMoney(cents, currencySymbol(currency)).replace(/\.00$/, "");

/** The same request, in the words you would give the assistant. */
export function demoPrompt(draft: DemoDraft): string {
  const { subtotalCents } = demoAmounts(draft);
  const rate = typed(draft.taxRate, 100);
  const work = draft.work.trim() || "the work";
  const tax = rate ? `, plus ${rate}% ${draft.currency === "INR" ? "GST" : "tax"}` : "";
  return `Invoice ${draft.client.trim() || "my client"} ${demoMoney(subtotalCents, draft.currency)} for ${work.charAt(0).toLowerCase()}${work.slice(1)}${tax}.`;
}

/** The view the app's own templates draw from. */
export function demoView(draft: DemoDraft, issueDate: string, dueDate: string): InvoiceView {
  const { subtotalCents, taxCents } = demoAmounts(draft);
  return buildInvoiceView({
    invoice: {
      invoiceNumber: "INV-0001", issueDate, dueDate, taxCents, discountCents: 0,
      lineItems: [{ description: draft.work.trim() || "Your work", quantity: 1, unitPriceCents: subtotalCents }],
    },
    customer: { name: draft.client.trim() || "Your client", showShippingAddress: false },
    business: { name: "Your business", email: "you@yourbusiness.example" },
    currencySymbol: currencySymbol(draft.currency),
  });
}
