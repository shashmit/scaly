import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

test("profile actions require an active authenticated account before accessing Clerk", async () => {
  const t = convexTest(schema, {
    "./_generated/server.ts": () => import("./_generated/server"),
    "./users.ts": () => import("./users"),
  });
  await expect(t.action(api.users.syncProfile, { firstName: "Anonymous" })).rejects.toThrow("Account unavailable");
  const owner = t.withIdentity({ subject: "deleted-profile" });
  await owner.mutation(api.users.ensure, {});
  await expect(owner.action(api.users.syncProfile, { image: { mimeType: "image/png", base64: "iVBORw0KGgo=" } } as any)).rejects.toThrow("Unexpected field");
  await owner.mutation(api.users.softDelete, { confirmation: "delete my account" });
  await expect(owner.action(api.users.syncProfile, { firstName: "Deleted" })).rejects.toThrow("Account unavailable");
});

test("Clerk profile sync retains image and names, ignores stale events and stale JWT claims", async () => {
  const t = convexTest(schema, {
    "./_generated/server.ts": () => import("./_generated/server"),
    "./users.ts": () => import("./users"),
  });
  const owner = t.withIdentity({ subject: "profile-owner", name: "Old name", email: "old@example.test" });
  await owner.mutation(api.users.ensure, {});
  await t.mutation(internal.users.upsertFromClerk, {
    clerkUserId: "profile-owner", name: "New Name", firstName: "New", lastName: "Name",
    email: "verified@example.test", imageUrl: "https://img.clerk.com/synthetic", profileUpdatedAt: 200,
  });
  await owner.mutation(api.users.ensure, {});
  await t.mutation(internal.users.upsertFromClerk, {
    clerkUserId: "profile-owner", name: "Stale", email: "stale@example.test", profileUpdatedAt: 100,
  });
  const user = await owner.query(api.users.me, {});
  expect(user?.name).toBe("New Name");
  expect(user?.email).toBe("verified@example.test");
  expect(user?.imageUrl).toBe("https://img.clerk.com/synthetic");
  expect(user?.firstName).toBe("New");
  await owner.mutation(api.users.softDelete, { confirmation: "delete my account" });
  await t.mutation(internal.users.upsertFromClerk, { clerkUserId: "profile-owner", name: "Resurrect", email: "verified@example.test", profileUpdatedAt: 300 });
  expect(await owner.query(api.users.me, {})).toBeNull();
});
