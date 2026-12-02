import type { InvoiceTemplateProps } from "./index";
import { BillTo, Facts, Footer, Lines, Notes, Sender, ShipTo, Totals } from "./parts";

/**
 * Almost nothing on the page but the figure. The amount due is set large and
 * light at the top; everything else is small, grey and out of its way.
 */
export function MinimalTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--minimal">
      <header className="minimal-head">
        <span className="tpl-break">{view.hasSender && view.from.heading ? view.from.heading : "Invoice"}</span>
        <span className="tpl-break">Invoice {view.invoiceNumber}</span>
      </header>

      <section className="minimal-hero">
        <div>
          <p className="tpl-label">Amount due</p>
          <p className="minimal-hero__amount">{view.total}</p>
        </div>
        <Facts view={view} skipNumber />
      </section>

      <section className="tpl-parties minimal-parties">
        <div className="tpl-party">
          <p className="tpl-label">From</p>
          <Sender view={view} />
        </div>
        <BillTo view={view} label="To" />
        <ShipTo view={view} />
      </section>

      <Lines view={view} priceLabel="Price" />

      <section className="tpl-close invoice-tpl__keep">
        <Notes view={view} />
        <Totals view={view} totalLabel="Total" />
      </section>

      <Footer view={view} />
    </div>
  );
}
