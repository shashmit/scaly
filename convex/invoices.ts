import { internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";
import type { ExpressionOrValue, FilterBuilder } from "convex/server";
import type { DataModel, Doc } from "./_generated/dataModel";
import { requireUser } from "./lib/auth";
import { resolveBusiness, businessSnapshot } from "./businesses";
import { activeConnectionForCustomer } from "./connections";
import { nextInvoiceNumber } from "./lib/invoiceNumber";
import {
  invoiceTemplateValidator,
  resolveTemplateId,
  templateChangeAllowed,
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
    throw new Error(`Invoice number ${invoiceNumber} is already in use`);
  }
  return invoiceNumber;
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

export const listPaged = query({
  args: {
    status: v.optional(v.union(
      v.literal("draft"),
      v.literal("sent"),
      v.literal("overdue"),
      v.literal("paid"),
      v.literal("void")
    )),
    customerId: v.optional(v.id("customers")),
    cursor: v.optional(v.string()),
    limit: v.optional(v.number()),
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

    const result = await query.paginate({
      cursor: args.cursor ?? null,
      numItems: args.limit ?? 20,
    });

    return {
      invoices: result.page,
      cursor: result.continueCursor,
      isDone: result.isDone,
    };
  },
});

export const create = mutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    // Get customer details for snapshot
    const customer = await ctx.db.get(args.customerId);
    if (!customer) throw new Error("Customer not found");
    if (customer.userId !== user._id) throw new Error("Access denied to customer");

    const business = await resolveBusiness(ctx.db, user, args.businessId);

    const invoiceNumber = args.invoiceNumber?.trim()
      ? await assertNumberUnused(ctx, user._id, args.invoiceNumber.trim())
      : await nextInvoiceNumber(ctx.db, user._id);

    // Calculate amounts
    let subtotalCents = 0;
    const lineItemsWithAmounts = args.lineItems.map(item => {
      const amountCents = item.quantity * item.unitPriceCents;
      subtotalCents += amountCents;
      return { ...item, amountCents };
    });

    const taxCents = args.taxCents || 0;
    const discountCents = args.discountCents || 0;
    const totalCents = subtotalCents + taxCents - discountCents;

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
      throw new Error("Invoice not found or access denied");
    }

    const customer = await ctx.db.get(args.customerId);
    if (!customer) throw new Error("Customer not found");
    if (customer.userId !== user._id) throw new Error("Access denied to customer");

    // An issued invoice is a record of what was sent, so who it is from and to is
    // frozen the moment it leaves draft. Previously every save re-read the
    // customer and rewrote the snapshot, so editing a note on a months-old
    // invoice silently restated the legal parties.
    const isDraft = invoice.status === "draft";
    const identityChanged =
      args.customerId !== invoice.customerId ||
      (args.businessId !== undefined && args.businessId !== invoice.businessId);

    if (!isDraft && identityChanged) {
      throw new Error(
        "This invoice has already been issued. Its sender and customer cannot be changed — void it and issue a new one."
      );
    }

    // The look is part of the record too. Omitting or restating is fine.
    if (!templateChangeAllowed(invoice.status, invoice.template, args.template)) {
      throw new Error(
        "This invoice has already been issued. Its template cannot be changed — void it and issue a new one."
      );
    }

    // A delivered invoice cannot be re-addressed: the recipient's Inbox would
    // show an invoice that now names someone else.
    if (invoice.sentAt && args.customerId !== invoice.customerId) {
      throw new Error("This invoice has been sent to a connected business and can't be re-addressed. Void it and issue a new one.");
    }

    // Drafts re-snapshot (nothing has been sent yet); issued invoices keep the
    // snapshot they were issued with, whole.
    const identitySnapshot = isDraft
      ? {
          customerId: args.customerId,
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
          ...businessSnapshot(
            await resolveBusiness(ctx.db, user, args.businessId ?? invoice.businessId ?? undefined)
          ),
        }
      : {};

    // Editing the number is allowed, but it must stay unique. Comparing against
    // the invoice's current value first means saving without changing it does
    // not collide with itself.
    const invoiceNumber = args.invoiceNumber.trim();
    if (!invoiceNumber) throw new Error("Invoice number is required");
    if (invoiceNumber !== invoice.invoiceNumber) {
      await assertNumberUnused(ctx, user._id, invoiceNumber);
    }

    // Calculate amounts
    let subtotalCents = 0;
    const lineItemsWithAmounts = args.lineItems.map(item => {
      const amountCents = item.quantity * item.unitPriceCents;
      subtotalCents += amountCents;
      return { ...item, amountCents };
    });

    const taxCents = args.taxCents || 0;
    const discountCents = args.discountCents || 0;
    const totalCents = subtotalCents + taxCents - discountCents;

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
      // Empty for an issued invoice: the identity it was issued with stands.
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
      throw new Error("Invoice not found or access denied");
    }
    if (args.status === "paid") {
      const payments = await ctx.db
        .query("payments")
        .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
        .collect();
      const paidTotal = payments.reduce((sum, payment) => sum + payment.amountCents, 0);
      const remainingCents = Math.max(invoice.totalCents - paidTotal, 0);
      if (remainingCents > 0) {
        // Marking an invoice paid without a matching payment still needs to
        // reconcile, because revenue reporting is payment-derived. Tagging the
        // row makes it auditable: reporting can separate real received cash from
        // balancing entries, which it could not when this was written with no
        // method or reference at all.
        await ctx.db.insert("payments", {
          userId: invoice.userId,
          invoiceId: args.invoiceId,
          amountCents: remainingCents,
          paidAt: new Date().toISOString(),
          method: MANUAL_ADJUSTMENT_METHOD,
          reference: "Balancing entry: invoice marked paid with no recorded payment",
        });
      }
    }
    await ctx.db.patch(args.invoiceId, { status: args.status });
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
      throw new Error("Invoice not found or access denied");
    }
    const [lineItems, payments] = await Promise.all([
      ctx.db
        .query("invoiceLineItems")
        .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
        .collect(),
      ctx.db
        .query("payments")
        .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
        .collect(),
    ]);

    // An invoice with payments is a settled financial record. Deleting it either
    // orphans the payment rows (what happened before) or destroys them — and
    // because revenue reporting joins payments to invoices, either way the
    // revenue for that month silently drops when someone tidies up old
    // invoices. Voiding preserves the audit trail; deleting cannot.
    if (payments.length > 0) {
      const total = payments.reduce((sum, p) => sum + p.amountCents, 0);
      throw new Error(
        `Cannot delete invoice ${invoice.invoiceNumber}: it has ${payments.length} recorded payment(s) totalling ${(total / 100).toFixed(2)} ${invoice.currency}. Set its status to Void instead, which keeps the record and the payment history.`
      );
    }

    // The recipient holds a read grant on this row. Deleting it would leave
    // their Inbox pointing at nothing; voiding keeps the record on both sides.
    if (invoice.sentAt) {
      throw new Error(`Invoice ${invoice.invoiceNumber} was sent to a connected business. Set its status to Void instead of deleting it.`);
    }

    await Promise.all(lineItems.map((item) => ctx.db.delete(item._id)));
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
  args: {},
  handler: async (ctx) => {
    const today = new Date().toISOString().split("T")[0];
    let transitioned = 0;

    for (const status of ["sent"] as const) {
      // Strictly less than today: an invoice due today is not yet overdue.
      const candidates = await ctx.db
        .query("invoices")
        .withIndex("by_status_dueDate", (q) =>
          q.eq("status", status).lt("dueDate", today)
        )
        .collect();

      for (const invoice of candidates) {
        // Documents with a missing dueDate sort below every real value, so the
        // range above includes them. An invoice with no due date is never
        // overdue, so it must be skipped explicitly.
        if (!invoice.dueDate) continue;

        await ctx.db.patch(invoice._id, { status: "overdue" });
        transitioned += 1;
      }
    }

    console.log(`markOverdue: transitioned ${transitioned} invoice(s)`);
    return { transitioned };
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

export const getDashboardKpis = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const userCurrency = user.defaultCurrency || "USD";

    const rates = await ctx.db.query("rates").collect();
    const rateMap = new Map(rates.map((r) => [r.currency, r.rate]));
    const getRate = (curr: string) => (curr === "USD" ? 1 : rateMap.get(curr) || 0);
    const userRate = getRate(userCurrency);

    type InvoiceDoc = Doc<"invoices">;
    const toUSD = (inv: InvoiceDoc) => {
      if (inv.totalCentsUSD) return inv.totalCentsUSD;
      const r = getRate(inv.currency);
      return r > 0 ? inv.totalCents / r : 0;
    };
    const convert = (centsUSD: number) => Math.round(centsUSD * userRate);
    const sum = (docs: InvoiceDoc[]) =>
      docs.reduce((total, inv) => total + toUSD(inv), 0);

    // Month boundaries as YYYY-MM-DD, matching the stored issueDate format.
    // Comparing strings rather than parsing to Date also removes the previous
    // implementation's dependence on the server's local timezone.
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const firstOfMonth = (offset: number) => {
      const d = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)
      );
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`;
    };
    const prevStart = firstOfMonth(-1);
    const curStart = firstOfMonth(0);
    const nextStart = firstOfMonth(1);

    // Three bounded index reads replace one unbounded `.collect()` of every
    // invoice the user has ever had:
    //   - receivables touch only the two unpaid statuses
    //   - lifetime revenue touches only paid invoices
    //   - trends touch only the two months they report on
    const byStatus = (status: InvoiceStatus) =>
      ctx.db
        .query("invoices")
        .withIndex("by_user_status", (q) =>
          q.eq("userId", user._id).eq("status", status)
        )
        .collect();

    const [sent, overdue, paid, recentTwoMonths] = await Promise.all([
      byStatus("sent"),
      byStatus("overdue"),
      byStatus("paid"),
      ctx.db
        .query("invoices")
        .withIndex("by_user_issueDate", (q) =>
          q.eq("userId", user._id).gte("issueDate", prevStart).lt("issueDate", nextStart)
        )
        .collect(),
    ]);

    const inMonth = (docs: InvoiceDoc[], start: string, end: string) =>
      docs.filter(
        (inv) => inv.issueDate && inv.issueDate >= start && inv.issueDate < end
      );

    const receivables = [...sent, ...overdue];

    const outstandingAmountUSD = sum(receivables);
    const overdueAmountUSD = sum(overdue);
    const dueAmountCentsUSD = sum(sent);
    const totalRevenueUSD = sum(paid);

    const monthSum = (statuses: readonly InvoiceStatus[], start: string, end: string) =>
      sum(
        inMonth(recentTwoMonths, start, end).filter((inv) =>
          statuses.includes(inv.status)
        )
      );

    const formatTrend = (current: number, previous: number) => {
      if (previous === 0) {
        return current === 0 ? "+0%" : "+100%";
      }
      const percent = Math.round(((current - previous) / previous) * 100);
      return `${percent >= 0 ? "+" : ""}${percent}%`;
    };

    const currentOutstandingUSD = monthSum(RECEIVABLE_STATUSES, curStart, nextStart);
    const previousOutstandingUSD = monthSum(RECEIVABLE_STATUSES, prevStart, curStart);
    const currentDueUSD = monthSum(["sent"], curStart, nextStart);
    const previousDueUSD = monthSum(["sent"], prevStart, curStart);
    const currentOverdueUSD = monthSum(["overdue"], curStart, nextStart);
    const previousOverdueUSD = monthSum(["overdue"], prevStart, curStart);
    const currentPaidUSD = monthSum(["paid"], curStart, nextStart);
    const previousPaidUSD = monthSum(["paid"], prevStart, curStart);

    return {
      totals: {
        totalRevenue: convert(totalRevenueUSD),
        outstandingAmount: convert(outstandingAmountUSD),
        overdueAmount: convert(overdueAmountUSD),
        dueAmountCents: convert(dueAmountCentsUSD),
      },
      kpisByType: {
        kpi_total_outstanding: {
          label: "Total Outstanding",
          valueCents: convert(currentOutstandingUSD),
          trend: formatTrend(currentOutstandingUSD, previousOutstandingUSD),
        },
        kpi_due: {
          label: "Due Soon",
          valueCents: convert(currentDueUSD),
          trend: formatTrend(currentDueUSD, previousDueUSD),
        },
        kpi_overdue: {
          label: "Overdue",
          valueCents: convert(currentOverdueUSD),
          trend: formatTrend(currentOverdueUSD, previousOverdueUSD),
        },
        kpi_paid: {
          label: "Paid This Month",
          valueCents: convert(currentPaidUSD),
          trend: formatTrend(currentPaidUSD, previousPaidUSD),
        },
      },
      currency: userCurrency,
    };
  },
});

export const send = mutation({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) {
      throw new Error("Invoice not found or access denied");
    }
    if (invoice.status === "void") {
      throw new Error("A void invoice can't be sent.");
    }
    const customer = await ctx.db.get(invoice.customerId);
    if (!customer) throw new Error("Customer not found");
    const connection = await activeConnectionForCustomer(ctx.db, customer);
    if (!connection) {
      throw new Error(`You're no longer connected to ${customer.name}.`);
    }
    const recipientBusiness = await ctx.db.get(customer.linkedBusinessId!);
    if (!recipientBusiness) throw new Error("Connected business no longer exists");

    // Idempotent: a second Send returns the original stamp.
    if (invoice.sentAt) {
      return { sentAt: invoice.sentAt, recipientBusinessName: recipientBusiness.name };
    }
    const sentAt = new Date().toISOString();
    await ctx.db.patch(args.invoiceId, {
      status: invoice.status === "draft" ? "sent" : invoice.status,
      sentToUserId: recipientBusiness.userId,
      sentToBusinessId: recipientBusiness._id,
      sentViaConnectionId: connection._id,
      sentAt,
    });
    return { sentAt, recipientBusinessName: recipientBusiness.name };
  },
});

