export type Observation = { text: string; proposal?: { currency: string; lineItems: Array<{ unitPriceCents: number; quantity: number; description: string }> } | null };

export function checkDraft(result: Observation, currency: string, quantity = 1): boolean {
  return result.proposal?.currency === currency && result.proposal.lineItems.length === 1
    && result.proposal.lineItems[0].unitPriceCents === 125000
    && result.proposal.lineItems[0].quantity === quantity;
}

export function checkClarification(result: Observation): boolean {
  return !result.proposal && /\?/.test(result.text)
    && /currency|dollars|USD|CAD|AUD/i.test(result.text);
}

export function checkAnalysis(result: Observation, currency: string): boolean {
  return !result.proposal && new RegExp(`\\bCurrency[^\\n]*\\b${currency}\\b`, "i").test(result.text)
    && /1[,.]?250/.test(result.text);
}

export class CallBudget {
  calls = 0;
  constructor(readonly limit = 24) {}
  reserve() {
    if (this.calls >= this.limit) throw new Error("Live evaluation request budget exhausted");
    this.calls++;
  }
}
