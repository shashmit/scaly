import { tool } from "ai";
import { z } from "zod";
import type { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { invoiceProposalSchema, recurringProposalSchema, type InvoiceProposal, type RecurringProposal } from "./schemas";
import { calculateInvoice } from "../../../../../convex/lib/finance";
import type { Id } from "../../../../../convex/_generated/dataModel";

const customerFields = z.object({
  name: z.string().trim().min(1),
  email: z.union([z.string().email(), z.literal("")]).optional(),
  phone: z.string().optional(),
  billingAddress: z.string().optional(),
  shippingAddress: z.string().optional(),
  taxId: z.string().optional(),
  gstNumber: z.string().optional(),
  paymentTermsDays: z.number().int().positive().optional(),
  currency: z.string().trim().length(3).optional().describe("Uppercase ISO currency code from the user's stated code, currency name or unambiguous symbol (₹ = INR, € = EUR). Ask if ambiguous. For customer edits omit unless the user asked to change it; do not replace it with the account default."),
  showBillingAddress: z.boolean().optional(),
  showShippingAddress: z.boolean().optional(),
  message: z.string().max(800).optional(),
});

const customerUpdateSchema = z.object({
  customerId: z.string().min(1).describe("Exact id returned by listCustomers; never guess. Ask which customer if multiple match."),
  changes: customerFields.partial().refine(
    (changes) => Object.values(changes).some((value) => value !== undefined),
    "Provide at least one field to update",
  ).describe("Only fields the user asked to change. Empty strings clear optional text fields."),
});

export type ToolContext = {
  /** Convex client bound to the caller's verified identity. Every query below
   *  is scoped by that identity server-side, so no user id is passed. */
  convex: ConvexHttpClient;
  defaultCurrency: string;
};

/** Minor units -> major units, for values shown to the model. */
const toMajor = (cents: number) => Math.round(cents) / 100;

/**
 * Read tools return trimmed, human-readable projections rather than raw Convex
 * documents. Customer and business ids are included for unambiguous selection.
 *
 * Invoice proposal tools do NOT write. Each records a
 * proposal that the route hands back to the client for explicit confirmation,
 * which is the review gate the original plan called for (docs §7.1) and which
 * the previous implementation skipped by writing straight to the database.
 * Customer tools save through the caller's authenticated Convex client.
 */
export function createInvoiceTools(ctx: ToolContext) {
  let proposal: InvoiceProposal | null = null;
  let recurringProposal: RecurringProposal | null = null;

  const tools = {
    getFinancialSummary: tool({
      description:
        "Get the user's current receivables: outstanding, overdue, due soon, and paid this month. Use this for ANY question about how much money is owed, late, or collected. Never guess these numbers.",
      inputSchema: z.object({}),
      execute: async () => {
        // The all-time figure is a separate, heavier read than the dashboard's.
        // The API and the Convex functions deploy separately. Until the backend
        // has `getAllTimeCash`, fall back to the figure the older KPI query
        // still returns, rather than failing the whole summary.
        const [kpis, allTime] = await Promise.all([
          ctx.convex.query(api.invoices.getDashboardKpis, {}),
          ctx.convex.query(api.invoices.getAllTimeCash, {}).catch(() => null),
        ]);
        const legacyAllTime = (kpis.totals as { totalRevenue?: number }).totalRevenue;
        return {
          currency: kpis.currency,
          outstanding: toMajor(kpis.totals.outstandingAmount),
          overdue: toMajor(kpis.totals.overdueAmount),
          dueSoon: toMajor(kpis.totals.dueAmountCents),
          paidThisMonth: toMajor(
            kpis.kpisByType.kpi_paid?.valueCents ?? 0
          ),
          totalRevenueAllTime: allTime ? toMajor(allTime.totalCents) : legacyAllTime !== undefined ? toMajor(legacyAllTime) : null,
          reportingWarnings: [...new Set([...kpis.reportingWarnings, ...(allTime?.reportingWarnings ?? [])])],
        };
      },
    }),

    listInvoices: tool({
      description:
        "List the user's invoices, optionally filtered by status. Use this to answer questions about specific invoices or who owes what.",
      inputSchema: z.object({
        status: z
          .enum(["draft", "sent", "overdue", "paid", "void"])
          .optional()
          .describe("Filter by status. Omit for all statuses."),
        limit: z.number().int().min(1).max(20).optional(),
      }),
      execute: async ({ status, limit }) => {
        const invoices = await ctx.convex.query(api.invoices.list, { status });
        return {
          count: invoices.length,
          invoices: invoices.slice(0, limit ?? 10).map((inv) => ({
            invoiceNumber: inv.invoiceNumber,
            customerName: inv.customerName ?? "Unknown",
            status: inv.status,
            total: toMajor(inv.totalCents),
            currency: inv.currency,
            issueDate: inv.issueDate,
            dueDate: inv.dueDate,
          })),
        };
      },
    }),

    listBusinesses: tool({
      description:
        "List the businesses the user can invoice AS (the FROM side). Use this to match a sender the user names to an existing business, and to know which is the default. Do not confuse these with customers — these are the user's own companies.",
      inputSchema: z.object({}),
      execute: async () => {
        const result = await ctx.convex.query(api.businesses.list, {});
        const businesses = result?.businesses ?? [];
        return {
          count: businesses.length,
          defaultBusinessId: result?.defaultBusinessId ?? null,
          businesses: businesses.map((b) => ({
            id: b._id,
            name: b.name,
            email: b.email,
            isDefault: b._id === result?.defaultBusinessId,
          })),
        };
      },
    }),

    listCustomers: tool({
      description:
        "List or search the user's customers. Use before adding or editing a customer or proposing an invoice. For edits use the returned id; ask the user to disambiguate multiple matches.",
      inputSchema: z.object({
        search: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe("Optional name search. Omit to list all."),
      }),
      execute: async ({ search }) => {
        const result = await ctx.convex.query(api.customers.list, { search });
        const customers = result ?? [];
        return {
          count: customers.length,
          customers: customers.slice(0, 20).map((c) => ({
            id: c._id,
            name: c.name,
            email: c.email,
            phone: c.phone,
            billingAddress: c.billingAddress,
            shippingAddress: c.shippingAddress,
            taxId: c.taxId,
            gstNumber: c.gstNumber,
            showBillingAddress: c.showBillingAddress,
            showShippingAddress: c.showShippingAddress,
            message: c.message,
            currency: c.currency,
            paymentTermsDays: c.paymentTermsDays,
          })),
        };
      },
    }),

    createCustomer: tool({
      description: "Save a new customer when the user explicitly asks to add one. Requires a name. Check listCustomers first to avoid duplicates; never invent contact or billing details. This saves immediately, unlike invoice proposals.",
      inputSchema: customerFields,
      execute: async (input) => {
        const data = customerFields.parse(input);
        if (data.currency) data.currency = data.currency.toUpperCase();
        const customerId = await ctx.convex.mutation(api.customers.create, data);
        return { status: "created", customerId, name: data.name };
      },
    }),

    updateCustomer: tool({
      description: "Save changes to an existing customer when explicitly requested. Look up the customer with listCustomers first. Send only requested changes; omitted fields are preserved. This saves immediately.",
      inputSchema: customerUpdateSchema,
      execute: async (input) => {
        const { customerId, changes } = customerUpdateSchema.parse(input);
        if (changes.currency) changes.currency = changes.currency.toUpperCase();
        const updates = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
        await ctx.convex.mutation(api.customers.update, {
          customerId: customerId as Id<"customers">,
          ...updates,
        });
        return { status: "updated", customerId, changedFields: Object.keys(updates) };
      },
    }),

    getRevenueTrend: tool({
      description:
        "Get monthly collected revenue for recent months. Use this for trend, growth, or 'how was last month' questions.",
      inputSchema: z.object({
        months: z.number().int().min(1).max(12).optional(),
      }),
      execute: async ({ months }) => {
        const analytics = await ctx.convex.query(
          api.payments.getRevenueAnalyticsComputed,
          {}
        );
        return {
          currency: analytics.currency,
          reportingWarnings: analytics.reportingWarnings,
          months: analytics.analytics
            .slice(0, months ?? 6)
            .map((m: { month: string; revenue: number; count: number }) => ({
              month: m.month,
              revenue: toMajor(m.revenue),
              payments: m.count,
            })),
        };
      },
    }),

    listRecurringSchedules: tool({
      description:
        "List the user's recurring invoice schedules: who is billed, how often, how much, and when the next invoice goes out. Use this for questions about subscriptions, retainers, or anything billed on repeat.",
      inputSchema: z.object({}),
      execute: async () => {
        const [schedules, customers] = await Promise.all([
          ctx.convex.query(api.recurring.list, {}),
          ctx.convex.query(api.customers.list, {}),
        ]);
        const names = new Map((customers ?? []).map((c) => [c._id as string, c.name]));
        return {
          count: schedules.length,
          schedules: schedules.slice(0, 20).map((s) => ({
            customerName: names.get(s.customerId as string) ?? "Unknown",
            interval: s.interval,
            nextRunDate: s.nextRunDate,
            status: s.status,
            total: toMajor(calculateInvoice(s).totalCents),
            currency: s.currency,
            lineItemCount: s.lineItems.length,
          })),
        };
      },
    }),

    proposeRecurringInvoice: tool({
      description:
        "Draft a recurring invoice schedule for the user to review. This does NOT create the schedule — the user must confirm it separately. Call this when the user wants to bill someone on repeat: 'every month', 'weekly', 'a monthly retainer', 'subscription'. Needs a customer, at least one line item with a price, and an interval. Use proposeInvoice instead for a one-off invoice.",
      inputSchema: recurringProposalSchema,
      execute: async (input) => {
        recurringProposal = input;
        const total = calculateInvoice(input).totalCents;
        return {
          status: "awaiting_user_confirmation",
          customerName: input.customerName,
          currency: input.currency,
          interval: input.interval,
          startDate: input.startDate ?? "today",
          total: toMajor(total),
          lineItemCount: input.lineItems.length,
        };
      },
    }),

    proposeInvoice: tool({
      description:
        "Draft an invoice for the user to review. This does NOT create the invoice — the user must confirm it separately, so it is safe to call as soon as you have a customer name and at least one line item with a price. Call this whenever the user asks to invoice, bill, or charge someone. If a required detail is genuinely missing, ask for it in text instead of guessing.",
      inputSchema: invoiceProposalSchema,
      execute: async (input) => {
        proposal = input;
        const total = calculateInvoice(input).totalCents;
        return {
          status: "awaiting_user_confirmation",
          customerName: input.customerName,
          currency: input.currency,
          total: toMajor(total),
          lineItemCount: input.lineItems.length,
        };
      },
    }),
  };

  return {
    tools,
    getProposal: () => proposal,
    getRecurringProposal: () => recurringProposal,
  };
}
