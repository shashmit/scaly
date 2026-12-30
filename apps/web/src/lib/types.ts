/**
 * The shapes the web app reads, derived from the Convex schema instead of
 * being typed `any` at each call site. A field renamed in convex/schema.ts
 * now fails the web typecheck rather than rendering `undefined`.
 *
 * Type-only imports: nothing from the backend is bundled by these.
 */
import type { Doc } from "../../../../convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../../convex/_generated/api";

export type User = Doc<"users">;
export type Business = Omit<Doc<"businesses">, "connectCode" | "connectCodeRotatedAt">;
export type Customer = Doc<"customers">;
export type InvoiceLineItem = Doc<"invoiceLineItems">;
export type RecurringSchedule = Doc<"recurringInvoices">;
export type Payment = Doc<"payments">;
export type InvoiceEvent = Doc<"invoiceEvents">;
export type InvoiceStatus = Doc<"invoices">["status"];

/** An invoice as lists show it: the stored row plus its status presentation. */
export type InvoiceRow = Doc<"invoices"> & { statusLabel: string; statusClass: string; remainingCents?: number };
/** An invoice opened on its own, with its line items. */
export type Invoice = InvoiceRow & { lineItems: InvoiceLineItem[] };

export type DashboardKpis = FunctionReturnType<typeof api.invoices.getDashboardKpis>;
export type RevenueAnalytics = FunctionReturnType<typeof api.payments.getRevenueAnalyticsComputed>;
export type BusinessList = FunctionReturnType<typeof api.businesses.list>;

/** One dashboard tile's figure: money, a count, or text, with its trend caption. */
export type Kpi = { label: string; trend: string; valueCents?: number; valueCount?: number; valueText?: string };
