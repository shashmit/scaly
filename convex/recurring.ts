import { ConvexError, v } from "convex/values";
import { mutation, query, internalMutation, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireUser } from "./lib/auth";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import type { RecurrenceInterval } from "./lib/recurrence";
import { resolveBusiness } from "./businesses";
import { createInvoiceForUser } from "./invoices";
import { invoiceTemplateValidator, pickRecurringTemplate } from "./lib/invoiceTemplate";
import { calculateInvoice, dateOnly, operationKey, validateInvoiceDates } from "./lib/finance";
import { addUtcDays, nextRecurringDate, shouldGenerateFirst } from "./lib/recurrence";

const intervalValidator = v.union(v.literal("weekly"), v.literal("monthly"), v.literal("quarterly"), v.literal("biannually"), v.literal("yearly"));

const scheduleArgs = {
  customerId: v.id("customers"), businessId: v.optional(v.id("businesses")),
  template: v.optional(invoiceTemplateValidator), currency: v.string(),
  taxCents: v.optional(v.number()), discountCents: v.optional(v.number()),
  lineItems: v.array(v.object({ description: v.string(), quantity: v.number(), unitPriceCents: v.number() })),
  note: v.optional(v.string()), interval: intervalValidator,
  startDate: v.optional(v.string()), generateFirstImmediately: v.optional(v.boolean()),
};

type ScheduleArgs = {
  customerId: Id<"customers">; businessId?: Id<"businesses">; template?: Doc<"recurringInvoices">["template"];
  currency: string; taxCents?: number; discountCents?: number;
  lineItems: { description: string; quantity: number; unitPriceCents: number }[];
  note?: string; interval: RecurrenceInterval; startDate?: string; generateFirstImmediately?: boolean;
};

/** Inserts a schedule (and its first invoice when due) for the manual form and the assistant alike. */
async function createScheduleForUser(ctx: MutationCtx, user: Doc<"users">, args: ScheduleArgs) {
  const today = new Date().toISOString().slice(0, 10);
  const startDate = dateOnly(args.startDate ?? today, "Start date");
  const anchorDay = Number(startDate.slice(8, 10));
  const nextDate = nextRecurringDate(startDate, args.interval, anchorDay);
  validateInvoiceDates({ currency: args.currency, issueDate: startDate });
  const totals = calculateInvoice(args);
  const customer = await ctx.db.get(args.customerId);
  if (!customer || customer.userId !== user._id) throw new ConvexError("Customer not found or access denied");
  const business = await resolveBusiness(ctx.db, user, args.businessId);
  const template = pickRecurringTemplate(args.template, user.defaultInvoiceTemplate);
  const generate = shouldGenerateFirst(startDate, today, args.generateFirstImmediately);
  const invoiceId = generate ? await createInvoiceForUser(ctx, user, {
    customerId: args.customerId, businessId: business._id, template,
    currency: args.currency, lineItems: args.lineItems, note: args.note,
    taxCents: totals.taxCents, discountCents: totals.discountCents,
    issueDate: startDate, dueDate: addUtcDays(startDate, 30),
  }) : null;
  const recurringId = await ctx.db.insert("recurringInvoices", {
    userId: user._id, customerId: args.customerId, businessId: business._id, template,
    currency: args.currency, lineItems: args.lineItems, note: args.note,
    taxCents: totals.taxCents, discountCents: totals.discountCents,
    interval: args.interval, anchorDay, nextRunDate: generate ? nextDate : startDate,
    lastRunDate: generate ? startDate : undefined, status: "active",
  });
  return { recurringId, invoiceId };
}

export const create = mutation({
  args: scheduleArgs,
  handler: async (ctx, args) => createScheduleForUser(ctx, await requireUser(ctx), args),
});

/**
 * Commits a schedule the assistant drafted and the user reviewed. Mirrors
 * invoices.confirmProposal: names are resolved to rows here (creating the
 * customer if needed) and the operation id makes a repeated confirm a no-op.
 */
