import type { InvoiceTemplateProps } from "./index";

/** Centered serif header, double rules, cream paper, italic notes. */
export function EditorialTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--editorial">
      <header className="editorial-head">
        {view.hasSender ? (
          <>
            <h1 className="editorial-name">{view.from.heading}</h1>
            <p className="editorial-contact">{view.from.lines.join("  ·  ")}</p>
          </>
        ) : (
          <h1 className="editorial-name editorial-placeholder">Your business</h1>
        )}
      </header>

      <div className="editorial-rule" />

      <section className="editorial-meta">
        <p><span className="editorial-label">Invoice</span>{view.invoiceNumber}</p>
        {view.issueDate && <p><span className="editorial-label">Issued</span>{view.issueDate}</p>}
        {view.dueDate && <p><span className="editorial-label">Due</span>{view.dueDate}</p>}
      </section>

      <section className={`editorial-parties${view.shipTo ? " editorial-parties--two" : ""}`}>
        <div>
          <p className="editorial-label">Billed to</p>
          {view.billTo ? (
            <>
              <p className="editorial-strong">{view.billTo.name}</p>
              {view.billTo.address && <p className="editorial-pre">{view.billTo.address}</p>}
              {view.billTo.email && <p>{view.billTo.email}</p>}
              {view.billTo.phone && <p>{view.billTo.phone}</p>}
              {view.billTo.message && <p className="editorial-note editorial-pre">{view.billTo.message}</p>}
            </>
          ) : <p className="editorial-placeholder">Select a customer</p>}
        </div>
        {view.shipTo && (
          <div>
            <p className="editorial-label">Shipped to</p>
            {view.shipTo.address ? <p className="editorial-pre">{view.shipTo.address}</p>
              : view.shipTo.sameAsBilling ? <p className="editorial-placeholder">Same as billing address</p> : null}
            {view.shipTo.gstNumber && <p className="editorial-note">GST: {view.shipTo.gstNumber}</p>}
          </div>
        )}
      </section>

      <table className="editorial-table">
        <thead>
          <tr><th>Description</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "editorial-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="editorial-totals">
        <p><span>Subtotal</span><span>{view.subtotal}</span></p>
        <p><span>Tax</span><span>{view.tax}</span></p>
        {view.showDiscount && <p><span>Discount</span><span>-{view.discount}</span></p>}
        <div className="editorial-rule editorial-rule--tight" />
        <p className="editorial-total"><span>Total</span><span>{view.total}</span></p>
      </section>

      {(view.note || view.from.message) && (
        <section className="editorial-notes">
          {view.note && <p className="editorial-pre">{view.note}</p>}
          {view.from.message && <p className="editorial-pre editorial-note">{view.from.message}</p>}
        </section>
      )}

      <footer className="editorial-footer">With thanks</footer>
    </div>
  );
}
