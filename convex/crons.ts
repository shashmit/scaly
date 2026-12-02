import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "process-recurring-invoices",
  { hourUTC: 0, minuteUTC: 0 }, // Run at midnight UTC
  internal.recurring.processRecurring,
  {}
);

crons.daily(
  "fetch-exchange-rates",
  { hourUTC: 1, minuteUTC: 0 },
  internal.actions.rates.fetchRates
);

// Runs after recurring generation so freshly created invoices are evaluated in
// the same cycle.
crons.daily(
  "mark-overdue-invoices",
  { hourUTC: 2, minuteUTC: 0 },
  internal.invoices.markOverdue,
  {}
);

export default crons;
