import type { InvoiceTemplateProps } from "./index";
import { BillTo, Footer, Lines, Notes, Sender, ShipTo } from "./parts";

/**
 * Loud on purpose: an oversized wordmark, one hot colour, and the amount due
 * in a block you cannot miss. For studios and anyone whose invoice should
 * look like their work.
 */
export function BoldTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--bold">
      <header className="bold-head">
        <h1>Invoice</h1>
        <div className="bold-head__meta">
          <p className="bold-head__number tpl-break">{view.invoiceNumber}</p>
          {view.issued && <p>Issued {view.issued}</p>}
        </div>
      </header>

      <section className="tpl-parties bold-parties">
        <div className="tpl-party">
          <p className="tpl-label">From</p>
          <Sender view={view} />
        </div>
        <BillTo view={view} />
        <ShipTo view={view} />
      </section>

      <Lines view={view} priceLabel="Price" />

      <section className="bold-due invoice-tpl__keep">
        <div className="bold-due__sum">
          <div><span>Subtotal</span><span>{view.subtotal}</span></div>
          {view.showTax && <div><span>Tax</span><span>{view.tax}</span></div>}
          {view.showDiscount && <div><span>Discount</span><span>−{view.discount}</span></div>}
        </div>
        <div className="bold-due__block">
          <span>Amount due{view.due ? ` · ${view.due}` : ""}</span>
          <strong>{view.total}</strong>
        </div>
      </section>

      <Notes view={view} />

      <Footer view={view} />
    </div>
  );
}
