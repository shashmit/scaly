"use node";

import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import CurrencyConverter from "currency-converter-lt";

/**
 * Fetches USD-based exchange rates and stores them. Internal on purpose: it is
 * run by the daily cron (convex/crons.ts) and was previously a public action,
 * so any unauthenticated caller could trigger the fetch and overwrite the
 * rates that every converted total is reported with.
 *
 * A failed fetch throws rather than returning `{ success: false }`, so the
 * cron run is recorded as failed in the Convex dashboard instead of looking
 * like a success with stale rates.
 */
export const fetchRates = internalAction({
  args: {},
  handler: async (ctx) => {
    const converter = new CurrencyConverter({ from: "USD" });
    const rates = await converter.rates();
    if (!rates || Object.keys(rates).length === 0) {
      throw new Error("Exchange rate fetch returned no rates; yesterday's rates stay in use.");
    }

    const date = new Date().toISOString().split("T")[0];
    await ctx.runMutation(internal.rates.updateRates, { base: "USD", rates, date });
    return { success: true, date, count: Object.keys(rates).length };
  },
});
