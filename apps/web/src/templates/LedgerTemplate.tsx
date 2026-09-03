import type { InvoiceTemplateProps } from "./index";

/** Dense bordered grid. Small type. Fits long item lists on one page. */
export function LedgerTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--ledger">
      <table className="ledger-header">
        <tbody>
          <tr>
            <td className="ledger-cell ledger-cell--from">
              <p className="ledger-label">From</p>
              {view.hasSender ? (
                <>
                  <p className="ledger-strong">{view.from.heading}</p>
                  {view.from.lines.map((line, i) => <p key={i} className="ledger-pre">{line}</p>)}
                  {view.from.message && <p className="ledger-note ledger-pre">{view.from.message}</p>}
                </>
              ) : <p className="ledger-placeholder">Select a business</p>}
            </td>
            <td className="ledger-cell ledger-cell--meta">
              <p className="ledger-title">Invoice</p>
              <table className="ledger-meta">
                <tbody>
                  <tr><th>No.</th><td>{view.invoiceNumber}</td></tr>
                  {view.issueDate && <tr><th>Issued</th><td>{view.issueDate}</td></tr>}
                  {view.dueDate && <tr><th>Due</th><td>{view.dueDate}</td></tr>}
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td className="ledger-cell">
              <p className="ledger-label">Bill to</p>
              {view.billTo ? (
                <>
                  <p className="ledger-strong">{view.billTo.name}</p>
                  {view.billTo.address && <p className="ledger-pre">{view.billTo.address}</p>}
                  {view.billTo.email && <p>{view.billTo.email}</p>}
                  {view.billTo.phone && <p>{view.billTo.phone}</p>}
                  {view.billTo.message && <p className="ledger-note ledger-pre">{view.billTo.message}</p>}
                </>
              ) : <p className="ledger-placeholder">Select a customer</p>}
            </td>
            <td className="ledger-cell">
              {view.shipTo ? (
                <>
                  <p className="ledger-label">Ship to</p>
                  {view.shipTo.address ? <p className="ledger-pre">{view.shipTo.address}</p>
                    : view.shipTo.sameAsBilling ? <p className="ledger-placeholder">Same as billing address</p> : null}
                  {view.shipTo.gstNumber && <p className="ledger-note">GST: {view.shipTo.gstNumber}</p>}
                </>
              ) : <p className="ledger-label">&nbsp;</p>}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="ledger-items">
        <thead>
          <tr><th className="num">#</th><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className="num ledger-muted">{i + 1}</td>
              <td className={line.isPlaceholder ? "ledger-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num">{line.amount}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={4} className="ledger-foot-label">Subtotal</td><td className="num">{view.subtotal}</td></tr>
          <tr><td colSpan={4} className="ledger-foot-label">Tax</td><td className="num">{view.tax}</td></tr>
          {view.showDiscount && <tr><td colSpan={4} className="ledger-foot-label">Discount</td><td className="num">-{view.discount}</td></tr>}
          <tr className="ledger-total"><td colSpan={4} className="ledger-foot-label">Total</td><td className="num">{view.total}</td></tr>
        </tfoot>
      </table>

      {view.note && (
        <div className="ledger-notes">
          <p className="ledger-label">Notes</p>
          <p className="ledger-pre">{view.note}</p>
        </div>
      )}
    </div>
  );
}
