import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";

/**
 * One-off data repairs. Every migration here defaults to a DRY RUN and reports
 * what it would change; pass `{ "apply": true }` to commit.
 *
 * Run with:
 *   bunx convex run migrations:<name>                  # dry run, changes nothing
 *   bunx convex run migrations:<name> '{"apply":true}' # commits
 */

/**
 * Deletes payment rows whose invoice no longer exists.
 *
 * Cause: invoices.remove did not cascade to payments, so deleting an invoice
 * left its payments behind. They are unreachable — listByInvoice can never
 * return them, and getRevenueAnalyticsComputed joins payments to invoices and
 * skips misses — but they are real financial rows that would corrupt any future
 * query that sums payments directly.
 *
 * invoices.remove now refuses to delete an invoice that has payments, so this
 * class of orphan cannot be created again.
 */
export const deleteOrphanedPayments = internalMutation({
  args: { apply: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const apply = args.apply ?? false;
    const payments = await ctx.db.query("payments").collect();

    const orphans: Array<{
      paymentId: string;
      invoiceId: string;
      amountCents: number;
      paidAt: string;
    }> = [];

    for (const payment of payments) {
      const invoice = await ctx.db.get(payment.invoiceId);
      if (invoice) continue;
      orphans.push({
        paymentId: payment._id,
        invoiceId: payment.invoiceId,
        amountCents: payment.amountCents,
        paidAt: payment.paidAt,
      });
      if (apply) await ctx.db.delete(payment._id);
    }

    const totalCents = orphans.reduce((sum, o) => sum + o.amountCents, 0);
    console.log(
      `deleteOrphanedPayments (${apply ? "APPLIED" : "DRY RUN"}): ` +
        `${orphans.length} of ${payments.length} payments orphaned, ${totalCents} cents total`
    );

    return {
      mode: apply ? "applied" : "dry-run",
      scanned: payments.length,
      orphanCount: orphans.length,
      orphanTotalCents: totalCents,
      orphans,
    };
  },
});

/**
 * Collapses the redundant invoice statuses.
 *
 * `invoices.status` has seven values where `sent` duplicates `due` and `unpaid`
 * overlaps `overdue`, which is why reads need an alias table (see STATUS_ALIASES
 * in invoices.ts) and why filtering was subtly wrong.
 *
 *   due    -> sent      (both mean "issued, awaiting payment")
 *   unpaid -> sent      (issued and not paid; markOverdue will move it to
 *                        overdue if its due date has passed)
 *
 * `draft`, `sent`, `paid`, `overdue` and `void` are left as the final set.
 *
 * STATUS: schema.ts has ALREADY been narrowed to the five-value union, which was
 * safe because the deployment held only `draft` and `paid` rows — verified
 * before the change. Convex validates a whole table against a new schema at push
 * time and REJECTS the push on mismatch, so narrowing cannot corrupt data; the
 * worst case is a failed deploy.
 *
 * This therefore exists as a fallback. If `convex deploy` is ever rejected
 * because legacy `due`/`unpaid` rows are present (for example on a different
 * deployment), the recovery is:
 *   1. temporarily restore `due` and `unpaid` to the union in schema.ts
 *   2. deploy
 *   3. bunx convex run migrations:collapseInvoiceStatuses '{"apply":true}'
 *   4. re-narrow the union and deploy again
 */
// Keys are LEGACY status values that schema.ts no longer permits, so this is
// deliberately typed as a plain string map rather than against the current
// union.
const STATUS_REMAP: Record<string, Doc<"invoices">["status"]> = {
  due: "sent",
  unpaid: "sent",
};

export const collapseInvoiceStatuses = internalMutation({
  args: { apply: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const apply = args.apply ?? false;
    const invoices = await ctx.db.query("invoices").collect();

    const counts: Record<string, number> = {};
    let changed = 0;

    for (const invoice of invoices) {
      counts[invoice.status] = (counts[invoice.status] ?? 0) + 1;
      const next = STATUS_REMAP[invoice.status];
      if (!next) continue;
      changed += 1;
      if (apply) await ctx.db.patch(invoice._id, { status: next });
    }

    console.log(
      `collapseInvoiceStatuses (${apply ? "APPLIED" : "DRY RUN"}): ` +
        `${changed} of ${invoices.length} invoices remapped. Before: ${JSON.stringify(counts)}`
    );

    return {
      mode: apply ? "applied" : "dry-run",
      scanned: invoices.length,
      wouldChange: changed,
      statusCountsBefore: counts,
      remainingAfter: apply ? 0 : changed,
    };
  },
});

