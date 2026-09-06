import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "../../convex/schema";
import { api } from "../../convex/_generated/api";
import { classifyProbe } from "./authProbe";

test("real Convex customer mutations deny anonymous and cross-account access to disposable fixtures", async () => {
  const backend = convexTest(schema, {
    "./_generated/server.ts": () => import("../../convex/_generated/server"),
    "./customers.ts": () => import("../../convex/customers"),
  });
  await backend.run(async ctx => {
    for (const subject of ["qa-owner", "qa-other"])
      await ctx.db.insert("users", { clerkUserId: subject, name: "Synthetic QA", email: `${subject}@example.test` });
  });
  const owner = backend.withIdentity({ subject: "qa-owner" });
  const other = backend.withIdentity({ subject: "qa-other" });
  const customerId = await owner.mutation(api.customers.create, { name: "Synthetic QA customer" });
  for (const operation of [
    () => backend.query(api.customers.list, {}),
    () => backend.query(api.customers.get, { customerId }),
    () => backend.mutation(api.customers.create, { name: "Synthetic unauthorized customer" }),
    () => backend.mutation(api.customers.update, { customerId, name: "Synthetic unauthorized change" }),
    () => backend.mutation(api.customers.remove, { customerId }),
  ]) expect(await classifyProbe(operation)).toBe("blocked");
  expect(await other.query(api.customers.get, { customerId })).toBeNull();
  await expect(other.mutation(api.customers.update, { customerId, name: "Synthetic unauthorized change" })).rejects.toThrow("access denied");
  await expect(other.mutation(api.customers.remove, { customerId })).rejects.toThrow("access denied");
  expect((await owner.query(api.customers.list, {})).map(c => c.name)).toEqual(["Synthetic QA customer"]);
});
