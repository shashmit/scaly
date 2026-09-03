import { z } from "zod";

/**
 * NOTE ON SCHEMA STYLE
 * `invoiceProposalSchema` is used in two places: as the `inputSchema` of the
 * proposeInvoice tool (where the AI SDK converts it to JSON Schema for the
 * model) and as the validator for the confirm endpoint's request body. Because
 * of the first use it must stay JSON-Schema-friendly: no `.transform()`,
 * `.pipe()`, or `.default()`, which convert lossily or not at all. Normalisation
 * (currency casing, defaulting tax/discount) happens in code instead.
 *
 * `.describe()` calls are not decoration — they are passed to the model as field
 * documentation and materially improve extraction quality.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty").max(2000),
  conversationId: z.string().min(1).max(200).optional(),
});

export const lineItemSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe("What is being billed, e.g. 'Website maintenance — March'"),
  quantity: z
    .number()
    .positive()
    .max(100_000)
    .describe("Number of units. Use 1 for a flat fee."),
  unitPriceCents: z
    .number()
    .int()
    .nonnegative()
    .max(1_000_000_000)
    .describe(
      "Price per unit in MINOR units (cents). $1,250.00 is 125000. Never send a decimal here."
    ),
});

export const invoiceProposalSchema = z.object({
  // The FROM side. Optional because most users have one business and never name
  // it; when they do ("invoice from Drai Studio"), it is matched to an existing
  // business by name and otherwise falls back to the account default.
  businessName: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe(
      "The business the invoice is FROM (the sender), if the user names one. This is the user's own company, not the customer. Omit when unclear — the account default is used."
    ),
  customerName: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe(
      "The customer or company being billed, exactly as the user named them."
    ),
  currency: z
    .string()
    .length(3)
    .describe(
      "Uppercase ISO 4217 code, e.g. USD, EUR, INR. Use the user's default currency unless they specify another."
    ),
  issueDate: z
    .string()
    .regex(ISO_DATE)
    .optional()
    .describe("YYYY-MM-DD. Defaults to today when omitted."),
  dueDate: z
    .string()
    .regex(ISO_DATE)
    .optional()
    .describe("YYYY-MM-DD. Omit unless the user states payment terms."),
  lineItems: z.array(lineItemSchema).min(1).max(50),
  taxCents: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Tax in minor units. Omit if the user did not mention tax."),
  discountCents: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Discount in minor units. Omit if not mentioned."),
  note: z.string().trim().max(1000).optional(),
});

export type InvoiceProposal = z.infer<typeof invoiceProposalSchema>;

export const confirmInvoiceSchema = z.object({
  conversationId: z.string().min(1).max(200),
  proposal: invoiceProposalSchema,
  // The ids the user saw on the draft card. Sending them back means the invoice
  // is created against exactly what was reviewed, instead of re-running the
  // fuzzy match and possibly landing somewhere else. Ownership is still verified
  // server-side, so a forged id cannot reach another account's data.
  resolved: z
    .object({
      businessId: z.string().optional(),
      customerId: z.string().optional(),
    })
    .optional(),
});

/** Uppercases and validates a currency code coming from the model or client. */
export function normalizeCurrency(value: string): string | null {
  const code = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}