export const confirmProposal = mutation({
  args: {
    operationId: v.string(),
    proposal: v.object({
      customerName: v.string(), businessName: v.optional(v.string()),
      currency: v.string(), interval: intervalValidator, startDate: v.optional(v.string()),
      taxCents: v.optional(v.number()), discountCents: v.optional(v.number()), note: v.optional(v.string()),
      lineItems: scheduleArgs.lineItems,
    }),
    resolved: v.optional(v.object({ businessId: v.optional(v.id("businesses")), customerId: v.optional(v.id("customers")) })),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    operationKey(args.operationId);
    const canonical = (value: any): any => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).filter(([,v]) => v !== undefined).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => [k, canonical(v)])) : value;
    const fingerprint = JSON.stringify(canonical({ proposal: args.proposal, resolved: args.resolved }));
    const existing = await ctx.db.query("recurringOperations").withIndex("by_user_operation", q => q.eq("userId", user._id).eq("operationId", args.operationId)).unique();
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw new ConvexError("Operation ID was already used for a different recurring proposal");
      return { recurringId: existing.recurringId, invoiceId: null, duplicate: true };
    }
    const { customerName, businessName, ...fields } = args.proposal;
    if (!customerName.trim() || customerName.length > 200) throw new ConvexError("A customer name is required (maximum 200 characters)");
    let businessId = args.resolved?.businessId;
    if (!businessId && businessName) {
      const matches = (await ctx.db.query("businesses").withIndex("by_user", q => q.eq("userId", user._id)).collect()).filter(b => !b.archived && b.name.toLowerCase() === businessName.trim().toLowerCase());
      if (matches.length !== 1) throw new ConvexError("Select the sender business before confirming this schedule");
      businessId = matches[0]._id;
    }
    let customerId = args.resolved?.customerId;
    if (!customerId) {
      const matches = await ctx.db.query("customers").withIndex("by_user_name", q => q.eq("userId", user._id).eq("name", customerName.trim())).collect();
      if (matches.length > 1) throw new ConvexError("Select which customer this schedule should bill");
      customerId = matches[0]?._id ?? await ctx.db.insert("customers", { userId: user._id, name: customerName.trim() });
    }
    const result = await createScheduleForUser(ctx, user, { ...fields, customerId, businessId });
    await ctx.db.insert("recurringOperations", { userId: user._id, operationId: args.operationId, fingerprint, recurringId: result.recurringId });
    return { ...result, duplicate: false };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db.query("recurringInvoices").withIndex("by_user", q => q.eq("userId", user._id)).collect();
  },
});

