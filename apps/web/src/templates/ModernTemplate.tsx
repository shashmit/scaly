import type { InvoiceTemplateProps } from "./index";

/** Ink header band, cream type, filled table header. */
export function ModernTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--modern">
      <header className="modern-band">
        <div className="modern-band__from">
          {view.hasSender ? (
            <>
              <p className="modern-band__name">{view.from.heading}</p>
              {view.from.lines.map((line, i) => <p key={i} className="modern-band__line">{line}</p>)}
            </>
          ) : (
            <p className="modern-band__line modern-placeholder">Select a business</p>
          )}
        </div>
        <div className="modern-band__meta">
          <p className="modern-band__label">Invoice</p>
          <p className="modern-band__number">#{view.invoiceNumber}</p>
          <dl className="modern-band__dates">
            {view.issueDate && (<><dt>Issued</dt><dd>{view.issueDate}</dd></>)}
            {view.dueDate && (<><dt>Due</dt><dd>{view.dueDate}</dd></>)}
          </dl>
        </div>
      </header>

      <section className={`modern-parties${view.shipTo ? " modern-parties--two" : ""}`}>
        <div>
          <p className="modern-label">Bill to</p>
          {view.billTo ? (
            <>
              <p className="modern-strong">{view.billTo.name}</p>
              {view.billTo.address && <p className="modern-pre">{view.billTo.address}</p>}
              {view.billTo.email && <p>{view.billTo.email}</p>}
              {view.billTo.phone && <p>{view.billTo.phone}</p>}
              {view.billTo.message && <p className="modern-note modern-pre">{view.billTo.message}</p>}
            </>
          ) : (
            <p className="modern-placeholder">Select a customer</p>
          )}
        </div>
        {view.shipTo && (
          <div>
            <p className="modern-label">Ship to</p>
            {view.shipTo.address ? (
              <p className="modern-pre">{view.shipTo.address}</p>
            ) : view.shipTo.sameAsBilling ? (
              <p className="modern-placeholder">Same as billing address</p>
            ) : null}
            {view.shipTo.gstNumber && <p className="modern-note">GST: {view.shipTo.gstNumber}</p>}
          </div>
        )}
        {view.from.message && (
          <div className="modern-parties__wide">
            <p className="modern-note modern-pre">{view.from.message}</p>
          </div>
        )}
      </section>

      <table className="modern-table">
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Qty</th>
            <th className="num">Price</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "modern-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num modern-strong">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="modern-totals">
        <div className="modern-totals__row"><span>Subtotal</span><span>{view.subtotal}</span></div>
        <div className="modern-totals__row"><span>Tax</span><span>{view.tax}</span></div>
        {view.showDiscount && <div className="modern-totals__row"><span>Discount</span><span>-{view.discount}</span></div>}
        <div className="modern-totals__total"><span>Total due</span><span>{view.total}</span></div>
      </section>

      {view.note && (
        <section className="modern-notes">
          <p className="modern-label">Notes</p>
          <p className="modern-pre">{view.note}</p>
        </section>
      )}

      <footer className="modern-footer">Thank you for your business.</footer>
    </div>
  );
}
