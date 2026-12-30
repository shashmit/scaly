import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { requireUser } from "./lib/auth";
import { DEFAULT_CURRENCY, assertIssuedUnpaid, balanceFor, operationKey, paymentDate, validateSettlement } from "./lib/finance";
import { invoicePayments, insertPayment, reportedCash } from "./lib/ledger";

type AnalyticsMonth = { month: string; revenue: number; count: number };

function formatTrend(current: number, previous: number) {
  if (previous === 0) return current === 0 ? "+0%" : "+100%";
  const percent = Math.round(((current - previous) / previous) * 100);
  return `${percent >= 0 ? "+" : ""}${percent}%`;
}

function analyticsSeries(today: Date, values: Array<{ paidAt: string; amount: number }>) {
  const monthlyData: Record<string, { revenue: number; count: number }> = {};
  for (let i = 0; i < 12; i++) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    monthlyData[month] = { revenue: 0, count: 0 };
  }
  for (const value of values) {
    const bucket = monthlyData[value.paidAt.slice(0, 7)];
    if (!bucket) continue;
    bucket.revenue += value.amount;
    bucket.count += 1;
  }

  const analytics: AnalyticsMonth[] = Object.entries(monthlyData)
    .map(([month, data]) => ({ month, ...data }))
    .sort((a, b) => b.month.localeCompare(a.month));
  const chartData = [...analytics].reverse();
  const recentData = chartData.slice(-6);
  let totalGrowthRate = 0;
  let growthCounts = 0;
  for (let i = 1; i < recentData.length; i++) {
    const previous = recentData[i - 1].revenue;
    if (previous <= 0) continue;
    totalGrowthRate += (recentData[i].revenue - previous) / previous;
    growthCounts += 1;
  }
  const averageGrowthRate = growthCounts > 0 ? totalGrowthRate / growthCounts : 0;
  const latest = recentData[recentData.length - 1];
  const latestDate = new Date(`${latest.month}-01`);
  let forecastRevenue = latest.revenue;
  const forecastData = Array.from({ length: 3 }, (_, index) => {
    forecastRevenue *= 1 + averageGrowthRate;
    const date = new Date(latestDate.getFullYear(), latestDate.getMonth() + index + 1, 1);
    return {
      month: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      revenue: forecastRevenue,
      isForecast: true,
    };
  });
  const allChartData = [...chartData, ...forecastData];
  return {
    analytics,
    chartData,
    forecastData,
    allChartData,
    maxChartRevenue: Math.max(...allChartData.map((month) => month.revenue), 1),
  };
}

const paymentArgs = {
  invoiceId: v.id("invoices"), amountCents: v.number(), paidAt: v.string(),
  withholdingCents: v.optional(v.number()), withholdingRate: v.optional(v.number()), withholdingBaseCents: v.optional(v.number()),
  method: v.optional(v.string()), reference: v.optional(v.string()), operationId: v.string(),
};
function fingerprint(args: Record<string, unknown>) {
  return JSON.stringify(Object.fromEntries(Object.entries(args).filter(([k,v]) => k !== "operationId" && v !== undefined).sort(([a],[b]) => a.localeCompare(b))));
}
function validateMethod(method?: string) {
  if (method === "manual_adjustment" || method === "recipient_confirmed") throw new ConvexError("Reserved payment method");
}
export const record = mutation({
  args: paymentArgs,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    operationKey(args.operationId);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) throw new ConvexError("Invoice not found or access denied");
    const requestFingerprint = fingerprint(args);
    if (args.operationId) {
      operationKey(args.operationId);
      const existing = await ctx.db.query("payments").withIndex("by_user_operation", q => q.eq("userId", user._id).eq("operationId", args.operationId)).unique();
      if (existing) {
        if (existing.requestFingerprint !== requestFingerprint) throw new ConvexError("Operation ID was already used for different payment details");
        return existing._id;
      }
    }
    assertIssuedUnpaid(invoice.status);
    validateMethod(args.method);
    const balance = balanceFor(invoice.totalCents, await invoicePayments(ctx, invoice._id));
    validateSettlement(args, balance.remainingCents);
    const { invoiceId: _invoiceId, ...fields } = args;
    return insertPayment(ctx, invoice, user._id, { ...fields, paidAt: paymentDate(args.paidAt), requestFingerprint });
  },
});

