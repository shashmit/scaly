import type { InvoiceTemplateProps } from "./index";

/** Whitespace, small caps, one hairline, a very large total. */
export function MinimalTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--minimal">
      <header className="minimal-head">
        <p className="minimal-number">{view.invoiceNumber}</p>
        <div className="minimal-dates">
          {view.issueDate && <p><span>Issued</span>{view.issueDate}</p>}
          {view.dueDate && <p><span>Due</span>{view.dueDate}</p>}
        </div>
      </header>

      <section className={`minimal-parties${view.shipTo ? " minimal-parties--three" : ""}`}>
        <div>
          <p className="minimal-label">From</p>
          {view.hasSender ? (
            <>
              <p className="minimal-strong">{view.from.heading}</p>
              {view.from.lines.map((line, i) => <p key={i} className="minimal-pre">{line}</p>)}
              {view.from.message && <p className="minimal-note minimal-pre">{view.from.message}</p>}
            </>
          ) : <p className="minimal-placeholder">Select a business</p>}
        </div>
        <div>
          <p className="minimal-label">To</p>
          {view.billTo ? (
            <>
              <p className="minimal-strong">{view.billTo.name}</p>
              {view.billTo.address && <p className="minimal-pre">{view.billTo.address}</p>}
              {view.billTo.email && <p>{view.billTo.email}</p>}
              {view.billTo.phone && <p>{view.billTo.phone}</p>}
              {view.billTo.message && <p className="minimal-note minimal-pre">{view.billTo.message}</p>}
            </>
          ) : <p className="minimal-placeholder">Select a customer</p>}
        </div>
        {view.shipTo && (
          <div>
            <p className="minimal-label">Ship</p>
            {view.shipTo.address ? <p className="minimal-pre">{view.shipTo.address}</p>
              : view.shipTo.sameAsBilling ? <p className="minimal-placeholder">Same as billing</p> : null}
            {view.shipTo.gstNumber && <p className="minimal-note">GST {view.shipTo.gstNumber}</p>}
          </div>
        )}
      </section>

      <table className="minimal-table">
        <thead>
          <tr><th>Item</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "minimal-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="minimal-totals">
        <div className="minimal-totals__small">
          <p><span>Subtotal</span>{view.subtotal}</p>
          <p><span>Tax</span>{view.tax}</p>
          {view.showDiscount && <p><span>Discount</span>-{view.discount}</p>}
        </div>
        <div className="minimal-totals__big">
          <p className="minimal-label">Total</p>
          <p className="minimal-total">{view.total}</p>
        </div>
      </section>

      {view.note && (
        <section className="minimal-notes">
          <p className="minimal-label">Notes</p>
          <p className="minimal-pre">{view.note}</p>
        </section>
      )}
    </div>
  );
}