/**
 * SPENT: migrateEmbeddedBusinesses + dropEmbeddedBusinessColumns ran on
 * 2026-07-29 against deployment grandiose-grouse-424. They copied each user's
 * embedded users.business* profile into the `businesses` table, pointed
 * users.defaultBusinessId at it, then cleared the old columns so they could be
 * removed from schema.ts. Deleted rather than kept: the columns they read no
 * longer exist in the schema, so the code cannot compile and cannot re-run.
 */

/**
 * Removes every row belonging to the named Clerk users, in dependency order.
 *
 * Written for tearing down the test accounts an end-to-end run creates. Deleting
 * a user in Clerk leaves its Convex rows behind — they are unreachable, because
 * every query derives the user from the token, but they still hold businesses,
 * invoices and payments that show up in any direct table read.
 *
 * Takes Clerk user ids, not Convex ids: after the Clerk account is gone the
 * Clerk id is the only handle left that a human can verify against the
 * dashboard. Refuses nothing and reports everything, so the dry run is the
 * review step.
 */
export const purgeUsersByClerkId = internalMutation({
  args: { clerkUserIds: v.array(v.string()), apply: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const apply = args.apply ?? false;
    const report: Array<Record<string, unknown>> = [];
    // Remembered so a row reachable two ways is only deleted once.
    const deleted = new Set<string>();

    for (const clerkUserId of args.clerkUserIds) {
      const user = await ctx.db
        .query("users")
        .withIndex("by_clerk_id", (q) => q.eq("clerkUserId", clerkUserId))
        .unique();
      if (!user) {
        report.push({ clerkUserId, found: false });
        continue;
      }

      const [invoices, customers, businesses, payments, recurring, counters, aiRuns] =
        await Promise.all([
          ctx.db.query("invoices").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
          ctx.db.query("customers").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
          ctx.db.query("businesses").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
          ctx.db.query("payments").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
          ctx.db.query("recurringInvoices").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
          ctx.db.query("invoiceCounters").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
          ctx.db.query("aiRuns").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
        ]);

      // Line items hang off invoices, so they are found through them.
      const lineItems = (
        await Promise.all(
          invoices.map((inv) =>
            ctx.db.query("invoiceLineItems").withIndex("by_invoice", (q) => q.eq("invoiceId", inv._id)).collect()
          )
        )
      ).flat();

      // Payments found through the invoice but held under another user id.
      const invoiceIds = new Set(invoices.map((i) => i._id));
      const strandedPayments = (
        await Promise.all(
          invoices.map((inv) =>
            ctx.db.query("payments").withIndex("by_invoice", (q) => q.eq("invoiceId", inv._id)).collect()
          )
        )
      )
        .flat()
        .filter((p) => p.userId !== user._id && invoiceIds.has(p.invoiceId));

      report.push({
        clerkUserId,
        found: true,
        name: user.name,
        email: user.email,
        counts: {
          invoices: invoices.length,
          lineItems: lineItems.length,
          customers: customers.length,
          businesses: businesses.length,
          payments: payments.length + strandedPayments.length,
          recurring: recurring.length,
          counters: counters.length,
          aiRuns: aiRuns.length,
        },
      });

      if (!apply) continue;

      // Children before parents, so nothing is momentarily orphaned.
      for (const row of [
        ...lineItems,
        ...payments,
        ...strandedPayments,
        ...recurring,
        ...invoices,
        ...customers,
        ...businesses,
        ...counters,
        ...aiRuns,
      ]) {
        if (deleted.has(row._id)) continue;
        deleted.add(row._id);
        await ctx.db.delete(row._id);
      }
      deleted.add(user._id);
      await ctx.db.delete(user._id);
    }

    console.log(`purgeUsersByClerkId (${apply ? "APPLIED" : "DRY RUN"}): ${JSON.stringify(report)}`);
    return { mode: apply ? "applied" : "dry-run", report };
  },
});
