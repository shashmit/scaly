import type { InvoiceTemplateProps } from "./index";
import { BillTo, Facts, Footer, Lines, Notes, Sender, ShipTo, Totals } from "./parts";

/**
 * Warm parchment, ink-blue rules and a serif that carries the hierarchy. The
 * title sits behind a blue bar; the closing row pairs payment notes with the
 * summary.
 */
export function KamiTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--kami">
      <header className="kami-head">
        <div className="kami-title tpl-break">
          <h1>Invoice</h1>
          <p>{view.hasSender && view.from.heading ? view.from.heading : "Business document"}</p>
        </div>
        <Facts view={view} className="kami-facts" />
      </header>

      <section className="tpl-parties kami-parties">
        <div className="tpl-party">
          <p className="tpl-label">From</p>
          <Sender view={view} />
        </div>
        <BillTo view={view} />
        <ShipTo view={view} />
      </section>

      <Lines view={view} priceLabel="Rate" />

      <section className="tpl-close kami-close invoice-tpl__keep">
        <Notes view={view} label="Payment and notes" />
        <Totals view={view} totalLabel="Total due" />
      </section>

      <Footer view={view} />
    </div>
  );
}
