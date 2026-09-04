import type { InvoiceTemplateProps } from "./index";

export function KamiTemplate({ view }: InvoiceTemplateProps) {
  const hasNotes = Boolean(view.note || view.from.message);

  return (
    <div className="invoice-tpl invoice-tpl--kami">
      <header className="kami-head">
        <div className="kami-title-block kami-breakable">
          <p className="kami-eyebrow">Invoice</p>
          <h1 className="kami-title">Invoice</h1>
          <p className="kami-subtitle">
            {view.hasSender ? view.from.heading : "Business document"}
          </p>
        </div>
        <div className="kami-meta kami-breakable">
          <p className="kami-meta__number">{view.invoiceNumber}</p>
          {view.issueDate && <p>Issued {view.issueDate}</p>}
          {view.dueDate && <p>Due {view.dueDate}</p>}
        </div>
      </header>

      <section className="kami-metrics" aria-label="Invoice summary">
        <div className="kami-metric">
          <p className="kami-metric__value">{view.total}</p>
          <p className="kami-metric__label">total due</p>
        </div>
        <div className="kami-metric">
          <p className="kami-metric__value">{view.lines.length}</p>
          <p className="kami-metric__label">line {view.lines.length === 1 ? "item" : "items"}</p>
        </div>
        <div className="kami-metric">
          <p className="kami-metric__value">{view.subtotal}</p>
          <p className="kami-metric__label">subtotal</p>
        </div>
        <div className="kami-metric">
          <p className="kami-metric__value">{view.tax}</p>
          <p className="kami-metric__label">tax</p>
        </div>
      </section>

      <section className={`kami-parties${view.shipTo ? " kami-parties--shipping" : ""}`}>
        <div className="kami-breakable">
          <h2 className="kami-section-title">From</h2>
          {view.hasSender ? (
            <>
              <p className="kami-party-name">{view.from.heading}</p>
              {view.from.lines.map((line, index) => (
                <p key={index} className="kami-pre">{line}</p>
              ))}
            </>
          ) : (
            <p className="kami-placeholder">Select a business</p>
          )}
        </div>

        <div className="kami-breakable">
          <h2 className="kami-section-title">Bill to</h2>
          {view.billTo ? (
            <>
              <p className="kami-party-name">{view.billTo.name}</p>
              {view.billTo.address && <p className="kami-pre">{view.billTo.address}</p>}
              {view.billTo.email && <p>{view.billTo.email}</p>}
              {view.billTo.phone && <p>{view.billTo.phone}</p>}
              {view.billTo.message && <p className="kami-party-note kami-pre">{view.billTo.message}</p>}
            </>
          ) : (
            <p className="kami-placeholder">Select a customer</p>
          )}
        </div>

        {view.shipTo && (
          <div className="kami-breakable">
            <h2 className="kami-section-title">Ship to</h2>
            {view.shipTo.address ? (
              <p className="kami-pre">{view.shipTo.address}</p>
            ) : view.shipTo.sameAsBilling ? (
              <p className="kami-placeholder">Same as billing address</p>
            ) : null}
            {view.shipTo.gstNumber && <p className="kami-party-note">GST: {view.shipTo.gstNumber}</p>}
          </div>
        )}
      </section>

      <section className="kami-services">
        <h2 className="kami-section-title">
          Services
          {(view.issueDate || view.dueDate) && (
            <span className="kami-section-title__sub">
              {view.issueDate}{view.issueDate && view.dueDate ? " to " : ""}{view.dueDate}
            </span>
          )}
        </h2>
        <table className="kami-table">
          <thead>
            <tr>
              <th>Description</th>
              <th className="num">Qty</th>
              <th className="num">Rate</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {view.lines.map((line, index) => (
              <tr key={index} className="invoice-tpl__row">
                <td className={`kami-breakable${line.isPlaceholder ? " kami-placeholder" : ""}`}>
                  {line.description}
                </td>
                <td className="num">{line.quantity}</td>
                <td className="num">{line.unitPrice}</td>
                <td className="num">{line.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`kami-bottom invoice-tpl__keep${hasNotes ? "" : " kami-bottom--summary-only"}`}>
        {hasNotes && (
          <div className="kami-payment kami-breakable">
            <h2 className="kami-section-title">Payment &amp; notes</h2>
            {view.note && <p className="kami-pre">{view.note}</p>}
            {view.from.message && <p className="kami-payment__sender kami-pre">{view.from.message}</p>}
          </div>
        )}

        <div className="kami-summary">
          <h2 className="kami-section-title">Summary</h2>
          <div className="kami-summary__row"><span>Subtotal</span><span>{view.subtotal}</span></div>
          <div className="kami-summary__row"><span>Tax</span><span>{view.tax}</span></div>
          {view.showDiscount && (
            <div className="kami-summary__row"><span>Discount</span><span>-{view.discount}</span></div>
          )}
          <div className="kami-summary__row kami-summary__total"><span>Total due</span><span>{view.total}</span></div>
        </div>
      </section>

      <footer className="kami-footer invoice-tpl__keep">
        <span>Thank you for your business.</span>
        <span className="kami-breakable">{view.invoiceNumber}</span>
      </footer>
    </div>
  );
}
