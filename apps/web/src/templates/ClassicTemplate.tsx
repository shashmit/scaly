import type { InvoiceTemplateProps } from "./index";
import { BillTo, Facts, Footer, Lines, Notes, Sender, ShipTo, Totals } from "./parts";

/**
 * The default. A plain business document done carefully: the sender at the
 * top left, the word and number at the top right, one strip that answers
 * "how much, by when", then the parties, the lines and the sum.
 */
export function ClassicTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--classic">
      <header className="classic-head">
        <Sender view={view} className="classic-sender" />
        <div className="classic-title">
          <h1>Invoice</h1>
          <p className="tpl-break">{view.invoiceNumber}</p>
        </div>
      </header>

      <section className="classic-strip">
        <Facts view={view} skipNumber />
        <div className="classic-strip__due">
          <span>Amount due</span>
          <strong>{view.total}</strong>
        </div>
      </section>

      <section className="tpl-parties">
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
