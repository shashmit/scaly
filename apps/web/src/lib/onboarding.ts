/**
 * Which setup steps a signed-in account still needs before the assistant can
 * create an invoice end to end.
 *
 * An invoice has two sides. convex/businesses.ts:resolveBusiness throws when
 * the account has no unarchived sender business, and the chat can only bill a
 * customer it can match or create. Asking for both up front means the AI never
 * fails a fresh account for a reason the user could not see.
 *
 * The business step applies to every account, old or new: senders moved into
 * the `businesses` table (see convex/migrations.ts) and an account without one
 * cannot invoice at all. The customer step only applies to accounts that have
 * never issued an invoice, so a user who later deletes every customer is not
 * forced back through the wizard. It can also be skipped; the skip is stored on
 * the user record so it holds across reloads and devices.
 */
export type OnboardingStep = "business" | "customer";

export function onboardingStepsNeeded(input: {
  businesses: Array<{ archived?: boolean }>;
  customers: unknown[];
  invoices: unknown[];
  user?: { onboardingCustomerSkipped?: boolean } | null;
}): OnboardingStep[] {
  const steps: OnboardingStep[] = [];
  if (!input.businesses.some((b) => !b.archived)) steps.push("business");
  const skipped = input.user?.onboardingCustomerSkipped === true;
  if (!skipped && input.invoices.length === 0 && input.customers.length === 0) {
    steps.push("customer");
  }
  return steps;
}
