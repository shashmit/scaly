import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import { calculateInvoice, validateInvoiceDates, assertTransition, assertIssuedUnpaid, balanceFor, operationKey } from "./lib/finance";
import { event, invoicePayments, pendingReportsFor, reportingSnapshot, reportedCash } from "./lib/ledger";
import type { ExpressionOrValue, FilterBuilder } from "convex/server";
import type { DataModel, Doc } from "./_generated/dataModel";
import { requireUser } from "./lib/auth";
import { assertAccountActive } from "./lib/account";
import { resolveBusiness, businessSnapshot } from "./businesses";
import { activeConnectionForCustomer } from "./connections";
import { nextInvoiceNumber } from "./lib/invoiceNumber";
import { groupInvoicesByCustomer } from "./lib/customerTotals";
import {
  invoiceTemplateValidator,
  resolveTemplateId,
} from "./lib/invoiceTemplate";

type InvoiceStatus = Doc<"invoices">["status"];
type InvoiceFilter = FilterBuilder<DataModel["invoices"]>;

/**
 * Marks a payment row as a balancing entry created by a status change rather
 * than money actually received. Exported so reporting can exclude it.
 */
export const MANUAL_ADJUSTMENT_METHOD = "manual_adjustment";

/** Payment written by the receiving business via markPaidByRecipient. */
export const RECIPIENT_CONFIRMED_METHOD = "recipient_confirmed";

/**
 * Statuses that represent money owed to the user. Kept in one place so the
 * dashboard, the receivables index scan, and the overdue sweep cannot drift
 * apart.
 */
export const RECEIVABLE_STATUSES = ["sent", "overdue"] as const;

/**
 * Builds the status predicate as part of the database query rather than
 * filtering in JS after `.take()`/`.paginate()`. Doing it after the fact was
 * wrong twice over: `list` only searched the newest 100 documents, and
 * `listPaged` returned short or empty pages because it discarded documents the
 * paginator had already counted.
 */
const buildStatusFilter =
  (status: InvoiceStatus) =>
  (q: InvoiceFilter): ExpressionOrValue<boolean> =>
    q.eq(q.field("status"), status);

/**
 * Rejects a caller-supplied invoice number that is already in use. The
 * by_user_invoiceNumber index existed for this check from the start but nothing
 * ever performed it.
 */
async function assertNumberUnused(
  ctx: { db: any },
  userId: Doc<"users">["_id"],
  invoiceNumber: string
): Promise<string> {
  const clash = await ctx.db
    .query("invoices")
    .withIndex("by_user_invoiceNumber", (q: any) =>
      q.eq("userId", userId).eq("invoiceNumber", invoiceNumber)
    )
    .first();
  if (clash) {
    throw new ConvexError(`Invoice number ${invoiceNumber} is already in use`);
  }
  return invoiceNumber;
}

/**
 * The recipient says they have paid and is waiting for an answer. Voiding the
 * invoice underneath that report would leave it impossible to confirm.
 */
async function assertNoPendingReport(ctx: MutationCtx, invoiceId: Doc<"invoices">["_id"]) {
  const reports = await ctx.db.query("paymentReports").withIndex("by_invoice", q => q.eq("invoiceId", invoiceId)).collect();
  if (reports.some(report => report.status === "pending")) {
    throw new ConvexError("Confirm or reject the reported payment on this invoice first.");
  }
}

