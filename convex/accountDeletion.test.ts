import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

async function fixture() {
  const t = convexTest(schema, {
    "./_generated/server.ts": () => import("./_generated/server"),
    "./users.ts": () => import("./users"),
    "./invoices.ts": () => import("./invoices"),
    "./recurring.ts": () => import("./recurring"),
  });
  const owner = t.withIdentity({ subject: "deletion-test", name: "Synthetic owner", email: "owner@example.test" });
  const user = await owner.mutation(api.users.ensure, {});
  const customerId = await t.run(ctx => ctx.db.insert("customers", { userId: user._id, name: "Retained customer" }));
  const businessId = await t.run(ctx => ctx.db.insert("businesses", { userId: user._id, name: "Retained business" }));
  return { t, owner, user, customerId, businessId };
}

test("same email with a new Clerk identity creates a fresh account, never restores retained records", async () => {
  const f = await fixture();
  await f.owner.mutation(api.users.softDelete, { confirmation: "delete my account" });
  const fresh = f.t.withIdentity({ subject: "replacement-clerk-id", name: "New signup", email: "owner@example.test" });
  const replacement = await fresh.mutation(api.users.ensure, {});
  expect(replacement._id).not.toBe(f.user._id);
  expect(replacement.deletedAt).toBeUndefined();
  await f.t.mutation(internal.users.deleteFromClerk, { clerkUserId: "deletion-test" });
  expect((await fresh.query(api.users.me, {}))?._id).toBe(replacement._id);
  expect((await f.t.run(ctx => ctx.db.get(f.customerId)))?.userId).toBe(f.user._id);
  expect(await fresh.query(api.invoices.list, {})).toEqual([]);
});

test("deletion requires the exact confirmation and a verified existing identity", async () => {
  const f = await fixture();
  for (const confirmation of ["", "delete", "DELETE MY ACCOUNT", "delete my account "]) {
    await expect(f.owner.mutation(api.users.softDelete, { confirmation })).rejects.toThrow();
  }
  await expect(f.t.mutation(api.users.softDelete, { confirmation: "delete my account" })).rejects.toThrow();
  expect((await f.t.run(ctx => ctx.db.get(f.user._id)))?.deletedAt).toBeUndefined();
});

test("soft deletion retains data, is idempotent, and blocks reads writes and reprovisioning", async () => {
  const f = await fixture();
  const invoiceId = await f.owner.mutation(api.invoices.create, { customerId: f.customerId, businessId: f.businessId, currency: "USD", lineItems: [{ description: "Retained service", quantity: 1, unitPriceCents: 1000 }] });
  const result = await f.owner.mutation(api.users.softDelete, { confirmation: "delete my account" });
  expect(result.deletedAt).toBeTruthy();
  expect(await f.owner.mutation(api.users.softDelete, { confirmation: "delete my account" })).toEqual(result);
  expect(await f.owner.query(api.users.me, {})).toBeNull();
  await expect(f.owner.query(api.invoices.list, {})).rejects.toThrow("ACCOUNT_DELETED");
  await expect(f.owner.mutation(api.users.updateSettings, { theme: "dark" })).rejects.toThrow("ACCOUNT_DELETED");
  await expect(f.owner.mutation(api.users.ensure, {})).rejects.toThrow("ACCOUNT_DELETED");
  expect(await f.t.run(ctx => ctx.db.get(f.customerId))).not.toBeNull();
  expect((await f.t.run(ctx => ctx.db.get(invoiceId)))?.totalCents).toBe(1000);
  expect((await f.t.run(ctx => ctx.db.query("users").collect()))).toHaveLength(1);
});

test("deletion is scoped to the caller and leaves other accounts usable", async () => {
  const f = await fixture();
  const other = f.t.withIdentity({ subject: "other-account", name: "Other synthetic owner", email: "other@example.test" });
  const otherUser = await other.mutation(api.users.ensure, {});
  await f.owner.mutation(api.users.softDelete, { confirmation: "delete my account" });
  expect((await other.query(api.users.me, {}))?._id).toBe(otherUser._id);
  await other.mutation(api.users.updateSettings, { theme: "dark" });
  expect((await other.query(api.users.me, {}))?.theme).toBe("dark");
});

test("Clerk profile and deletion webhooks cannot resurrect or hard-delete the tombstone", async () => {
  const f = await fixture();
  const deleted = await f.owner.mutation(api.users.softDelete, { confirmation: "delete my account" });
  await f.t.mutation(internal.users.upsertFromClerk, { clerkUserId: "deletion-test", name: "Late update", email: "late@example.test" });
  await f.t.mutation(internal.users.deleteFromClerk, { clerkUserId: "deletion-test" });
  const user = await f.t.run(ctx => ctx.db.get(f.user._id));
  expect(user?.deletedAt).toBe(deleted.deletedAt);
  expect(user?.name).toBe("Synthetic owner");
});

test("already queued recurring work cannot create invoices after account deletion", async () => {
  const f = await fixture();
  const { recurringId } = await f.owner.mutation(api.recurring.create, { customerId: f.customerId, businessId: f.businessId, currency: "USD", lineItems: [{ description: "Service", quantity: 1, unitPriceCents: 100 }], interval: "monthly", startDate: "2026-01-01", generateFirstImmediately: false });
  await f.owner.mutation(api.users.softDelete, { confirmation: "delete my account" });
  await expect(f.t.mutation(internal.recurring.generateOccurrence, { id: recurringId, expectedRunDate: "2026-01-01", cutoffDate: "2026-02-01" })).rejects.toThrow("ACCOUNT_DELETED");
  expect(await f.t.run(ctx => ctx.db.query("invoices").collect())).toHaveLength(0);
});
