import { calculateInvoice, roundedProduct } from "../../../../convex/lib/finance";

/** Shown under the tax and discount fields when the preview cannot be computed. */
export const ADJUSTMENTS_HINT = "Check quantities and amounts. Discount cannot exceed subtotal plus tax.";

/**
 * Tax and discount live behind a toggle on the sender's form. Start it open
 * when the invoice being edited (or a chat draft) already carries either.
 */
export function hasAdjustments(input: { taxCents?: number | null; discountCents?: number | null }) {
  return (input.taxCents ?? 0) > 0 || (input.discountCents ?? 0) > 0;
}

/**
 * Sender-side totals. Tax and discount are optional: with the adjustments
 * toggle off the form does not send them and both count as zero.
 */
export function calculateInvoiceForm(data: { tax?: number; discount?: number; lineItems: Array<{ description: string; quantity: number; unitPrice: number }> }) {
  return calculateInvoice({
    lineItems: data.lineItems.map(item => ({ description: item.description, quantity: item.quantity, unitPriceCents: roundedProduct(item.unitPrice, 100) })),
    taxCents: roundedProduct(data.tax ?? 0, 100),
    discountCents: roundedProduct(data.discount ?? 0, 100),
  });
}