export const update = mutation({
  args: {
    id: v.id("recurringInvoices"), interval: v.optional(intervalValidator), nextRunDate: v.optional(v.string()),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"), v.literal("cancelled"))), note: v.optional(v.string()),
    customerId: v.optional(v.id("customers")), businessId: v.optional(v.id("businesses")),
    template: v.optional(invoiceTemplateValidator), currency: v.optional(v.string()),
    taxCents: v.optional(v.number()), discountCents: v.optional(v.number()), lineItems: v.optional(scheduleArgs.lineItems),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const recurring = await ctx.db.get(args.id);
    if (!recurring || recurring.userId !== user._id) throw new ConvexError("Recurring invoice not found or access denied");
    if (args.nextRunDate !== undefined) {
      dateOnly(args.nextRunDate, "Next run date");
      if (recurring.lastRunDate && args.nextRunDate <= recurring.lastRunDate) throw new ConvexError("Next run date must follow the last generated occurrence");
    }
    if (args.customerId !== undefined) {
      const customer = await ctx.db.get(args.customerId);
      if (!customer || customer.userId !== user._id) throw new ConvexError("Customer not found or access denied");
    }
    if (args.businessId !== undefined) await resolveBusiness(ctx.db, user, args.businessId);
    // Amounts are validated as a whole, so a new line set is checked against the kept tax and discount.
    const amountsChanged = args.currency !== undefined || args.lineItems !== undefined || args.taxCents !== undefined || args.discountCents !== undefined;
    const totals = amountsChanged ? calculateInvoice({
      lineItems: args.lineItems ?? recurring.lineItems,
      taxCents: args.taxCents ?? recurring.taxCents, discountCents: args.discountCents ?? recurring.discountCents,
    }) : null;
    if (args.currency !== undefined) validateInvoiceDates({ currency: args.currency });
    // The edit form sends the date it was opened with. Treating that as a new
    // choice would pin a 31st-of-the-month schedule to the 28th for good when it
    // is edited in February, so the billing day moves only with the date itself,
    // or when leaving a weekly cadence, whose starting day means nothing monthly.
    const movesBillingDay = args.nextRunDate !== undefined && args.nextRunDate !== recurring.nextRunDate
      || recurring.interval === "weekly" && args.interval !== undefined && args.interval !== "weekly";
    const nextRunDate = args.nextRunDate ?? recurring.nextRunDate;
    await ctx.db.patch(args.id, {
      ...(args.interval !== undefined ? { interval: args.interval } : {}),
      ...(args.status !== undefined ? { status: args.status } : {}),
      ...(args.note !== undefined ? { note: args.note } : {}),
      ...(args.nextRunDate !== undefined ? { nextRunDate: args.nextRunDate } : {}),
      ...(movesBillingDay ? { anchorDay: Number(nextRunDate.slice(8, 10)) } : {}),
      ...(args.status === "active" ? { lastError: undefined } : {}),
      ...(args.customerId !== undefined ? { customerId: args.customerId } : {}),
      ...(args.businessId !== undefined ? { businessId: args.businessId } : {}),
      ...(args.template !== undefined ? { template: args.template } : {}),
      ...(args.currency !== undefined ? { currency: args.currency } : {}),
      ...(args.lineItems !== undefined ? { lineItems: args.lineItems } : {}),
      ...(totals ? { taxCents: totals.taxCents, discountCents: totals.discountCents } : {}),
    });
  },
});