export const listReceived = query({
  args: { cursor: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const result = await ctx.db
      .query("invoices")
      .withIndex("by_sent_to_user_status", (q) => q.eq("sentToUserId", user._id))
      .order("desc")
      .paginate({ cursor: args.cursor ?? null, numItems: args.limit ?? 20 });
    return { invoices: result.page, cursor: result.continueCursor, isDone: result.isDone };
  },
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

export const receivedUnpaidCount = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    let count = 0;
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
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.sentToUserId !== user._id) {
      throw new Error("Invoice not found or access denied");
    }
    if (invoice.status === "paid") return;
    if (invoice.status !== "sent" && invoice.status !== "overdue") {
      throw new Error("Only an issued, unpaid invoice can be marked paid.");
    }
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
      .collect();
    const paidTotal = payments.reduce((sum, p) => sum + p.amountCents, 0);
    const remainingCents = Math.max(invoice.totalCents - paidTotal, 0);
    const myBusiness = invoice.sentToBusinessId ? await ctx.db.get(invoice.sentToBusinessId) : null;
    if (remainingCents > 0) {
      await ctx.db.insert("payments", {
        userId: invoice.userId,
        invoiceId: args.invoiceId,
        amountCents: remainingCents,
        paidAt: new Date().toISOString(),
        method: RECIPIENT_CONFIRMED_METHOD,
        reference: `Confirmed paid by ${myBusiness?.name ?? "the recipient"}`,
      });
    }
    await ctx.db.patch(args.invoiceId, { status: "paid" });
  },
});
