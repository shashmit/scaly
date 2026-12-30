import { useEffect, useState } from "react";
import { CURRENCIES } from "../lib/constants";
import { addDays } from "../lib/invoiceForm";
import { INVOICE_TEMPLATES, resolveTemplate, type InvoiceTemplateId } from "../templates";
import { demoAmounts, demoMoney, demoPrompt, demoView, type DemoDraft } from "./demo";

/**
 * An invoice the visitor can write without an account, drawn by the same
 * templates the app saves and exports.
 */
export function TryInvoice({ draft, onChange, onStart }: { draft: DemoDraft; onChange: (draft: DemoDraft) => void; onStart: () => void }) {
  const [templateId, setTemplateId] = useState<InvoiceTemplateId>("bold");
  // The page is prerendered, so today's date can only be filled in here.
  const [issueDate, setIssueDate] = useState("2026-12-30");
  useEffect(() => { setIssueDate(new Date().toLocaleDateString("en-CA")); }, []);

  const set = (field: keyof DemoDraft) => (event: { target: { value: string } }) => onChange({ ...draft, [field]: event.target.value });
  const Template = resolveTemplate(templateId).component;
  const total = demoMoney(demoAmounts(draft).totalCents, draft.currency);

  return (
    <section className="lh-try" id="try" aria-labelledby="lh-try-title">
      <div className="lh-wrap lh-try-grid">
        <div className="lh-try-copy">
          <h2 className="lh-h2" id="lh-try-title">Write one here</h2>
          <p className="lh-lede">Change the client, the work or the price. This is how it looks when you save it in Scaly. Nothing you type here is kept.</p>
          <div className="lh-form">
            <label className="lh-field lh-field--wide">Client
              <input value={draft.client} onChange={set("client")} maxLength={60} autoComplete="off" />
            </label>
            <label className="lh-field lh-field--wide">Work
              <input value={draft.work} onChange={set("work")} maxLength={80} autoComplete="off" />
            </label>
            <label className="lh-field">Price
              <input value={draft.amount} onChange={set("amount")} inputMode="decimal" maxLength={12} autoComplete="off" />
            </label>
            <label className="lh-field">Currency
              <select value={draft.currency} onChange={set("currency")}>
                {CURRENCIES.map(currency => <option key={currency.code} value={currency.code}>{currency.code}</option>)}
              </select>
            </label>
            <label className="lh-field">Tax %
              <input value={draft.taxRate} onChange={set("taxRate")} inputMode="decimal" maxLength={5} autoComplete="off" />
            </label>
          </div>
          <p className="lh-say">Or say it to the assistant, then check the draft it prepares:</p>
          <p className="lh-prompt">“{demoPrompt(draft)}”</p>
          <button type="button" className="lh-button lh-button--cream" onClick={onStart}>Create an account to save it</button>
        </div>

        <div className="lh-preview">
          <div className="lh-templates" role="group" aria-label="Invoice template">
            {INVOICE_TEMPLATES.map(template => (
              <button key={template.id} type="button" aria-pressed={template.id === templateId} onClick={() => setTemplateId(template.id)}>
                {template.name}
              </button>
            ))}
          </div>
          <div className="lh-paper" role="img" aria-label={`Invoice preview for ${draft.client.trim() || "your client"}, total ${total}, ${resolveTemplate(templateId).name} template`}>
            <Template view={demoView(draft, issueDate, addDays(issueDate, 30))} />
          </div>
        </div>
      </div>
    </section>
  );
}
