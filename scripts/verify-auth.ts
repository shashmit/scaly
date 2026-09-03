/**
 * Access-control regression check.
 *
 * Asserts that an anonymous caller — one holding nothing but the deployment URL,
 * which ships in the browser bundle as VITE_CONVEX_URL — cannot read or write
 * user data.
 *
 * Before the auth refactor every one of these calls returned live data: full
 * financial totals, customer PII, every invoice, and revenue history, for any
 * user id the caller could name. Run this after deploying, and any time the
 * Convex functions change.
 *
 *   CONVEX_URL=<url> bun run scripts/verify-auth.ts
 *
 * Exits non-zero if anything is reachable.
 */
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

const url = process.env.CONVEX_URL;
if (!url) {
  console.error("CONVEX_URL is required");
  process.exit(2);
}

// No token is ever set on this client.
const anon = new ConvexHttpClient(url);

// Any id an attacker might scrape from a URL, log line, or shared document.
const someUserId = (process.env.PROBE_USER_ID ?? "k17286pe44tsg0qsbq3cmp7prs80wegc") as any;
const someCustomerId = (process.env.PROBE_CUSTOMER_ID ?? "j97684eyv22tbx2jfft2fna8kn81mdej") as any;

let reachable = 0;
let blocked = 0;

async function mustBeBlocked(name: string, fn: () => Promise<any>) {
  try {
    const result = await fn();
    // A query that returns null/empty for an unauthenticated caller is fine;
    // returning data is not.
    const isEmpty =
      result === null ||
      result === undefined ||
      (Array.isArray(result) && result.length === 0);
    if (isEmpty) {
      blocked++;
      console.log(`  blocked    ${name} (returned empty)`);
    } else {
      reachable++;
      console.log(
        `  REACHABLE  ${name}\n             -> ${JSON.stringify(result).slice(0, 140)}`
      );
    }
  } catch (err: any) {
    blocked++;
    const msg = String(err?.message ?? err).split("\n")[0];
    console.log(`  blocked    ${name} (${msg.slice(0, 90)})`);
  }
}

console.log(`Anonymous probe against ${url}\n`);

// Reads
await mustBeBlocked("invoices.getDashboardKpis", () =>
  anon.query(api.invoices.getDashboardKpis, {})
);
await mustBeBlocked("invoices.list", () => anon.query(api.invoices.list, {}));
await mustBeBlocked("invoices.listPaged", () =>
  anon.query(api.invoices.listPaged, {})
);
await mustBeBlocked("customers.list", () => anon.query(api.customers.list, {}));
await mustBeBlocked("customers.get", () =>
  anon.query(api.customers.get, { customerId: someCustomerId })
);
await mustBeBlocked("payments.getRevenueAnalyticsComputed", () =>
  anon.query(api.payments.getRevenueAnalyticsComputed, {})
);
await mustBeBlocked("recurring.list", () => anon.query(api.recurring.list, {}));
await mustBeBlocked("users.me", () => anon.query(api.users.me, {}));

// Writes
await mustBeBlocked("users.ensure (provisioning)", () =>
  anon.mutation(api.users.ensure, {})
);
await mustBeBlocked("users.updateSettings", () =>
  anon.mutation(api.users.updateSettings, { theme: "dark" })
);
await mustBeBlocked("customers.create", () =>
  anon.mutation(api.customers.create, { name: "probe-should-not-exist" })
);
await mustBeBlocked("customers.remove", () =>
  anon.mutation(api.customers.remove, { customerId: someCustomerId })
);

console.log(
  `\n${blocked} blocked, ${reachable} reachable` +
    (reachable === 0
      ? "\nPASS: no user data is reachable without a verified identity."
      : "\nFAIL: the access-control hole is open.")
);

// Suppress unused-var noise for the sample id when it is not needed.
void someUserId;

process.exit(reachable === 0 ? 0 : 1);
