import { z } from "zod";
import { INVOICE_FILE_TYPES, MAX_INVOICE_FILE_BYTES } from "../../../../../shared/invoiceAttachment";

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

export const invoiceAttachmentSchema = z.object({
  name: z.string().trim().min(1).max(200),
  mediaType: z.enum(INVOICE_FILE_TYPES),
  data: z.string().min(4).max(Math.ceil(MAX_INVOICE_FILE_BYTES / 3) * 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, "Invalid file encoding"),
}).superRefine((file, ctx) => {
  const bytes = Buffer.from(file.data, "base64");
  const valid = file.mediaType === "application/pdf" ? bytes.subarray(0, 5).toString() === "%PDF-"
    : file.mediaType === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : file.mediaType === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  if (!valid || bytes.length > MAX_INVOICE_FILE_BYTES || bytes.toString("base64") !== file.data) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid invoice file or file exceeds 4 MB" });
  }
});

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty").max(2000),
  conversationId: z.string().min(1).max(200).optional(),
  attachment: invoiceAttachmentSchema.optional(),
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
      "Uppercase ISO 4217 code detected from the user's currency code, name or symbol (₹ = INR, € = EUR, £ = GBP). Priority: latest explicit user choice, then source invoice or agreed details being reused, then the customer's saved currency, then account default only when no currency is supplied. Preserve currency on follow-up edits. Ask before drafting if a symbol such as $ or ¥ is ambiguous; never silently replace source currency with the default or convert amounts."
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

export const RECURRING_INTERVALS = ["weekly", "monthly", "quarterly", "biannually", "yearly"] as const;

// A schedule, not an invoice: no issue/due date because each occurrence gets its
// own when the cron generates it (due 30 days after issue).
export const recurringProposalSchema = invoiceProposalSchema
  .omit({ issueDate: true, dueDate: true })
  .extend({
    interval: z
      .enum(RECURRING_INTERVALS)
      .describe("How often to invoice. 'every month' is monthly, 'every 3 months' is quarterly, 'twice a year' is biannually."),
    startDate: z
      .string()
      .regex(ISO_DATE)
      .optional()
      .describe("YYYY-MM-DD of the first invoice. Omit to start today. Future dates wait until that day."),
  });

export type RecurringProposal = z.infer<typeof recurringProposalSchema>;

export const confirmInvoiceSchema = z.object({
  operationId: z.string().min(1).max(200).optional(),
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

export const confirmRecurringSchema = confirmInvoiceSchema.extend({
  proposal: recurringProposalSchema,
});

/** Uppercases and validates a currency code coming from the model or client. */
export function normalizeCurrency(value: string): string | null {
  const code = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}