export const remove = mutation({
  args: { id: v.id("recurringInvoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const recurring = await ctx.db.get(args.id);
    if (!recurring || recurring.userId !== user._id) throw new ConvexError("Recurring invoice not found or access denied");
    await ctx.db.delete(args.id);
  },
});

const occurrenceArgs = { id: v.id("recurringInvoices"), expectedRunDate: v.string(), cutoffDate: v.string() };

/** Bills the schedule's pending occurrence dated `issueDate` and advances it one period. */
async function issueOccurrence(ctx: MutationCtx, recurring: Doc<"recurringInvoices">, issueDate: string) {
  if (recurring.lastRunDate && issueDate <= recurring.lastRunDate) throw new ConvexError("Occurrence already generated");
  const anchorDay = recurring.anchorDay ?? Number(recurring.nextRunDate.slice(8, 10));
  const nextRunDate = nextRecurringDate(recurring.nextRunDate, recurring.interval, anchorDay);
  const user = await ctx.db.get(recurring.userId);
  if (!user) throw new ConvexError("Schedule owner is unavailable");
  if (!recurring.businessId) throw new ConvexError("Schedule needs a pinned sender business");
  const invoiceId = await createInvoiceForUser(ctx, user, {
    customerId: recurring.customerId, businessId: recurring.businessId,
    template: pickRecurringTemplate(recurring.template, user.defaultInvoiceTemplate),
    currency: recurring.currency, lineItems: recurring.lineItems, note: recurring.note,
    taxCents: recurring.taxCents, discountCents: recurring.discountCents,
    issueDate, dueDate: addUtcDays(issueDate, 30),
  });
  await ctx.db.patch(recurring._id, { lastRunDate: issueDate, nextRunDate, anchorDay, lastError: undefined });
  return invoiceId;
}

/** One occurrence and its schedule advance commit together, or both roll back. */
export const generateOccurrence = internalMutation({
  args: occurrenceArgs,
  handler: async (ctx, args) => {
    const recurring = await ctx.db.get(args.id);
    if (!recurring || recurring.status !== "active" || recurring.nextRunDate !== args.expectedRunDate) return null;
    dateOnly(args.cutoffDate, "Cutoff date");
    const issueDate = dateOnly(recurring.nextRunDate, "Next run date");
    if (issueDate > args.cutoffDate) return null;
    return await issueOccurrence(ctx, recurring, issueDate);
  },
});

/**
 * "Generate now": bills the next occurrence immediately instead of waiting for
 * the daily run. A due or overdue occurrence keeps its scheduled date, exactly
 * as the cron would bill it; a future one is billed early, dated today. Either
 * way the schedule advances, so that period is never billed twice.
 */
export const generateNow = mutation({
  args: { id: v.id("recurringInvoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const recurring = await ctx.db.get(args.id);
    if (!recurring || recurring.userId !== user._id) throw new ConvexError("Recurring invoice not found or access denied");
    if (recurring.status === "cancelled") throw new ConvexError("Restart this schedule before generating an invoice");
    const today = new Date().toISOString().slice(0, 10);
    const scheduled = dateOnly(recurring.nextRunDate, "Next run date");
    const issueDate = scheduled <= today ? scheduled : today;
    if (recurring.lastRunDate && issueDate <= recurring.lastRunDate) throw new ConvexError("This schedule already generated an invoice today");
    const invoiceId = await issueOccurrence(ctx, recurring, issueDate);
    return { invoiceId, issueDate };
  },
});

export const recordFailure = internalMutation({
  args: { id: v.id("recurringInvoices"), expectedRunDate: v.string() },
  handler: async (ctx, args) => {
    const recurring = await ctx.db.get(args.id);
    // A concurrent success or manual reschedule must never be paused by an old worker.
    if (!recurring || recurring.status !== "active" || recurring.nextRunDate !== args.expectedRunDate) return;
    await ctx.db.patch(recurring._id, {
      status: "paused",
      lastError: "Generation failed. Check the customer, sender business, currency, amounts and next run date before resuming.",
    });
  },
});

/** Catch outside the transaction so failures cannot commit half an invoice. */
export const processOccurrence = internalAction({
  args: occurrenceArgs,
  handler: async (ctx, args): Promise<void> => {
    try {
      await ctx.runMutation(internal.recurring.generateOccurrence, args);
    } catch {
      await ctx.runMutation(internal.recurring.recordFailure, { id: args.id, expectedRunDate: args.expectedRunDate });
    }
  },
});

/** Stable creation-order pagination: advancing a due date cannot re-enter this scan. */
export const processRecurring = internalMutation({
  args: { cursor: v.optional(v.string()), cutoffDate: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ queued: number; more: boolean }> => {
    const cutoffDate = dateOnly(args.cutoffDate ?? new Date().toISOString().slice(0, 10));
    const page = await ctx.db.query("recurringInvoices").paginate({ cursor: args.cursor ?? null, numItems: 25 });
    let queued = 0;
    for (const recurring of page.page) {
      if (recurring.status !== "active") continue;
      let invalidDate = false;
      try { dateOnly(recurring.nextRunDate); } catch { invalidDate = true; }
      if (!invalidDate && recurring.nextRunDate > cutoffDate) continue;
      await ctx.scheduler.runAfter(0, internal.recurring.processOccurrence, { id: recurring._id, expectedRunDate: recurring.nextRunDate, cutoffDate });
      queued++;
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.recurring.processRecurring, { cursor: page.continueCursor, cutoffDate });
    return { queued, more: !page.isDone };
  },
});