export const list = query({
  args: {
    status: v.optional(v.union(
      v.literal("draft"),
      v.literal("sent"),
      v.literal("overdue"),
      v.literal("paid"),
      v.literal("void")
    )),
    customerId: v.optional(v.id("customers")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    let query = ctx.db
      .query("invoices")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc");

    if (args.status) {
      query = query.filter(buildStatusFilter(args.status));
    }
    if (args.customerId) {
      const customerId = args.customerId;
      query = query.filter((q) => q.eq(q.field("customerId"), customerId));
    }

    return await query.take(100);
  },
});

export const invoiceStatusValidator = v.union(
  v.literal("draft"), v.literal("sent"), v.literal("overdue"), v.literal("paid"), v.literal("void"),
);
const invoicePageArgs = {
  status: v.optional(invoiceStatusValidator),
  customerId: v.optional(v.id("customers")),
  cursor: v.optional(v.string()),
  limit: v.optional(v.number()),
};

const invoicePageValidator = v.object(invoicePageArgs);

export async function listInvoicePage(
  ctx: QueryCtx,
  user: Doc<"users">,
  args: Infer<typeof invoicePageValidator>,
  direction: "outgoing" | "received" = "outgoing",
) {
  let pageQuery = direction === "received"
    ? ctx.db.query("invoices").withIndex("by_sent_to_user", (q) => q.eq("sentToUserId", user._id)).order("desc")
    : ctx.db.query("invoices").withIndex("by_user", (q) => q.eq("userId", user._id)).order("desc");

  if (args.status) {
    pageQuery = pageQuery.filter(buildStatusFilter(args.status));
  }
  if (args.customerId) {
    const customerId = args.customerId;
    pageQuery = pageQuery.filter((q) => q.eq(q.field("customerId"), customerId));
  }

  const result = await pageQuery.paginate({
    cursor: args.cursor ?? null,
    numItems: args.limit ?? 20,
  });
  return { invoices: result.page, cursor: result.continueCursor, isDone: result.isDone };
}

export const listPaged = query({
  args: invoicePageArgs,
  handler: async (ctx, args) => listInvoicePage(ctx, await requireUser(ctx), args),
});

/**
 * One row per client for the grouped history view. Aggregated over every
 * invoice rather than the page on screen, because a client total computed from
 * whichever 20 rows `listPaged` happened to return would be meaningless. The
 * client's individual invoices are still fetched a page at a time, through
 * `listPaged` with a customerId, when its row is expanded.
 */
export const listCustomerTotals = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const currency = user.defaultCurrency ?? "USD";
    const invoices = await ctx.db
      .query("invoices")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    return { currency, ...groupInvoicesByCustomer(invoices, currency) };
  },
});

