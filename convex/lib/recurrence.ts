import { ConvexError } from "convex/values";
import { dateOnly } from "./finance";

export type RecurrenceInterval = "weekly" | "monthly" | "quarterly" | "biannually" | "yearly";

export function addUtcDays(value: string, days: number): string {
  const date = new Date(`${dateOnly(value)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return dateOnly(date.toISOString().slice(0, 10));
}

/** Preserve the original day even after a short month clamps an occurrence. */
export function nextRecurringDate(value: string, interval: RecurrenceInterval, anchorDay = Number(value.slice(8, 10))): string {
  dateOnly(value);
  if (!Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31) throw new ConvexError("Invalid recurrence anchor day");
  if (interval === "weekly") return addUtcDays(value, 7);
  const months = { monthly: 1, quarterly: 3, biannually: 6, yearly: 12 }[interval];
  if (!months) throw new ConvexError("Invalid recurrence interval");
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1);
  last.setUTCDate(0);
  date.setUTCDate(Math.min(anchorDay, last.getUTCDate()));
  return dateOnly(date.toISOString().slice(0, 10));
}

export function shouldGenerateFirst(startDate: string, today: string, immediately?: boolean) {
  dateOnly(startDate);
  dateOnly(today);
  return immediately ?? startDate <= today;
}
