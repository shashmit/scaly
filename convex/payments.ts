import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { requireUser } from "./lib/auth";
import { assertIssuedUnpaid, balanceFor, operationKey, paymentDate, validateSettlement } from "./lib/finance";
import { event, invoicePayments, insertPayment, paidCash, pendingReportsFor, reportedCash, reportingSnapshot } from "./lib/ledger";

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

export const report = mutation({
  args: { ...paymentArgs, operationId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.sentToUserId !== user._id) throw new ConvexError("Invoice not found or access denied");
    operationKey(args.operationId);
    const requestFingerprint = fingerprint(args);
    const existing = await ctx.db.query("paymentReports").withIndex("by_reporter_operation", q => q.eq("reporterId", user._id).eq("operationId", args.operationId)).unique();
    if (existing) {
      if (existing.requestFingerprint !== requestFingerprint) throw new ConvexError("Operation ID was already used for different payment details");
      return existing._id;
    }
    assertIssuedUnpaid(invoice.status);
    validateMethod(args.method);
    const pending = await ctx.db.query("paymentReports").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect();
    if (pending.some(r => r.status === "pending")) throw new ConvexError("A payment report is already awaiting confirmation");
    validateSettlement(args, balanceFor(invoice.totalCents, await invoicePayments(ctx, invoice._id)).remainingCents);
    const payerSnapshot = await reportingSnapshot(ctx, invoice.currency, user.defaultCurrency ?? "USD", args.amountCents);
    const reportId = await ctx.db.insert("paymentReports", { ...args, paidAt: paymentDate(args.paidAt), userId: invoice.userId, reporterId: user._id, status: "pending", requestFingerprint, currency: invoice.currency, ...payerSnapshot });
    await event(ctx, invoice, user._id, "payment_reported", `Cash ${args.amountCents}; withholding ${args.withholdingCents ?? 0} ${invoice.currency} cents; awaiting issuer confirmation`);
    return reportId;
  },
});

export const confirmReport = mutation({
  args: { reportId: v.id("paymentReports"), operationId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    operationKey(args.operationId);
    const report = await ctx.db.get(args.reportId);
    if (!report || report.userId !== user._id) throw new ConvexError("Payment report not found or access denied");
    if (report.status === "confirmed") return report.paymentId;
    if (report.status !== "pending") throw new ConvexError("This payment report has been rejected");
    const invoice = await ctx.db.get(report.invoiceId);
    if (!invoice || invoice.userId !== user._id) throw new ConvexError("Invoice not found");
    assertIssuedUnpaid(invoice.status);
    validateSettlement(report, balanceFor(invoice.totalCents, await invoicePayments(ctx, invoice._id)).remainingCents);
    const paymentId = await insertPayment(ctx, invoice, user._id, {
      amountCents: report.amountCents, withholdingCents: report.withholdingCents,
      withholdingRate: report.withholdingRate, withholdingBaseCents: report.withholdingBaseCents,
      paidAt: report.paidAt, method: report.method, reference: report.reference,
      payerReportingCurrency: report.reportingCurrency,
      payerReportingAmountCents: report.reportingAmountCents,
      payerReportingRate: report.reportingRate,
    });
    await ctx.db.patch(report._id, { status: "confirmed", paymentId });
    return paymentId;
  },
});

export const rejectReport = mutation({
  args: { reportId: v.id("paymentReports"), operationId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    operationKey(args.operationId);
    const report = await ctx.db.get(args.reportId);
    if (!report || report.userId !== user._id) throw new ConvexError("Payment report not found or access denied");
    if (report.status === "rejected") return;
    if (report.status !== "pending") throw new ConvexError("Confirmed payments cannot be rejected");
    await ctx.db.patch(report._id, { status: "rejected" });
    const invoice = await ctx.db.get(report.invoiceId);
    if (invoice) await event(ctx, invoice, user._id, "payment_rejected");
  },
});

/**
 * Reports awaiting the signed-in issuer's confirmation, shaped for the Inbox:
 * who paid, which invoice, and how the cash and TDS split the settlement.
 */
