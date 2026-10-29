import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { nextRecurringDate, shouldGenerateFirst } from "./lib/recurrence";

const modules = {
  "./_generated/server.ts": () => import("./_generated/server"),
  "./recurring.ts": () => import("./recurring"),
  "./invoices.ts": () => import("./invoices"),
};
async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert("users", { clerkUserId: "recurring-owner", name: "Example owner", email: "owner@example.test" });
    const otherId = await ctx.db.insert("users", { clerkUserId: "recurring-other", name: "Example other", email: "other@example.test" });
    const customerId = await ctx.db.insert("customers", { userId, name: "Example customer" });
    const otherCustomerId = await ctx.db.insert("customers", { userId: otherId, name: "Other customer" });
    const businessId = await ctx.db.insert("businesses", { userId, name: "Example sender" });
    return { userId, otherId, customerId, otherCustomerId, businessId };
  });
  const args = { customerId: ids.customerId, businessId: ids.businessId, currency: "USD", interval: "monthly" as const, startDate: "2024-01-31", generateFirstImmediately: false, taxCents: 20, discountCents: 10, template: "modern" as const, lineItems: [{ description: "Service", quantity: 1.5, unitPriceCents: 101 }] };
  return { t, ...ids, owner: t.withIdentity({ subject: "recurring-owner" }), other: t.withIdentity({ subject: "recurring-other" }), args };
}

test("monthly and yearly recurrences retain the original day after clamping", () => {
  expect(nextRecurringDate("2025-01-31", "monthly", 31)).toBe("2025-02-28");
  expect(nextRecurringDate("2025-02-28", "monthly", 31)).toBe("2025-03-31");
  expect(nextRecurringDate("2024-02-29", "yearly", 29)).toBe("2025-02-28");
  expect(nextRecurringDate("2027-02-28", "yearly", 29)).toBe("2028-02-29");
  expect(nextRecurringDate("2024-11-30", "quarterly", 31)).toBe("2025-02-28");
  expect(nextRecurringDate("2024-08-31", "biannually", 31)).toBe("2025-02-28");
  expect(nextRecurringDate("2025-12-29", "weekly")).toBe("2026-01-05");
  expect(() => nextRecurringDate("2025-02-30", "monthly")).toThrow();
});

test("UTC policy honors explicit false and never treats tomorrow as today", () => {
  expect(shouldGenerateFirst("2026-09-05", "2026-09-05", false)).toBe(false);
  expect(shouldGenerateFirst("2026-09-06", "2026-09-05")).toBe(false);
  expect(shouldGenerateFirst("2026-09-05", "2026-09-05")).toBe(true);
});

test("future and deferred schedules validate ownership, dates and calculations", async () => {
  const f = await fixture();
  await expect(f.owner.mutation(api.recurring.create, { ...f.args, customerId: f.otherCustomerId })).rejects.toThrow();
  await expect(f.owner.mutation(api.recurring.create, { ...f.args, startDate: "2026-02-30" })).rejects.toThrow();
  await expect(f.owner.mutation(api.recurring.create, { ...f.args, currency: "BAD" })).rejects.toThrow();
  await expect(f.owner.mutation(api.recurring.create, { ...f.args, taxCents: 0.2 })).rejects.toThrow();
  expect(await f.owner.query(api.recurring.list, {})).toHaveLength(0);
});

test("occurrence retries create one invoice and preserve taxes, discounts, sender and template", async () => {
  const f = await fixture();
  const created = await f.owner.mutation(api.recurring.create, f.args);
  expect(created.invoiceId).toBe(null);
  const workerArgs = { id: created.recurringId, expectedRunDate: "2024-01-31", cutoffDate: "2024-03-31" };
  const invoiceId = await f.t.mutation(internal.recurring.generateOccurrence, workerArgs);
  expect(await f.t.mutation(internal.recurring.generateOccurrence, workerArgs)).toBe(null);
  const result = await f.t.run(async ctx => ({ invoice: await ctx.db.get(invoiceId!), invoices: await ctx.db.query("invoices").collect(), schedule: await ctx.db.get(created.recurringId) }));
  expect(result.invoices).toHaveLength(1);
  expect(result.invoice).toMatchObject({ subtotalCents: 152, taxCents: 20, discountCents: 10, totalCents: 162, template: "modern", businessId: f.businessId, issueDate: "2024-01-31" });
  expect(result.schedule).toMatchObject({ nextRunDate: "2024-02-29", anchorDay: 31 });
  await f.t.mutation(internal.recurring.generateOccurrence, { ...workerArgs, expectedRunDate: "2024-02-29" });
  expect((await f.t.run(ctx => ctx.db.get(created.recurringId)))?.nextRunDate).toBe("2024-03-31");
});

test("a poison schedule rolls back fully and pauses without preventing a healthy occurrence", async () => {
  const f = await fixture();
  const bad = await f.owner.mutation(api.recurring.create, f.args);
  const good = await f.owner.mutation(api.recurring.create, f.args);
  // This fails after the creator allocates its invoice number, exercising rollback.
  await f.t.run(ctx => ctx.db.patch(bad.recurringId, { taxCents: -1 }));
  await f.t.action(internal.recurring.processOccurrence, { id: bad.recurringId, expectedRunDate: f.args.startDate, cutoffDate: "2024-02-01" });
  await f.t.action(internal.recurring.processOccurrence, { id: good.recurringId, expectedRunDate: f.args.startDate, cutoffDate: "2024-02-01" });
  const result = await f.t.run(async ctx => ({ bad: await ctx.db.get(bad.recurringId), good: await ctx.db.get(good.recurringId), invoices: await ctx.db.query("invoices").collect() }));
  expect(result.bad?.status).toBe("paused");
  expect(result.bad?.lastError).toBeTruthy();
  expect(result.bad?.nextRunDate).toBe(f.args.startDate);
  expect(result.good?.lastRunDate).toBe(f.args.startDate);
  expect(result.invoices).toHaveLength(1);
});

