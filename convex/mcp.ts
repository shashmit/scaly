import { v, type Infer } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireUser } from "./lib/auth";
import { balanceFor } from "./lib/finance";
import { invoicePayments } from "./lib/ledger";
import { dashboardKpisForUser, invoiceStatusValidator, listInvoicePage } from "./invoices";

const requestValidator = v.union(
  v.object({ tool: v.literal("authenticate") }),
  v.object({
    tool: v.literal("list_invoices"),
    direction: v.union(v.literal("outgoing"), v.literal("received")),
    status: v.optional(invoiceStatusValidator),
    customerId: v.optional(v.string()),
    cursor: v.optional(v.string()),
    limit: v.number(),
  }),
  v.object({ tool: v.literal("get_invoice"), invoiceId: v.string() }),
  v.object({ tool: v.literal("find_customers"), search: v.string(), limit: v.number() }),
  v.object({ tool: v.literal("get_dashboard_summary") }),
);

export type McpRequest = Infer<typeof requestValidator>;

export const keyStatus = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const key = await ctx.db.query("mcpKeys").withIndex("by_user", q => q.eq("userId", user._id)).unique();
    return { active: key !== null };
  },
});

// The browser calls the authenticated API, which generates the random key and
// returns it once. Only its digest is written to Convex.
export const rotateKey = mutation({
  args: { digest: v.string() },
  handler: async (ctx, { digest }) => {
    const user = await requireUser(ctx);
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error("Invalid key digest");
    const key = await ctx.db.query("mcpKeys").withIndex("by_user", q => q.eq("userId", user._id)).unique();
    const collision = await ctx.db.query("mcpKeys").withIndex("by_digest", q => q.eq("digest", digest)).unique();
    if (collision && collision._id !== key?._id) throw new Error("Key digest already in use");
    if (key) await ctx.db.patch(key._id, { digest });
    else await ctx.db.insert("mcpKeys", { userId: user._id, digest });
  },
});

export const revokeKey = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const key = await ctx.db.query("mcpKeys").withIndex("by_user", q => q.eq("userId", user._id)).unique();
    if (key) await ctx.db.delete(key._id);
  },
});

function invoiceSummary(invoice: Doc<"invoices">) {
  const { _id, invoiceNumber, customerName, fromName, status, issueDate, dueDate, currency, totalCents } = invoice;
  return { invoiceId: _id, invoiceNumber, customerName, fromName, status, issueDate, dueDate, currency, totalCents };
}

function boundedLimit(limit: number) {
  return Math.min(50, Math.max(1, Math.floor(limit)));
}

// Resolve the key and its owner inside the same read as the financial data.
// Revocation and deleted-account checks therefore apply to every tool call.
export const read = internalQuery({
  args: { digest: v.string(), request: requestValidator },
  handler: async (ctx, { digest, request }) => {
    const key = await ctx.db.query("mcpKeys").withIndex("by_digest", q => q.eq("digest", digest)).unique();
    const user = key ? await ctx.db.get(key.userId) : null;
    if (!user || user.deletedAt !== undefined) return { status: 401 as const };

    switch (request.tool) {
      case "authenticate":
        return { status: 200 as const };
      case "list_invoices": {
        const customerId = request.customerId !== undefined
          ? ctx.db.normalizeId("customers", request.customerId)
          : undefined;
        if (customerId === null || (customerId && request.direction === "received")) return { status: 400 as const };
        const { invoices, cursor, isDone } = await listInvoicePage(ctx, user, {
          customerId,
          cursor: request.cursor,
          status: request.status,
          limit: boundedLimit(request.limit),
        }, request.direction);
        return { status: 200 as const, data: { invoices: invoices.map(invoiceSummary), nextCursor: isDone ? null : cursor } };
      }
      case "get_invoice": {
        const id = ctx.db.normalizeId("invoices", request.invoiceId);
        const invoice = id ? await ctx.db.get(id) : null;
        if (!invoice || (invoice.userId !== user._id && invoice.sentToUserId !== user._id)) {
          return { status: 404 as const };
        }
        const [items, payments] = await Promise.all([
          ctx.db.query("invoiceLineItems").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect(),
          invoicePayments(ctx, invoice._id),
        ]);
        const { subtotalCents, taxCents, discountCents } = invoice;
        return {
          status: 200 as const,
          data: {
            ...invoiceSummary(invoice), subtotalCents, taxCents, discountCents,
            lineItems: items.map(({ description, quantity, unitPriceCents, amountCents }) => ({
              description, quantity, unitPriceCents, amountCents,
            })),
            balance: invoice.status === "draft" || invoice.status === "void" ? null : balanceFor(invoice.totalCents, payments),
          },
        };
      }
      case "find_customers": {
        const search = request.search.trim();
        if (!search || search.length > 120) return { status: 400 as const };
        const customers = await ctx.db.query("customers")
          .withSearchIndex("search_all", q => q.search("name", search).eq("userId", user._id))
          .take(boundedLimit(request.limit));
        return { status: 200 as const, data: {
          customers: customers.map(({ _id, name, currency }) => ({ customerId: _id, name, currency: currency ?? null })),
        } };
      }
      case "get_dashboard_summary": {
        const { currency, totals, kpisByType, reportingWarnings } = await dashboardKpisForUser(ctx, user);
        return { status: 200 as const, data: {
          currency,
          totalOutstandingCents: totals.outstandingAmount,
          overdueCents: totals.overdueAmount,
          notYetOverdueCents: totals.dueAmountCents,
          cashReceivedThisMonthCents: kpisByType.kpi_paid.valueCents,
          reportingWarnings,
        } };
      }
    }
  },
});