export const createArgs = {
    customerId: v.id("customers"),
    // Omitted by the AI agent and older API callers; resolveBusiness falls back
    // to the account default rather than each caller inventing one.
    businessId: v.optional(v.id("businesses")),
    // Optional. Omit it and the server allocates the next number in the user's
    // sequence, which is the intended path — the client no longer invents one.
    invoiceNumber: v.optional(v.string()),
    issueDate: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    currency: v.string(),
    taxCents: v.optional(v.number()),
    discountCents: v.optional(v.number()),
    note: v.optional(v.string()),
    template: v.optional(invoiceTemplateValidator),
    lineItems: v.array(
      v.object({
        description: v.string(),
        quantity: v.number(),
        unitPriceCents: v.number(),
      })
    ),
};
export type CreateInvoiceArgs = Infer<ReturnType<typeof invoiceArgsValidator>>;
function invoiceArgsValidator() { return v.object(createArgs); }
export async function createInvoiceForUser(ctx: MutationCtx, user: Doc<"users">, args: CreateInvoiceArgs) {
    assertAccountActive(user);
    validateInvoiceDates(args);
    // Get customer details for snapshot
    const customer = await ctx.db.get(args.customerId);
    if (!customer) throw new ConvexError("Customer not found");
    if (customer.userId !== user._id) throw new ConvexError("Access denied to customer");

    const business = await resolveBusiness(ctx.db, user, args.businessId);

    const invoiceNumber = args.invoiceNumber?.trim()
      ? await assertNumberUnused(ctx, user._id, args.invoiceNumber.trim())
      : await nextInvoiceNumber(ctx.db, user._id);

    const { lineItems: lineItemsWithAmounts, subtotalCents, taxCents, discountCents, totalCents } = calculateInvoice(args);

    // Calculate USD equivalent
    let totalCentsUSD: number | undefined;
    if (args.currency === "USD") {
      totalCentsUSD = totalCents;
    } else {
      const rateDoc = await ctx.db
        .query("rates")
        .withIndex("by_currency", (q) => q.eq("currency", args.currency))
        .unique();
      if (rateDoc?.rate) {
        totalCentsUSD = Math.round(totalCents / rateDoc.rate);
      }
    }

    const invoiceId = await ctx.db.insert("invoices", {
      userId: user._id,
      customerId: args.customerId,
      
      // Snapshot customer details
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      customerAddress: customer.billingAddress,
      shippingAddress: customer.shippingAddress,
      customerTaxId: customer.taxId,
      customerGst: customer.gstNumber,
      showBillingAddress: customer.showBillingAddress ?? true,
      showShippingAddress: customer.showShippingAddress ?? true,
      customerMessage: customer.message,

      // Sender snapshot, written whole (see businessSnapshot).
      ...businessSnapshot(business),

      invoiceNumber,
      issueDate: args.issueDate,
      dueDate: args.dueDate,
      currency: args.currency,
      subtotalCents,
      taxCents,
      discountCents,
      totalCents,
      totalCentsUSD,
      note: args.note,
      template: resolveTemplateId(args.template),
      status: "draft",
    });

    await Promise.all(
      lineItemsWithAmounts.map((item) =>
        ctx.db.insert("invoiceLineItems", {
          invoiceId,
          ...item,
        })
      )
    );

    await event(ctx, { _id: invoiceId, userId: user._id }, user._id, "created");
    return invoiceId;
}
export const create = mutation({ args: createArgs, handler: async (ctx, args) => createInvoiceForUser(ctx, await requireUser(ctx), args) });

export const confirmProposal = mutation({
  args: {
    operationId: v.string(),
    proposal: v.object({
      customerName: v.string(), businessName: v.optional(v.string()),
      currency: v.string(), issueDate: v.optional(v.string()), dueDate: v.optional(v.string()),
      taxCents: v.optional(v.number()), discountCents: v.optional(v.number()), note: v.optional(v.string()),
      lineItems: createArgs.lineItems,
    }),
    resolved: v.optional(v.object({ businessId: v.optional(v.id("businesses")), customerId: v.optional(v.id("customers")) })),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    operationKey(args.operationId);
    const canonical = (value: any): any => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).filter(([,v]) => v !== undefined).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => [k, canonical(v)])) : value;
    const fingerprint = JSON.stringify(canonical({ proposal: args.proposal, resolved: args.resolved }));
    const existing = await ctx.db.query("invoiceOperations").withIndex("by_user_operation", q => q.eq("userId", user._id).eq("operationId", args.operationId)).unique();
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw new ConvexError("Operation ID was already used for a different invoice proposal");
      return existing.invoiceId;
    }
    const { customerName, businessName, ...fields } = args.proposal;
    if (!customerName.trim() || customerName.length > 200) throw new ConvexError("A customer name is required (maximum 200 characters)");
    calculateInvoice(fields);
    validateInvoiceDates(fields);
    let businessId = args.resolved?.businessId;
    if (!businessId && businessName) {
      const matches = (await ctx.db.query("businesses").withIndex("by_user", q => q.eq("userId", user._id)).collect()).filter(b => !b.archived && b.name.toLowerCase() === businessName.trim().toLowerCase());
      if (matches.length !== 1) throw new ConvexError("Select the sender business before confirming this proposal");
      businessId = matches[0]._id;
    }
    await resolveBusiness(ctx.db, user, businessId);
    let customerId = args.resolved?.customerId;
    if (!customerId) {
      const matches = await ctx.db.query("customers").withIndex("by_user_name", q => q.eq("userId", user._id).eq("name", customerName.trim())).collect();
      if (matches.length > 1) throw new ConvexError("Select which customer should receive this invoice");
      customerId = matches[0]?._id ?? await ctx.db.insert("customers", { userId: user._id, name: customerName.trim() });
    }
    const invoiceId = await createInvoiceForUser(ctx, user, { ...fields, customerId, businessId, issueDate: fields.issueDate ?? new Date().toISOString().slice(0,10) });
    await ctx.db.insert("invoiceOperations", { userId: user._id, operationId: args.operationId, fingerprint, invoiceId });
    await event(ctx, { _id: invoiceId, userId: user._id }, user._id, "ai_proposal_confirmed");
    return invoiceId;
  },
});

