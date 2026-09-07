import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { balanceFor } from "./finance";

export async function invoicePayments(ctx: Pick<QueryCtx, "db">, invoiceId: Id<"invoices">) {
  return ctx.db.query("payments").withIndex("by_invoice", q => q.eq("invoiceId", invoiceId)).collect();
}
/** Payment reports from recipients that this issuer has not yet confirmed or rejected. */
export async function pendingReportsFor(ctx: Pick<QueryCtx, "db">, userId: Id<"users">) {
  return ctx.db.query("paymentReports").withIndex("by_user_status", q => q.eq("userId", userId).eq("status", "pending")).collect();
}
export async function event(ctx: Pick<MutationCtx, "db">, invoice: Pick<Doc<"invoices">, "_id" | "userId">, actorId: Id<"users"> | undefined, kind: string, detail?: string) {
  await ctx.db.insert("invoiceEvents", { invoiceId: invoice._id, userId: invoice.userId, actorId, kind, detail, at: new Date().toISOString() });
}
export async function reportingSnapshot(ctx: Pick<QueryCtx, "db">, currency: string, reportingCurrency: string, amount: number) {
  if (currency === reportingCurrency) return { reportingCurrency, reportingAmountCents: amount, reportingRate: 1 };
  const rate = async (code: string) => code === "USD" ? 1 : (await ctx.db.query("rates").withIndex("by_currency", q => q.eq("currency", code)).unique())?.rate;
  const [source, target] = await Promise.all([rate(currency), rate(reportingCurrency)]);
  if (!source || !target || !Number.isFinite(source) || !Number.isFinite(target) || source <= 0 || target <= 0) return { reportingCurrency };
  const reportingRate = target / source;
  return { reportingCurrency, reportingAmountCents: Math.round(amount * reportingRate), reportingRate };
}
export function reportedCash(payment: Doc<"payments">, invoice: Doc<"invoices"> | undefined, reportingCurrency: string): number | null {
  // Legacy manual/recipient declarations were not verified received cash.
  if (payment.method === "manual_adjustment" || payment.method === "recipient_confirmed") return 0;
  if (payment.reportingCurrency === reportingCurrency && payment.reportingAmountCents !== undefined) return payment.reportingAmountCents;
  if ((payment.currency ?? invoice?.currency) === reportingCurrency) return payment.amountCents;
  return null;
}
export function paidCash(payment: Doc<"payments">, invoice: Doc<"invoices"> | undefined, reportingCurrency: string): number | null {
  if (payment.method === "manual_adjustment" || payment.method === "recipient_confirmed") return 0;
  if (payment.payerReportingCurrency === reportingCurrency && payment.payerReportingAmountCents !== undefined) return payment.payerReportingAmountCents;
  if ((payment.currency ?? invoice?.currency) === reportingCurrency) return payment.amountCents;
  return null;
}
export async function insertPayment(ctx: MutationCtx, invoice: Doc<"invoices">, actorId: Id<"users">, fields: { amountCents: number; withholdingCents?: number; withholdingRate?: number; withholdingBaseCents?: number; paidAt: string; method?: string; reference?: string; operationId?: string; requestFingerprint?: string; payerReportingCurrency?: string; payerReportingAmountCents?: number; payerReportingRate?: number }) {
  const owner = await ctx.db.get(invoice.userId);
  const snapshot = await reportingSnapshot(ctx, invoice.currency, owner?.defaultCurrency ?? "USD", fields.amountCents);
  let payerSnapshot: { reportingCurrency: string; reportingAmountCents?: number; reportingRate?: number } | undefined = fields.payerReportingCurrency
    ? { reportingCurrency: fields.payerReportingCurrency, reportingAmountCents: fields.payerReportingAmountCents, reportingRate: fields.payerReportingRate }
    : undefined;
  if (!payerSnapshot && invoice.sentToUserId) {
    const payer = await ctx.db.get(invoice.sentToUserId);
    payerSnapshot = await reportingSnapshot(ctx, invoice.currency, payer?.defaultCurrency ?? "USD", fields.amountCents);
  }
  const { payerReportingCurrency: _payerCurrency, payerReportingAmountCents: _payerAmount, payerReportingRate: _payerRate, ...paymentFields } = fields;
  const paymentId = await ctx.db.insert("payments", {
    ...paymentFields,
    userId: invoice.userId,
    payerId: invoice.sentToUserId,
    invoiceId: invoice._id,
    currency: invoice.currency,
    ...snapshot,
    ...(payerSnapshot && {
      payerReportingCurrency: payerSnapshot.reportingCurrency,
      payerReportingAmountCents: payerSnapshot.reportingAmountCents,
      payerReportingRate: payerSnapshot.reportingRate,
    }),
  });
  const balance = balanceFor(invoice.totalCents, await invoicePayments(ctx, invoice._id));
  if (balance.remainingCents === 0) await ctx.db.patch(invoice._id, { status: "paid" });
  await event(ctx, invoice, actorId, "payment_confirmed", `Cash ${fields.amountCents}; withholding ${fields.withholdingCents ?? 0} ${invoice.currency} cents`);
  if (balance.remainingCents === 0) await event(ctx, invoice, actorId, "paid");
  return paymentId;
}