test("schedule edits enforce ownership and cannot regenerate an already issued date", async () => {
  const f = await fixture();
  const { recurringId } = await f.owner.mutation(api.recurring.create, { ...f.args, generateFirstImmediately: true });
  await expect(f.other.mutation(api.recurring.update, { id: recurringId, status: "paused" })).rejects.toThrow();
  await expect(f.owner.mutation(api.recurring.update, { id: recurringId, nextRunDate: "2024-01-31" })).rejects.toThrow();
  await expect(f.owner.mutation(api.recurring.update, { id: recurringId, nextRunDate: "2024-02-30" })).rejects.toThrow();
  await f.owner.mutation(api.recurring.update, { id: recurringId, nextRunDate: "2024-03-15" });
  await f.t.mutation(internal.recurring.recordFailure, { id: recurringId, expectedRunDate: "2024-02-29" });
  expect((await f.t.run(ctx => ctx.db.get(recurringId)))?.status).toBe("active");
});

test("25-row pagination reaches later schedules without repeating overdue catch-up occurrences", async () => {
  const f = await fixture();
  for (let i = 0; i < 27; i++) await f.owner.mutation(api.recurring.create, f.args);
  const first = await f.t.mutation(internal.recurring.processRecurring, { cutoffDate: "2024-12-31" });
  expect(first).toEqual({ queued: 25, more: true });
  // Let real zero-delay scheduler timers execute; no network or production services.
  let pending = true;
  for (let attempt = 0; pending && attempt < 100; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 5));
    await f.t.finishInProgressScheduledFunctions();
    pending = await f.t.run(async ctx => (await ctx.db.system.query("_scheduled_functions").collect()).some(job => job.state.kind === "pending" || job.state.kind === "inProgress"));
  }
  expect(pending).toBe(false);
  const result = await f.t.run(async ctx => ({ schedules: await ctx.db.query("recurringInvoices").collect(), invoices: await ctx.db.query("invoices").collect() }));
  expect(result.invoices).toHaveLength(27);
  expect(result.schedules.every(schedule => schedule.nextRunDate === "2024-02-29")).toBe(true);
});

test("a schedule's billing details can be edited, validated and kept to the owner", async () => {
  const f = await fixture();
  const { recurringId } = await f.owner.mutation(api.recurring.create, f.args);
  const lineItems = [{ description: "Retainer", quantity: 2, unitPriceCents: 5000 }];
  await f.owner.mutation(api.recurring.update, { id: recurringId, currency: "EUR", lineItems, taxCents: 100, discountCents: 0 });
  expect(await f.t.run(ctx => ctx.db.get(recurringId))).toMatchObject({ currency: "EUR", lineItems, taxCents: 100, discountCents: 0 });
  await expect(f.owner.mutation(api.recurring.update, { id: recurringId, currency: "BAD" })).rejects.toThrow();
  await expect(f.owner.mutation(api.recurring.update, { id: recurringId, lineItems: [] })).rejects.toThrow();
  await expect(f.owner.mutation(api.recurring.update, { id: recurringId, customerId: f.otherCustomerId })).rejects.toThrow();
  await expect(f.other.mutation(api.recurring.update, { id: recurringId, note: "hijack" })).rejects.toThrow();
});

test("generate now bills a future occurrence early and a due one on its date, never twice", async () => {
  const f = await fixture();
  const today = new Date().toISOString().slice(0, 10);
  const future = await f.owner.mutation(api.recurring.create, { ...f.args, startDate: "2999-01-15" });
  const early = await f.owner.mutation(api.recurring.generateNow, { id: future.recurringId });
  expect(early.issueDate).toBe(today);
  expect(await f.t.run(ctx => ctx.db.get(future.recurringId))).toMatchObject({ lastRunDate: today, nextRunDate: "2999-02-15" });
  await expect(f.owner.mutation(api.recurring.generateNow, { id: future.recurringId })).rejects.toThrow();

  const overdue = await f.owner.mutation(api.recurring.create, f.args);
  const caughtUp = await f.owner.mutation(api.recurring.generateNow, { id: overdue.recurringId });
  expect(caughtUp.issueDate).toBe(f.args.startDate);
  expect((await f.t.run(ctx => ctx.db.get(overdue.recurringId)))?.nextRunDate).toBe("2024-02-29");
  expect(await f.t.run(ctx => ctx.db.get(caughtUp.invoiceId))).toMatchObject({ status: "draft", totalCents: 162, issueDate: f.args.startDate });

  await expect(f.other.mutation(api.recurring.generateNow, { id: overdue.recurringId })).rejects.toThrow();
  await f.owner.mutation(api.recurring.update, { id: overdue.recurringId, status: "cancelled" });
  await expect(f.owner.mutation(api.recurring.generateNow, { id: overdue.recurringId })).rejects.toThrow();
});