export const update = mutation({
  args: {
    invoiceId: v.id("invoices"),
    customerId: v.id("customers"),
    businessId: v.optional(v.id("businesses")),
    invoiceNumber: v.string(),
    issueDate: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    currency: v.string(),
    taxCents: v.optional(v.number()),
    discountCents: v.optional(v.number()),
    note: v.optional(v.string()),
    template: v.optional(invoiceTemplateValidator),
    lineItems: v.array(
      v.object({
        description: v.string(),
        quantity: v.number(),
        unitPriceCents: v.number(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) {
      throw new ConvexError("Invoice not found or access denied");
    }

    if (invoice.status !== "draft" || invoice.sentAt) throw new ConvexError("Issued invoices are locked. Create a revision to correct this invoice.");
    validateInvoiceDates(args);
    const customer = await ctx.db.get(args.customerId);
    if (!customer) throw new ConvexError("Customer not found");
    if (customer.userId !== user._id) throw new ConvexError("Access denied to customer");

    // Only unissued drafts reach this mutation; refresh the party snapshot.
    const identitySnapshot = {
      customerId: args.customerId, customerName: customer.name, customerEmail: customer.email,
      customerPhone: customer.phone, customerAddress: customer.billingAddress,
      shippingAddress: customer.shippingAddress, customerTaxId: customer.taxId, customerGst: customer.gstNumber,
      showBillingAddress: customer.showBillingAddress ?? true, showShippingAddress: customer.showShippingAddress ?? true,
      customerMessage: customer.message,
      ...businessSnapshot(await resolveBusiness(ctx.db, user, args.businessId ?? invoice.businessId)),
    };

    // Editing the number is allowed, but it must stay unique. Comparing against
    // the invoice's current value first means saving without changing it does
    // not collide with itself.
    const invoiceNumber = args.invoiceNumber.trim();
    if (!invoiceNumber) throw new ConvexError("Invoice number is required");
    if (invoiceNumber !== invoice.invoiceNumber) {
      await assertNumberUnused(ctx, user._id, invoiceNumber);
    }

    const { lineItems: lineItemsWithAmounts, subtotalCents, taxCents, discountCents, totalCents } = calculateInvoice({ ...args, taxCents: args.taxCents ?? invoice.taxCents, discountCents: args.discountCents ?? invoice.discountCents });

    // Calculate USD equivalent
    let totalCentsUSD: number | undefined;
    if (args.currency === "USD") {
      totalCentsUSD = totalCents;
    } else {
      const rateDoc = await ctx.db
        .query("rates")
        .withIndex("by_currency", (q) => q.eq("currency", args.currency))
        .unique();
      if (rateDoc?.rate) {
        totalCentsUSD = Math.round(totalCents / rateDoc.rate);
      }
    }

    await ctx.db.patch(args.invoiceId, {
      ...identitySnapshot,

      invoiceNumber,
      issueDate: args.issueDate,
      dueDate: args.dueDate,
      currency: args.currency,
      subtotalCents,
      taxCents,
      discountCents,
      totalCents,
      totalCentsUSD,
      note: args.note,
      // Only written when supplied, so an update that omits it keeps the value.
      ...(args.template !== undefined ? { template: args.template } : {}),
    });

    // Delete existing line items
    const existingLineItems = await ctx.db
        .query("invoiceLineItems")
        .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
        .collect();
    
    await Promise.all(existingLineItems.map(item => ctx.db.delete(item._id)));

    // Insert new line items
    await Promise.all(
      lineItemsWithAmounts.map((item) =>
        ctx.db.insert("invoiceLineItems", {
          invoiceId: args.invoiceId,
          ...item,
        })
      )
    );
    await event(ctx, invoice, user._id, "edited");
  },
});

export const updateStatus = mutation({
  args: {
    invoiceId: v.id("invoices"),
    status: v.union(
      v.literal("draft"),
      v.literal("sent"),
      v.literal("overdue"),
      v.literal("paid"),
      v.literal("void")
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) {
      throw new ConvexError("Invoice not found or access denied");
    }
    assertTransition(invoice.status, args.status, invoice.dueDate);
    if (invoice.status === args.status) return;
    const payments = await invoicePayments(ctx, invoice._id);
    if (args.status === "void") await assertNoPendingReport(ctx, invoice._id);
    if (args.status === "void" && payments.length) throw new ConvexError("An invoice with settlements cannot be voided. Its payment history must be retained.");
    let snapshot = {};
    if (args.status === "sent") {
      const items = await ctx.db.query("invoiceLineItems").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect();
      const totals = calculateInvoice({ ...invoice, lineItems: items });
      validateInvoiceDates(invoice);
      if (totals.totalCents !== invoice.totalCents) throw new ConvexError("Invoice totals do not match its line items");
      snapshot = await reportingSnapshot(ctx, invoice.currency, user.defaultCurrency ?? "USD", invoice.totalCents);
    }
    await ctx.db.patch(args.invoiceId, { status: args.status, ...snapshot });
    await event(ctx, invoice, user._id, args.status === "sent" ? "issued" : args.status);

  },
});

export const remove = mutation({
  args: {
    invoiceId: v.id("invoices"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) {
      throw new ConvexError("Invoice not found or access denied");
    }
    // Any invoice can be deleted, issued and paid ones included. The owner is
    // warned in the UI that this removes its payments from revenue reporting and
    // the copy in the recipient's Inbox; everything hanging off the row goes too,
    // so nothing is left orphaned.
    const byInvoice = <T extends "invoiceLineItems" | "payments" | "paymentReports" | "invoiceEvents">(table: T) =>
      ctx.db.query(table).withIndex("by_invoice", (q: any) => q.eq("invoiceId", args.invoiceId)).collect();
    const [lineItems, payments, reports, events, operations] = await Promise.all([
      byInvoice("invoiceLineItems"), byInvoice("payments"), byInvoice("paymentReports"), byInvoice("invoiceEvents"),
      ctx.db.query("invoiceOperations").withIndex("by_user_operation", (q) => q.eq("userId", user._id)).filter((q) => q.eq(q.field("invoiceId"), args.invoiceId)).collect(),
    ]);

    // Unlink a revision chain in both directions so neither side points at a deleted row.
    if (invoice.revisedFromId) {
      const original = await ctx.db.get(invoice.revisedFromId);
      if (original?.revisedToId === args.invoiceId) await ctx.db.patch(original._id, { revisedToId: undefined });
    }
    if (invoice.revisedToId) {
      const revision = await ctx.db.get(invoice.revisedToId);
      if (revision?.revisedFromId === args.invoiceId) await ctx.db.patch(revision._id, { revisedFromId: undefined });
    }

    await Promise.all([...lineItems, ...payments, ...reports, ...events, ...operations].map((row) => ctx.db.delete(row._id)));
    await ctx.db.delete(args.invoiceId);
  },
});

/**
 * Transitions issued-but-unpaid invoices to `overdue` once their due date has
 * passed. Nothing in the codebase previously wrote this status — it was read in
 * eight places and set in none, so the Overdue KPI and every aging view were
 * structurally always zero.
 *
 * Only `sent` is swept: a `draft` has not been issued, so it cannot be late.
 */
export const markOverdue = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const today = new Date().toISOString().slice(0, 10);
    const batch = await ctx.db.query("invoices").withIndex("by_status_dueDate", q => q.eq("status", "sent").gt("dueDate", "") .lt("dueDate", today)).paginate({ cursor: args.cursor ?? null, numItems: 100 });
    for (const invoice of batch.page) {
      await ctx.db.patch(invoice._id, { status: "overdue" });
      await event(ctx, invoice, undefined, "overdue");
    }
    if (!batch.isDone) await ctx.scheduler.runAfter(0, internal.invoices.markOverdue, { cursor: batch.continueCursor });
    return { transitioned: batch.page.length };
  },
});

