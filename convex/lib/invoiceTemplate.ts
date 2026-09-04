import { v } from "convex/values";

/**
 * The invoice looks a user can pick from. Order matters: it is the order the
 * picker shows. Shared by the schema, the mutations and the API's zod schemas
 * so the list can never drift between layers.
 */
export const INVOICE_TEMPLATE_IDS = [
  "classic",
  "modern",
  "minimal",
  "bold",
  "ledger",
  "editorial",
  "kami",
] as const;

export type InvoiceTemplateId = (typeof INVOICE_TEMPLATE_IDS)[number];

/** Every invoice saved before templates existed renders as this. */
export const DEFAULT_TEMPLATE_ID: InvoiceTemplateId = "classic";

/**
 * Derived from INVOICE_TEMPLATE_IDS so the two can never drift apart — a
 * hand-written list of v.literal(...) calls would pass every test and
 * typecheck if a seventh id were added to the array above and forgotten
 * here, then fail at runtime on save with a Convex validator error.
 */
export const invoiceTemplateValidator = v.union(
  ...INVOICE_TEMPLATE_IDS.map((id) => v.literal(id))
);

/** Absent or unknown -> classic. Presentation must never throw on a bad id. */
export function resolveTemplateId(id: unknown): InvoiceTemplateId {
  return (INVOICE_TEMPLATE_IDS as readonly string[]).includes(id as string)
    ? (id as InvoiceTemplateId)
    : DEFAULT_TEMPLATE_ID;
}

/**
 * Same rule as the sender snapshot: an issued invoice is a record of what was
 * sent, so its look is frozen once it leaves draft. Omitting the field, or
 * restating the value it already has, is not a change.
 */
export function templateChangeAllowed(
  status: string,
  current: string | undefined,
  next: string | undefined
): boolean {
  if (status === "draft") return true;
  if (next === undefined) return true;
  return resolveTemplateId(next) === resolveTemplateId(current);
}

/** Schedule pin, then the owner's default, then classic. */
export function pickRecurringTemplate(
  scheduleTemplate: string | undefined,
  userDefault: string | undefined
): InvoiceTemplateId {
  if (scheduleTemplate !== undefined && resolveTemplateId(scheduleTemplate) === scheduleTemplate) {
    return scheduleTemplate as InvoiceTemplateId;
  }
  return resolveTemplateId(userDefault);
}