export const detail = query({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) throw new ConvexError("Invoice not found or access denied");
    const [payments, events] = await Promise.all([
      invoicePayments(ctx, invoice._id),
      ctx.db.query("invoiceEvents").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect(),
    ]);
    return { payments, events, balance: balanceFor(invoice.totalCents, payments) };
  },
});
export const listByInvoice = query({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) throw new ConvexError("Invoice not found or access denied");
    return invoicePayments(ctx, invoice._id);
  },
});

export const getRevenueAnalyticsComputed = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);

    // Only the 12 months this query actually reports on. Previously it collected
    // every payment AND every invoice the user had ever had, then discarded
    // anything outside the window.
    const today = new Date();
    const windowStart = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1)
    )
      .toISOString()
      .slice(0, 10);

    const receivedPayments = await ctx.db
      .query("payments")
      .withIndex("by_user_paidAt", (q) =>
        q.eq("userId", user._id).gte("paidAt", windowStart)
      )
      .collect();

    // Point reads for just the invoices these payments reference, rather than
    // loading the whole invoice table to build a lookup map.
    const receivedInvoiceMap = new Map<string, Doc<"invoices">>();
    for (const payment of receivedPayments) {
      if (receivedInvoiceMap.has(payment.invoiceId)) continue;
      const invoice = await ctx.db.get(payment.invoiceId);
      if (invoice) receivedInvoiceMap.set(payment.invoiceId, invoice);
    }

    const userCurrency = user.defaultCurrency || DEFAULT_CURRENCY;
    const reportingWarnings = new Set<string>();
    const receivedValues: Array<{ paidAt: string; amount: number }> = [];

    for (const payment of receivedPayments) {
      const invoice = receivedInvoiceMap.get(payment.invoiceId);
      // Orphaned payment (its invoice was deleted). invoices.remove now refuses
      // to delete an invoice that has payments, so this cannot recur.
      if (!invoice) continue;

      const amountUserCurrency = reportedCash(payment, invoice, userCurrency);
      if (amountUserCurrency === null) {
        reportingWarnings.add("Some historical payments have no saved exchange rate for this reporting currency; cash totals exclude those amounts.");
        continue;
      }
      if (payment.method === "manual_adjustment" || payment.method === "recipient_confirmed") {
        reportingWarnings.add("Legacy unverified payment declarations are excluded from cash totals.");
        continue;
      }
      receivedValues.push({ paidAt: payment.paidAt, amount: amountUserCurrency });
    }

    const received = analyticsSeries(today, receivedValues);
    const currentMonth = received.analytics[0];
    const previousMonth = received.analytics[1];
    const currentRevenue = currentMonth?.revenue ?? 0;
    const previousRevenue = previousMonth?.revenue ?? 0;
    const currentCount = currentMonth?.count ?? 0;
    const previousCount = previousMonth?.count ?? 0;
    const currentAvg = currentCount > 0 ? currentRevenue / currentCount : 0;
    const previousAvg = previousCount > 0 ? previousRevenue / previousCount : 0;
    const nextMonthForecast = received.forecastData[0]?.revenue ?? 0;
    const analyticsKpisByType = {
      kpi_month_revenue: {
        label: "Cash Received This Month",
        valueCents: currentRevenue,
        trend: formatTrend(currentRevenue, previousRevenue),
      },
      kpi_transactions: {
        label: "Payments Received",
        valueCount: currentCount,
        trend: formatTrend(currentCount, previousCount),
      },
      kpi_avg_transaction: {
        label: "Average Received",
        valueCents: currentAvg,
        trend: formatTrend(currentAvg, previousAvg),
      },
      kpi_forecast_next: {
        label: "Next Month Forecast",
        valueCents: nextMonthForecast,
        trend: formatTrend(nextMonthForecast, currentRevenue),
      },
    };
    return {
      currency: userCurrency,
      reportingWarnings: [...reportingWarnings],
      ...received,
      analyticsKpisByType,
    };
  },
});