export const get = query({
  args: {
    invoiceId: v.id("invoices"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) {
      return null;
    }
    const lineItems = await ctx.db
      .query("invoiceLineItems")
      .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
      .collect();
    return { ...invoice, lineItems };
  },
});

/**
 * The dashboard's headline figures. Reads are bounded by what the figures
 * actually need, because this runs on every dashboard load and re-runs
 * whenever the data under it changes:
 *
 *  - what is still owed: the open (sent or overdue) invoices and the payments
 *    recorded against those invoices only;
 *  - cash this month against last: payments dated from the first day of last
 *    month, through the by_user_paidAt index.
 *
 * It used to load every payment the account had ever recorded. The all-time
 * figure that needed that scan now lives in `getAllTimeCash`, which the
 * assistant calls on demand.
 */
export async function dashboardKpisForUser(ctx: QueryCtx, user: Doc<"users">) {
  const currency = user.defaultCurrency ?? "USD";
  const [sent, late] = await Promise.all(RECEIVABLE_STATUSES.map(status => ctx.db.query("invoices").withIndex("by_user_status", q => q.eq("userId", user._id).eq("status", status)).collect()));
  const invoices = [...sent, ...late];
  const openPayments = await Promise.all(invoices.map(invoice => invoicePayments(ctx, invoice._id)));
  const paymentMap = new Map(invoices.map((invoice, index) => [invoice._id, openPayments[index]]));

  const warnings = new Set<string>();
  const now = new Date();
  const current = now.toISOString().slice(0, 7);
  const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()-1, 1)).toISOString().slice(0, 7);
  const recentPayments = await ctx.db.query("payments").withIndex("by_user_paidAt", q => q.eq("userId", user._id).gte("paidAt", `${previous}-01`)).collect();
  // A payment saved before currencies were snapshotted takes its invoice's.
  const invoiceMap = new Map(invoices.map(i => [i._id, i]));
  for (const payment of recentPayments) {
    if (!payment.currency && !invoiceMap.has(payment.invoiceId)) {
      const invoice = await ctx.db.get(payment.invoiceId);
      if (invoice) invoiceMap.set(invoice._id, invoice);
    }
  }

  let outstanding = 0, overdue = 0, due = 0, currentCash = 0, previousCash = 0;
  for (const invoice of invoices) {
    if (!RECEIVABLE_STATUSES.includes(invoice.status as any)) continue;
    const remaining = balanceFor(invoice.totalCents, paymentMap.get(invoice._id) ?? []).remainingCents;
    let amount: number | null = null;
    if (invoice.currency === currency) amount = remaining;
    else if (invoice.reportingCurrency === currency && invoice.reportingRate !== undefined) amount = Math.round(remaining * invoice.reportingRate);
    if (amount === null) { warnings.add("Some receivables have no saved exchange rate for this reporting currency; totals exclude those amounts."); continue; }
    outstanding += amount;
    if (invoice.status === "overdue" || (invoice.dueDate && invoice.dueDate < now.toISOString().slice(0,10))) overdue += amount;
    else due += amount;
  }
  for (const payment of recentPayments) {
    if (payment.method === "manual_adjustment" || payment.method === "recipient_confirmed") warnings.add("Legacy unverified payment declarations are excluded from cash totals.");
    const amount = reportedCash(payment, invoiceMap.get(payment.invoiceId), currency);
    if (amount === null) { warnings.add("Some historical payments have no saved exchange rate for this reporting currency; cash totals exclude those amounts."); continue; }
    if (payment.paidAt.slice(0,7) === current) currentCash += amount;
    if (payment.paidAt.slice(0,7) === previous) previousCash += amount;
  }
  const trend = previousCash ? Math.round((currentCash-previousCash)/previousCash*100) : currentCash ? 100 : 0;
  return {
    currency, reportingWarnings: [...warnings],
    totals: { outstandingAmount: outstanding, overdueAmount: overdue, dueAmountCents: due },
    kpisByType: {
      kpi_total_outstanding: { label: "Total Outstanding", valueCents: outstanding, trend: "Current balance" },
      kpi_outstanding: { label: "Total Outstanding", valueCents: outstanding, trend: "Current balance" },
      kpi_due: { label: "Not Yet Overdue", valueCents: due, trend: "Current balance" },
      kpi_overdue: { label: "Overdue", valueCents: overdue, trend: "Current balance" },
      kpi_paid: { label: "Cash Received This Month", valueCents: currentCash, trend: (trend >= 0 ? "+" : "") + trend + "%" },
    },
  };
}

