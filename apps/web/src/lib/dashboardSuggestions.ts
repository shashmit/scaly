/** Short prompts grounded in the account, not generic assistant examples. */
export function dashboardSuggestions({
  hasOverdue,
}: {
  hasOverdue: boolean;
}): string[] {
  return [
    hasOverdue ? "What’s overdue right now?" : "Which invoices are still outstanding?",
    "How did revenue do this month?",
  ];
}
