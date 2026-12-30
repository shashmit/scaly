import type { Id } from "../_generated/dataModel";
import type { GenericDatabaseWriter } from "convex/server";
import type { DataModel } from "../_generated/dataModel";

const DEFAULT_PREFIX = "INV-";
const PAD_TO = 4;

type WriterDb = GenericDatabaseWriter<DataModel>;

/**
 * Allocates the next sequential invoice number for a user.
 *
 * Replaces `INV-${Math.floor(Math.random() * 1000000)}`, which appeared in three
 * places independently, could collide, and produced non-sequential numbers that
 * most tax jurisdictions disallow.
 *
 * Safe to call concurrently: a Convex mutation is a serializable transaction, so
 * two simultaneous creates cannot read the same `lastNumber` and both commit —
 * one is retried against the updated row.
 *
 * Callable only from inside a mutation, so a number is never allocated for an
 * invoice that then fails to be created (which would leave gaps in the sequence).
 */
export async function nextInvoiceNumber(
  db: WriterDb,
  userId: Id<"users">
): Promise<string> {
  const counter = await db
    .query("invoiceCounters")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();

  if (!counter) {
    // First invoice for this user. Start above any number already in use so a
    // freshly created counter cannot re-issue an existing legacy number.
    const existing = await db
      .query("invoices")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const highest = existing.reduce((max, invoice) => {
      const digits = invoice.invoiceNumber.match(/(\d+)\s*$/);
      const value = digits ? Number(digits[1]) : 0;
      return Number.isSafeInteger(value) && value > max ? value : max;
    }, 0);

    const next = highest + 1;
    await db.insert("invoiceCounters", {
      userId,
      prefix: DEFAULT_PREFIX,
      lastNumber: next,
    });
    return format(DEFAULT_PREFIX, next);
  }

  // A number typed by hand does not move the counter, so the sequence can walk
  // into it later. Skip past anything already used rather than issue it twice.
  const prefix = counter.prefix || DEFAULT_PREFIX;
  let next = counter.lastNumber + 1;
  while (await isUsed(db, userId, format(prefix, next))) next += 1;
  await db.patch(counter._id, { lastNumber: next });
  return format(prefix, next);
}

async function isUsed(db: WriterDb, userId: Id<"users">, invoiceNumber: string): Promise<boolean> {
  const clash = await db
    .query("invoices")
    .withIndex("by_user_invoiceNumber", (q) => q.eq("userId", userId).eq("invoiceNumber", invoiceNumber))
    .first();
  return clash !== null;
}

function format(prefix: string, value: number): string {
  return `${prefix}${String(value).padStart(PAD_TO, "0")}`;
}