export const getDashboardKpis = query({
  args: {},
  handler: async (ctx) => dashboardKpisForUser(ctx, await requireUser(ctx)),
});

/**
 * Verified cash received over the account's whole history, in the reporting
 * currency. This is the one figure that needs every payment, so it is its own
 * query: asked for when someone wants it (the assistant's financial summary)
 * instead of being recomputed on each dashboard load.
 */
export const getAllTimeCash = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const currency = user.defaultCurrency ?? "USD";
    const warnings = new Set<string>();
    const invoiceMap = new Map<string, Doc<"invoices"> | null>();
    let totalCents = 0;
    for await (const payment of ctx.db.query("payments").withIndex("by_user", q => q.eq("userId", user._id))) {
      if (payment.method === "manual_adjustment" || payment.method === "recipient_confirmed") warnings.add("Legacy unverified payment declarations are excluded from cash totals.");
      if (!payment.currency && !invoiceMap.has(payment.invoiceId)) invoiceMap.set(payment.invoiceId, await ctx.db.get(payment.invoiceId));
      const amount = reportedCash(payment, invoiceMap.get(payment.invoiceId) ?? undefined, currency);
      if (amount === null) { warnings.add("Some historical payments have no saved exchange rate for this reporting currency; cash totals exclude those amounts."); continue; }
      totalCents += amount;
    }
    return { currency, totalCents, reportingWarnings: [...warnings] };
  },
});

