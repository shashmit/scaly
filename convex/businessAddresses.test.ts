import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api } from "./_generated/api";

async function fixture() {
  const t = convexTest(schema, {
    "./_generated/server.ts": () => import("./_generated/server"),
    "./users.ts": () => import("./users"), "./businesses.ts": () => import("./businesses"),
    "./customers.ts": () => import("./customers"), "./invoices.ts": () => import("./invoices"),
  });
  const a = t.withIdentity({ subject: "address-a" });
  const b = t.withIdentity({ subject: "address-b" });
  await a.mutation(api.users.ensure, {}); await b.mutation(api.users.ensure, {});
  const aId = await a.mutation(api.businesses.create, { name: "Sender A", address: "Legacy billing" });
  const bId = await b.mutation(api.businesses.create, { name: "Sender B", billingAddress: "B billing", shippingAddress: "B warehouse" });
  return { t, a, b, aId, bId };
}

test("editing a business or customer leaves issued invoice snapshots unchanged", async () => {
  const f = await fixture();
  const customerId = await f.a.mutation(api.customers.create, { name: "Sender B", billingAddress: "B billing", shippingAddress: "B warehouse" });
  const invoice = await f.a.mutation(api.invoices.create, { businessId: f.aId, customerId, currency: "USD", lineItems: [{ description: "Service", quantity: 1, unitPriceCents: 100 }] });
  await f.a.mutation(api.invoices.updateStatus, { invoiceId: invoice, status: "sent" });
  await f.a.mutation(api.customers.update, { customerId, billingAddress: "New billing" });
  await f.a.mutation(api.businesses.update, { businessId: f.aId, billingAddress: "New sender" });
  const saved = await f.t.run(ctx => ctx.db.get(invoice));
  expect(saved?.customerAddress).toBe("B billing");
  expect(saved?.shippingAddress).toBe("B warehouse");
  expect(saved?.fromAddress).toBe("Legacy billing");
  expect((await f.a.query(api.businesses.get, { businessId: f.aId }))?.billingAddress).toBe("New sender");
});

test("Convex validates address lengths and ownership and preserves omitted address fields", async () => {
  const f = await fixture();
  await expect(f.a.mutation(api.businesses.update, { businessId: f.bId, billingAddress: "Hijack" })).rejects.toThrow();
  await expect(f.b.mutation(api.businesses.update, { businessId: f.bId, shippingAddress: "x".repeat(401) })).rejects.toThrow();
  await f.b.mutation(api.businesses.update, { businessId: f.bId, name: "Renamed" });
  const row = await f.b.query(api.businesses.get, { businessId: f.bId });
  expect(row?.billingAddress).toBe("B billing"); expect(row?.shippingAddress).toBe("B warehouse");
});
