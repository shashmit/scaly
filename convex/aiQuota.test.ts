import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api } from "./_generated/api";

const modules = {
  "./_generated/server.ts": () => import("./_generated/server"),
  "./ai.ts": () => import("./ai"),
};

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => ({
    owner: await ctx.db.insert("users", { clerkUserId: "quota-owner", name: "Synthetic Owner", email: "owner@example.test" }),
    other: await ctx.db.insert("users", { clerkUserId: "quota-other", name: "Synthetic Other", email: "other@example.test" }),
  }));
  return { t, ids };
}

test("quota persists across separate client instances and isolates identities", async () => {
  const { t, ids } = await fixture();
  const first = t.withIdentity({ subject: "quota-owner" });
  const second = t.withIdentity({ subject: "quota-owner" });
  // A full persisted window models exhaustion independently of deployment's
  // configured cap, without loading any real environment values in tests.
  await t.run(ctx => ctx.db.insert("aiQuotas", { userId: ids.owner, windowStart: Date.now(), count: Number.MAX_SAFE_INTEGER }));
  for (const client of [first, second]) {
    const result = await client.mutation(api.ai.consumeQuota, {});
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
    expect(result.retryAfterSeconds).toBeLessThanOrEqual(60);
  }
  expect(await t.withIdentity({ subject: "quota-other" }).mutation(api.ai.consumeQuota, {})).toEqual({ allowed: true, retryAfterSeconds: 0 });
  const rows = await t.run(ctx => ctx.db.query("aiQuotas").collect());
  expect(rows.find(row => row.userId === ids.owner)?.count).toBe(Number.MAX_SAFE_INTEGER);
  expect(rows.find(row => row.userId === ids.other)?.count).toBe(1);
});

test("each accepted request persists its consumption and expired windows reset", async () => {
  const { t, ids } = await fixture();
  const first = t.withIdentity({ subject: "quota-owner" });
  expect((await first.mutation(api.ai.consumeQuota, {})).allowed).toBe(true);
  const saved = await t.run(ctx => ctx.db.query("aiQuotas").withIndex("by_user", q => q.eq("userId", ids.owner)).unique());
  expect(saved?.count).toBe(1);
  await t.run(ctx => ctx.db.patch(saved!._id, { windowStart: Date.now() - 60_001, count: Number.MAX_SAFE_INTEGER }));
  expect(await t.withIdentity({ subject: "quota-owner" }).mutation(api.ai.consumeQuota, {})).toEqual({ allowed: true, retryAfterSeconds: 0 });
  const reset = await t.run(ctx => ctx.db.get(saved!._id));
  expect(reset?.count).toBe(1);
  expect(reset?.windowStart).toBeGreaterThan(saved!.windowStart - 1000);
});

test("anonymous clients cannot consume quotas", async () => {
  const { t } = await fixture();
  await expect(t.mutation(api.ai.consumeQuota, {})).rejects.toThrow("Unauthenticated");
  expect(await t.run(ctx => ctx.db.query("aiQuotas").collect())).toHaveLength(0);
});