export const send = mutation({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) {
      throw new ConvexError("Invoice not found or access denied");
    }
    if (invoice.status === "void") {
      throw new ConvexError("A void invoice can't be sent.");
    }
    const customer = await ctx.db.get(invoice.customerId);
    if (!customer) throw new ConvexError("Customer not found");
    const connection = await activeConnectionForCustomer(ctx.db, customer);
    if (!connection) {
      throw new ConvexError(`You're no longer connected to ${customer.name}.`);
    }
    const recipientBusiness = await ctx.db.get(customer.linkedBusinessId!);
    if (!recipientBusiness) throw new ConvexError("Connected business no longer exists");
    const recipient = await ctx.db.get(recipientBusiness.userId);
    if (!recipient || recipient.deletedAt !== undefined) throw new ConvexError(`${customer.name} no longer uses Scaly.`);

    // Idempotent: a second Send returns the original stamp.
    if (invoice.sentAt) {
      return { sentAt: invoice.sentAt, recipientBusinessName: recipientBusiness.name };
    }
    const sentAt = new Date().toISOString();
    const items = await ctx.db.query("invoiceLineItems").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect();
    const totals = calculateInvoice({ ...invoice, lineItems: items });
    validateInvoiceDates(invoice);
    if (totals.totalCents !== invoice.totalCents) throw new ConvexError("Invoice totals do not match its line items");
    const snapshot = invoice.status === "draft" ? await reportingSnapshot(ctx, invoice.currency, user.defaultCurrency ?? "USD", invoice.totalCents) : {};
    await ctx.db.patch(args.invoiceId, {
      ...snapshot,
      status: invoice.status === "draft" ? "sent" : invoice.status,
      sentToUserId: recipientBusiness.userId,
      sentToBusinessId: recipientBusiness._id,
      sentViaConnectionId: connection._id,
      sentAt,
    });
    await event(ctx, invoice, user._id, "sent", "Delivered to connected business");
    return { sentAt, recipientBusinessName: recipientBusiness.name };
  },
});

