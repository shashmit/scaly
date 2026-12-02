import type { InvoiceTemplateProps } from "./index";
import { BillTo, Footer, Lines, Notes, Sender, ShipTo, Totals } from "./parts";

/**
 * An ink band across the top carrying the number and the amount due, the
 * parties in a row beneath it, and a filled total. Reads as a company's
 * document rather than a person's.
 */
export function ModernTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--modern">
      <header className="modern-band">
        <div>
          <p className="modern-band__kicker">Invoice</p>
          <h1 className="tpl-break">{view.invoiceNumber}</h1>
          <p className="modern-band__from tpl-break">
            {[view.issued && `Issued ${view.issued}`, view.terms].filter(Boolean).join("  ·  ")}
          </p>
        </div>
        <div className="modern-band__due">
          <span>Amount due</span>
          <strong>{view.total}</strong>
          {view.due && <span>by {view.due}</span>}
        </div>
      </header>

      <section className="modern-strip">
        <div className="tpl-party">
          <p className="tpl-label">From</p>
          <Sender view={view} />
        </div>
        <BillTo view={view} />
        <ShipTo view={view} />
      </section>

      <Lines view={view} />

      <section className="tpl-close invoice-tpl__keep">
        <Notes view={view} />
        <Totals view={view} />
      </section>

      <Footer view={view} />
    </div>
  );
}
