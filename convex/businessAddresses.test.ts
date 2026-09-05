import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api } from "./_generated/api";

async function fixture() {
  const t = convexTest(schema, {
    "./_generated/server.ts": () => import("./_generated/server"),
    "./users.ts": () => import("./users"), "./businesses.ts": () => import("./businesses"),
    "./connections.ts": () => import("./connections"), "./invoices.ts": () => import("./invoices"),
  });
  const a = t.withIdentity({ subject: "address-a" });
  const b = t.withIdentity({ subject: "address-b" });
  await a.mutation(api.users.ensure, {}); await b.mutation(api.users.ensure, {});
  const aId = await a.mutation(api.businesses.create, { name: "Sender A", address: "Legacy billing" });
  const bId = await b.mutation(api.businesses.create, { name: "Sender B", billingAddress: "B billing", shippingAddress: "B warehouse" });
  const bRow = await b.query(api.businesses.get, { businessId: bId });
  const link = await a.mutation(api.connections.connect, { businessId: aId, code: bRow!.connectCode! });
  return { t, a, b, aId, bId, link, code: bRow!.connectCode! };
}

test("connections share both addresses and active updates leave issued invoice snapshots unchanged", async () => {
  const f = await fixture();
  const invoice = await f.a.mutation(api.invoices.create, { businessId: f.aId, customerId: f.link.customerId, currency: "USD", lineItems: [{ description: "Service", quantity: 1, unitPriceCents: 100 }] });
  await f.a.mutation(api.invoices.updateStatus, { invoiceId: invoice, status: "sent" });
  await f.b.mutation(api.businesses.update, { businessId: f.bId, billingAddress: "New billing", shippingSameAsBilling: true });
  const customer = await f.t.run(ctx => ctx.db.get(f.link.customerId));
  expect(customer?.billingAddress).toBe("New billing");
  expect(customer?.shippingAddress).toBe("New billing");
  const saved = await f.t.run(ctx => ctx.db.get(invoice));
  expect(saved?.customerAddress).toBe("B billing");
  expect(saved?.shippingAddress).toBe("B warehouse");
  expect(saved?.fromAddress).toBe("Legacy billing");
  expect((await f.a.query(api.businesses.get, { businessId: f.aId }))?.billingAddress).toBe("Legacy billing");
});

test("revoked connections keep their addresses until reconnection", async () => {
  const f = await fixture();
  await f.a.mutation(api.connections.revoke, { connectionId: f.link.connectionId });
  await f.b.mutation(api.businesses.update, { businessId: f.bId, billingAddress: "Changed", shippingAddress: "", shippingSameAsBilling: false });
  expect((await f.t.run(ctx => ctx.db.get(f.link.customerId)))?.billingAddress).toBe("B billing");
  await f.a.mutation(api.connections.connect, { businessId: f.aId, code: f.code });
  const customer = await f.t.run(ctx => ctx.db.get(f.link.customerId));
  expect(customer?.billingAddress).toBe("Changed"); expect(customer?.shippingAddress).toBe("");
});

test("Convex validates address lengths and ownership and preserves omitted address fields", async () => {
  const f = await fixture();
  await expect(f.a.mutation(api.businesses.update, { businessId: f.bId, billingAddress: "Hijack" })).rejects.toThrow();
  await expect(f.b.mutation(api.businesses.update, { businessId: f.bId, shippingAddress: "x".repeat(401) })).rejects.toThrow();
  await f.b.mutation(api.businesses.update, { businessId: f.bId, name: "Renamed" });
  const row = await f.b.query(api.businesses.get, { businessId: f.bId });
  expect(row?.billingAddress).toBe("B billing"); expect(row?.shippingAddress).toBe("B warehouse");
});