export const listReceived = query({
  args: { cursor: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => listInvoicePage(ctx, await requireUser(ctx), args, "received"),
});

export const getReceived = query({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.sentToUserId !== user._id) return null;
    const lineItems = await ctx.db
      .query("invoiceLineItems")
      .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
      .collect();
    return { ...invoice, lineItems };
  },
});

/**
 * Inbox badge: unpaid invoices received plus payment reports awaiting this
 * issuer's confirmation, since both land in the Inbox and both need action.
 */
export const receivedUnpaidCount = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    let count = (await pendingReportsFor(ctx, user._id)).length;
    for (const status of RECEIVABLE_STATUSES) {
      const rows = await ctx.db
        .query("invoices")
        .withIndex("by_sent_to_user_status", (q) => q.eq("sentToUserId", user._id).eq("status", status))
        .collect();
      count += rows.length;
    }
    return { count };
  },
});

/**
 * The recipient records the full remaining balance as paid. The payment lands
 * on the SENDER's books (userId = invoice.userId) so their revenue reporting,
 * which is payment-derived, updates through the existing path.
 */
export const markPaidByRecipient = mutation({
  args: { invoiceId: v.id("invoices") },
  handler: async () => { throw new ConvexError("Report a payment with its cash and withholding amounts. The issuer must confirm receipt."); },
});

export const revise = mutation({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) throw new ConvexError("Invoice not found or access denied");
    if (invoice.revisedToId) {
      if (!await ctx.db.get(invoice.revisedToId)) throw new ConvexError("The replacement draft no longer exists; this invoice's revision history must be retained.");
      return { invoiceId: invoice.revisedToId };
    }
    assertIssuedUnpaid(invoice.status);
    await assertNoPendingReport(ctx, invoice._id);
    if ((await invoicePayments(ctx, invoice._id)).length) throw new ConvexError("Cannot replace an invoice with settlements");
    const items = await ctx.db.query("invoiceLineItems").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect();
    const invoiceId = await createInvoiceForUser(ctx, user, {
      customerId: invoice.customerId, businessId: invoice.businessId, currency: invoice.currency,
      issueDate: invoice.issueDate, dueDate: invoice.dueDate, taxCents: invoice.taxCents, discountCents: invoice.discountCents,
      note: invoice.note, template: invoice.template,
      lineItems: items.map(({description, quantity, unitPriceCents}) => ({description, quantity, unitPriceCents})),
    });
    await ctx.db.patch(invoiceId, { revisedFromId: invoice._id });
    await ctx.db.patch(invoice._id, { status: "void", revisedToId: invoiceId });
    await event(ctx, invoice, user._id, "revised", "Voided and replaced with a linked draft");
    return { invoiceId };
  },
});
