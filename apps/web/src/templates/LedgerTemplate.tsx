import type { InvoiceTemplateProps } from "./index";
import { BillTo, Facts, Footer, Lines, Notes, Sender, ShipTo, Totals } from "./parts";

/**
 * A ruled form, the kind accounts departments file. Everything sits in a
 * cell, lines are numbered and tight, so a long list still fits a page.
 */
export function LedgerTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--ledger">
      <header className="ledger-head">
        <div className="ledger-cell">
          <p className="tpl-label">From</p>
          <Sender view={view} />
        </div>
        <div className="ledger-cell ledger-head__title">
          <h1>Invoice</h1>
          <Facts view={view} />
        </div>
      </header>

      <section className="ledger-parties">
        <BillTo view={view} className="ledger-cell" />
        {view.shipTo ? <ShipTo view={view} className="ledger-cell" /> : (
          <div className="ledger-cell ledger-due">
            <p className="tpl-label">Amount due</p>
            <p className="ledger-due__figure">{view.total}</p>
          </div>
        )}
      </section>

      <Lines view={view} numbered />

      <section className="ledger-close invoice-tpl__keep">
        <Notes view={view} className="ledger-cell" />
        <Totals view={view} />
      </section>

      <Footer view={view} />
    </div>
  );
}
