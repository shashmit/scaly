import { expect, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { assertWithinRateLimit } from "./limits";

test("API awaits persisted quota consumption with no caller-supplied user or cap", async () => {
  const calls: unknown[] = [];
  await assertWithinRateLimit({ mutation: async (name: any, args: any) => {
    calls.push([getFunctionName(name), args]);
    return { allowed: true, retryAfterSeconds: 0 };
  } } as any);
  expect(calls).toEqual([["ai:consumeQuota", {}]]);
});

test("API returns HTTP 429 and retry timing for exhausted persistent quota", async () => {
  await expect(assertWithinRateLimit({ mutation: async () => ({ allowed: false, retryAfterSeconds: 31 }) } as any))
    .rejects.toMatchObject({ statusCode: 429, details: { retryAfterSeconds: 31 } });
});

test("quota storage failures fail closed instead of allowing a paid request", async () => {
  await expect(assertWithinRateLimit({ mutation: async () => { throw new Error("Synthetic unavailable backend"); } } as any))
    .rejects.toThrow("Synthetic unavailable backend");
});