export const pendingReportsForIssuer = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const reports = await pendingReportsFor(ctx, user._id);
    const rows = [];
    for (const report of reports) {
      const invoice = await ctx.db.get(report.invoiceId);
      if (!invoice) continue;
      const payerBusiness = invoice.sentToBusinessId ? await ctx.db.get(invoice.sentToBusinessId) : null;
      const reporter = payerBusiness ? null : await ctx.db.get(report.reporterId);
      rows.push({
        reportId: report._id, invoiceId: invoice._id, invoiceNumber: invoice.invoiceNumber, currency: invoice.currency,
        payerName: payerBusiness?.name ?? reporter?.name ?? invoice.customerName ?? "A connected business",
        totalCents: invoice.totalCents, amountCents: report.amountCents,
        withholdingCents: report.withholdingCents ?? 0, withholdingRate: report.withholdingRate,
        withholdingBaseCents: report.withholdingBaseCents, paidAt: report.paidAt, method: report.method, reference: report.reference,
        reportedAt: new Date(report._creationTime).toISOString(),
      });
    }
    return rows.sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
  },
});

export const detail = query({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || (invoice.userId !== user._id && invoice.sentToUserId !== user._id)) throw new ConvexError("Invoice not found or access denied");
    const [payments, reports, events] = await Promise.all([
      invoicePayments(ctx, invoice._id),
      ctx.db.query("paymentReports").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect(),
      ctx.db.query("invoiceEvents").withIndex("by_invoice", q => q.eq("invoiceId", invoice._id)).collect(),
    ]);
    return { payments, reports, events, balance: balanceFor(invoice.totalCents, payments) };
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

    const userCurrency = user.defaultCurrency || "USD";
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
    const outgoingPayments = await ctx.db
      .query("payments")
      .withIndex("by_payer_paidAt", (q) =>
        q.eq("payerId", user._id).gte("paidAt", windowStart)
      )
      .collect();
    const paidWarnings = new Set<string>();
    const paidValues: Array<{ paidAt: string; amount: number }> = [];
    for (const payment of outgoingPayments) {
      if (payment.method === "manual_adjustment" || payment.method === "recipient_confirmed") {
        paidWarnings.add("Legacy unverified payment declarations are excluded from cash totals.");
        continue;
      }
      const amount = paidCash(payment, undefined, userCurrency);
      if (amount === null) {
        paidWarnings.add("Some historical payments have no saved exchange rate for this reporting currency; cash totals exclude those amounts.");
        continue;
      }
      paidValues.push({ paidAt: payment.paidAt, amount });
    }
    const paid = analyticsSeries(today, paidValues);

    const currentMonth = received.analytics[0];
    const previousMonth = received.analytics[1];
    const currentRevenue = currentMonth?.revenue ?? 0;
    const previousRevenue = previousMonth?.revenue ?? 0;
    const currentCount = currentMonth?.count ?? 0;
    const previousCount = previousMonth?.count ?? 0;
    const currentAvg = currentCount > 0 ? currentRevenue / currentCount : 0;
    const previousAvg = previousCount > 0 ? previousRevenue / previousCount : 0;
    const nextMonthForecast = received.forecastData[0]?.revenue ?? 0;
    const paidCurrentMonth = paid.analytics[0];
    const paidPreviousMonth = paid.analytics[1];
    const paidCurrentAverage = paidCurrentMonth.count > 0 ? paidCurrentMonth.revenue / paidCurrentMonth.count : 0;
    const paidPreviousAverage = paidPreviousMonth.count > 0 ? paidPreviousMonth.revenue / paidPreviousMonth.count : 0;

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
    const paidKpisByType = {
      kpi_month_paid: {
        label: "Paid This Month",
        valueCents: paidCurrentMonth.revenue,
        trend: formatTrend(paidCurrentMonth.revenue, paidPreviousMonth.revenue),
      },
      kpi_payments_made: {
        label: "Payments Made",
        valueCount: paidCurrentMonth.count,
        trend: formatTrend(paidCurrentMonth.count, paidPreviousMonth.count),
      },
      kpi_avg_payment_made: {
        label: "Average Payment",
        valueCents: paidCurrentAverage,
        trend: formatTrend(paidCurrentAverage, paidPreviousAverage),
      },
    };

    return {
      currency: userCurrency,
      reportingWarnings: [...new Set([...reportingWarnings, ...paidWarnings])],
      ...received,
      analyticsKpisByType,
      paidKpisByType,
      received: { ...received, kpisByType: analyticsKpisByType, reportingWarnings: [...reportingWarnings] },
      paid: { ...paid, kpisByType: paidKpisByType, reportingWarnings: [...paidWarnings] },
    };
  },
});
