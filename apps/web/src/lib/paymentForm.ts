/**
 * Splits a settlement into cash and TDS. With `deductTds` off (the payer's
 * toggle) the rate and base fields are ignored, so stale or blank TDS inputs
 * cannot block a plain payment.
 */
export function calculateSettlement(input: { grossCents: number; baseCents: number; rate: number; remainingCents: number; deductTds?: boolean }) {
  const { grossCents, remainingCents } = input;
  const deductTds = input.deductTds ?? true;
  const baseCents = deductTds ? input.baseCents : 0;
  const rate = deductTds ? input.rate : 0;
  if (![grossCents, remainingCents].every(Number.isSafeInteger) || grossCents <= 0 || grossCents > remainingCents) {
    throw new Error("Enter a positive settlement within the outstanding balance.");
  }
  if (!Number.isSafeInteger(baseCents) || baseCents < 0 || !Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new Error("Enter a TDS rate between 0 and 100% and a valid TDS base.");
  }
  const withholdingCents = withholdingAmount(baseCents, rate);
  if (withholdingCents > grossCents) throw new Error("TDS cannot exceed this settlement. Adjust the base or settlement amount.");
  return { amountCents: grossCents - withholdingCents, withholdingCents };
}

export function createOperationIdentity() {
  let previous: string | undefined;
  let id: string | undefined;
  return {
    forPayload(payload: string) {
      if (payload !== previous || !id) { previous = payload; id = crypto.randomUUID(); }
      return id;
    },
    succeeded() { previous = undefined; id = undefined; },
  };
}

export function allowedInvoiceTransitions(status: string): string[] {
  return ({ draft: ["sent", "void"], sent: ["overdue", "void"], overdue: ["void"] } as Record<string, string[]>)[status] ?? [];
}
import { withholdingAmount } from "../../../../convex/lib/finance";
