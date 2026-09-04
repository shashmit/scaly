type CustomerWithName = { name?: string | null };

/** Short prompts grounded in the account, not generic assistant examples. */
export function dashboardSuggestions({
  customers,
  hasOverdue,
}: {
  customers: CustomerWithName[];
  hasOverdue: boolean;
}): string[] {
  const customerName = customers.find((customer) => customer.name?.trim())?.name?.trim() || "Meridian Labs";

  return [
    `Bill ${customerName} 12 hours at $95`,
    hasOverdue ? "What’s overdue right now?" : "Which invoices are still outstanding?",
    "How did revenue do this month?",
  ];
}
