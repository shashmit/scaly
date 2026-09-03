import type { InvoiceTemplateProps } from "./index";

/** Oversized wordmark, terracotta number and total, heavy weights. */
export function BoldTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--bold">
      <header className="bold-head">
        <p className="bold-wordmark">Invoice</p>
        <p className="bold-number">#{view.invoiceNumber}</p>
      </header>

      <section className="bold-meta">
        <div className={`bold-parties${view.shipTo ? " bold-parties--three" : ""}`}>
          <div>
            <p className="bold-label">From</p>
            {view.hasSender ? (
              <>
                <p className="bold-strong">{view.from.heading}</p>
                {view.from.lines.map((line, i) => <p key={i} className="bold-pre">{line}</p>)}
                {view.from.message && <p className="bold-note bold-pre">{view.from.message}</p>}
              </>
            ) : <p className="bold-placeholder">Select a business</p>}
          </div>
          <div>
            <p className="bold-label">Bill to</p>
            {view.billTo ? (
              <>
                <p className="bold-strong">{view.billTo.name}</p>
                {view.billTo.address && <p className="bold-pre">{view.billTo.address}</p>}
                {view.billTo.email && <p>{view.billTo.email}</p>}
                {view.billTo.phone && <p>{view.billTo.phone}</p>}
                {view.billTo.message && <p className="bold-note bold-pre">{view.billTo.message}</p>}
              </>
            ) : <p className="bold-placeholder">Select a customer</p>}
          </div>
          {view.shipTo && (
            <div>
              <p className="bold-label">Ship to</p>
              {view.shipTo.address ? <p className="bold-pre">{view.shipTo.address}</p>
                : view.shipTo.sameAsBilling ? <p className="bold-placeholder">Same as billing</p> : null}
              {view.shipTo.gstNumber && <p className="bold-note">GST: {view.shipTo.gstNumber}</p>}
            </div>
          )}
        </div>
        <div className="bold-dates">
          {view.issueDate && <p><span className="bold-label">Issued</span>{view.issueDate}</p>}
          {view.dueDate && <p><span className="bold-label">Due</span>{view.dueDate}</p>}
        </div>
      </section>

      <table className="bold-table">
        <thead>
          <tr><th>Description</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "bold-placeholder" : "bold-strong"}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num bold-strong">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="bold-totals">
        <div className="bold-totals__rows">
          <p><span>Subtotal</span><span>{view.subtotal}</span></p>
          <p><span>Tax</span><span>{view.tax}</span></p>
          {view.showDiscount && <p><span>Discount</span><span>-{view.discount}</span></p>}
        </div>
        <div className="bold-total">
          <p className="bold-total__label">Total due</p>
          <p className="bold-total__amount">{view.total}</p>
        </div>
      </section>

      {view.note && (
        <section className="bold-notes">
          <p className="bold-label">Notes</p>
          <p className="bold-pre">{view.note}</p>
        </section>
      )}
    </div>
  );
}
