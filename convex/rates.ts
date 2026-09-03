import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Persists exchange rates fetched by actions/rates.ts:fetchRates.
 *
 * This module previously did not exist: the action called
 * `internal.rates.updateRates`, the cron ran daily, and every call failed. With
 * the `rates` table empty, getRate() returned 0 for every non-USD currency, so
 * those invoices contributed 0 to every dashboard total — and if the user's
 * default currency was not USD, the conversion multiplier itself was 0 and the
 * entire dashboard rendered as 0.00.
 *
 * Rate convention (matches the schema comment and getRate/toUSD in invoices.ts):
 * `rate` is units of CURRENCY per 1 USD, so USD amount = local amount / rate.
 */
export const updateRates = internalMutation({
  args: {
    base: v.string(),
    rates: v.record(v.string(), v.number()),
    date: v.string(),
  },
  handler: async (ctx, args) => {
    if (args.base !== "USD") {
      // Every consumer divides by `rate` to reach USD, so a non-USD base would
      // silently skew all reporting. Fail loudly instead.
      throw new Error(
        `updateRates expects USD-based rates, received base "${args.base}"`
      );
    }

    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    for (const [currency, rate] of Object.entries(args.rates)) {
      // A zero or negative rate would produce Infinity/negative conversions.
      if (!Number.isFinite(rate) || rate <= 0) {
        skipped += 1;
        continue;
      }

      const code = currency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) {
        skipped += 1;
        continue;
      }

      const existing = await ctx.db
        .query("rates")
        .withIndex("by_currency", (q) => q.eq("currency", code))
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, { rate, lastUpdated: args.date });
        updated += 1;
      } else {
        await ctx.db.insert("rates", {
          currency: code,
          rate,
          lastUpdated: args.date,
        });
        inserted += 1;
      }
    }

    console.log(
      `updateRates(${args.date}): ${inserted} inserted, ${updated} updated, ${skipped} skipped`
    );
    return { inserted, updated, skipped };
  },
});
