import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { classifyProbe } from "./qa/authProbe";

/** Deliberately opt-in: run only against a disposable QA deployment. */
async function main() {
  if (process.env.QA_ISOLATED !== "1" || !process.env.QA_CONVEX_URL || !process.env.QA_OWNER_TOKEN) {
    console.error("BLOCKED: configure QA_ISOLATED=1, QA_CONVEX_URL and QA_OWNER_TOKEN for a disposable QA deployment.");
    return 2;
  }
  const boundedFetch = Object.assign((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) }), { preconnect: fetch.preconnect });
  const owner = new ConvexHttpClient(process.env.QA_CONVEX_URL, { fetch: boundedFetch, logger: false });
  owner.setAuth(process.env.QA_OWNER_TOKEN);
  const anon = new ConvexHttpClient(process.env.QA_CONVEX_URL, { fetch: boundedFetch, logger: false });
  const cleanup = new Set<Id<"customers">>();
  let failed = false;
  try {
    if (!await owner.query(api.users.me, {})) throw new Error("QA identity unavailable");
    console.log("PASS connectivity and authenticated account");
    const name = `Scaly QA auth ${crypto.randomUUID()}`;
    const customerId = await owner.mutation(api.customers.create, { name });
    cleanup.add(customerId);
    if (!(await owner.query(api.customers.get, { customerId }))) throw new Error("Fixture unavailable");
    const probes: Array<[string, () => Promise<unknown>, boolean?]> = [
      ["invoices.list", () => anon.query(api.invoices.list, {})],
      ["invoices.listPaged", () => anon.query(api.invoices.listPaged, {})],
      ["invoices.getDashboardKpis", () => anon.query(api.invoices.getDashboardKpis, {})],
      ["customers.list", () => anon.query(api.customers.list, {})],
      ["customers.get", () => anon.query(api.customers.get, { customerId })],
      ["payments.getRevenueAnalyticsComputed", () => anon.query(api.payments.getRevenueAnalyticsComputed, {})],
      ["recurring.list", () => anon.query(api.recurring.list, {})],
      ["users.me", () => anon.query(api.users.me, {}), true],
      ["customers.update", () => anon.mutation(api.customers.update, { customerId, name })],
      ["customers.remove", () => anon.mutation(api.customers.remove, { customerId })],
    ];
    for (const [label, operation, allowNull] of probes) {
      const verdict = await classifyProbe(operation, allowNull);
      console.log(`${verdict.toUpperCase()} ${label}`);
      if (verdict !== "blocked") failed = true;
    }
  } catch {
    console.error("ERROR: connectivity, authentication, or fixture setup failed; verification incomplete.");
    failed = true;
  } finally {
    for (const customerId of cleanup) {
      try {
        if (await owner.query(api.customers.get, { customerId })) await owner.mutation(api.customers.remove, { customerId });
      } catch {
        console.error("ERROR: synthetic fixture cleanup failed; inspect disposable QA deployment.");
        failed = true;
      }
    }
  }
  console.log(failed ? "FAIL: anonymous access verification did not pass." : "PASS: selected anonymous read/update/delete probes blocked.");
  return failed ? 1 : 0;
}

if (import.meta.main) {
  try { process.exitCode = await main(); }
  catch {
    console.error("ERROR: invalid QA configuration or unexpected probe failure; verification incomplete.");
    process.exitCode = 1;
  }
}
