import type { ReactNode } from "react";
import type { InvoiceView } from "../lib/invoiceView";

/**
 * The pieces every invoice is made of. Each template arranges and dresses
 * them differently, but they come from one place so that no template can
 * forget a field, print a zero tax line, or let a long reference run off the
 * page. Two classes matter to the PDF export and are set here:
 *
 *   invoice-tpl__row   a table row that must not be cut across pages
 *   invoice-tpl__keep  a closing block (totals, footer) that stays whole
 */
type Props = { view: InvoiceView };

const cx = (...names: Array<string | false | undefined>) => names.filter(Boolean).join(" ");

/** The sender's contact lines, with or without the name above them. */
export function Sender({ view, name = true, className }: Props & { name?: boolean; className?: string }) {
  if (!view.hasSender) return <p className={cx("tpl-placeholder", className)}>Select a business</p>;
  return (
    <div className={cx("tpl-break", className)}>
      {name && view.from.heading && <p className="tpl-name">{view.from.heading}</p>}
      {view.from.lines.map((line, index) => <p key={index} className="tpl-pre">{line}</p>)}
    </div>
  );
}

export function BillTo({ view, label = "Bill to", className }: Props & { label?: string; className?: string }) {
  return (
    <div className={cx("tpl-party tpl-break", className)}>
      <p className="tpl-label">{label}</p>
      {view.billTo ? (
        <>
          <p className="tpl-name">{view.billTo.name}</p>
          {view.billTo.address && <p className="tpl-pre">{view.billTo.address}</p>}
          {view.billTo.email && <p>{view.billTo.email}</p>}
          {view.billTo.phone && <p>{view.billTo.phone}</p>}
          {view.billTo.gstNumber && <p className="tpl-aside">GST {view.billTo.gstNumber}</p>}
          {view.billTo.message && <p className="tpl-aside tpl-pre">{view.billTo.message}</p>}
        </>
      ) : (
        <p className="tpl-placeholder">Select a customer</p>
      )}
    </div>
  );
}

/** Renders nothing when this customer has no ship-to block. */
export function ShipTo({ view, label = "Ship to", className }: Props & { label?: string; className?: string }) {
  if (!view.shipTo) return null;
  return (
    <div className={cx("tpl-party tpl-break", className)}>
      <p className="tpl-label">{label}</p>
      {view.shipTo.address ? (
        <p className="tpl-pre">{view.shipTo.address}</p>
      ) : view.shipTo.sameAsBilling ? (
        <p className="tpl-placeholder">Same as billing address</p>
      ) : null}
      {view.shipTo.gstNumber && <p className="tpl-aside">GST {view.shipTo.gstNumber}</p>}
    </div>
  );
}

/** Number, dates and terms as label/value pairs; anything unset is left out. */
export function facts(view: InvoiceView): Array<{ label: string; value: string }> {
  return [
    { label: "Invoice no.", value: view.invoiceNumber },
    { label: "Issued", value: view.issued },
    { label: "Due", value: view.due },
    { label: "Terms", value: view.terms },
  ].filter((fact) => fact.value);
}

export function Facts({ view, className, skipNumber = false }: Props & { className?: string; skipNumber?: boolean }) {
  return (
    <dl className={cx("tpl-facts", className)}>
      {facts(view).filter((fact) => !(skipNumber && fact.label === "Invoice no.")).map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd className="tpl-break">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Lines({ view, numbered = false, priceLabel = "Unit price", className }: Props & { numbered?: boolean; priceLabel?: string; className?: string }) {
  return (
    <table className={cx("tpl-table", className)}>
      <thead>
        <tr>
          {numbered && <th className="tpl-index">#</th>}
          <th>Description</th>
          <th className="num">Qty</th>
          <th className="num">{priceLabel}</th>
          <th className="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        {view.lines.map((line, index) => (
          <tr key={index} className="invoice-tpl__row">
            {numbered && <td className="tpl-index">{index + 1}</td>}
            <td className={cx("tpl-break", line.isPlaceholder && "tpl-placeholder")}>{line.description}</td>
            <td className="num">{line.quantity}</td>
            <td className="num">{line.unitPrice}</td>
            <td className="num tpl-amount">{line.amount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Subtotal, then only the adjustments that apply, then the amount due. */
export function Totals({ view, totalLabel = "Amount due", className, children }: Props & { totalLabel?: string; className?: string; children?: ReactNode }) {
  return (
    <div className={cx("tpl-totals", className)}>
      <div className="tpl-totals__row"><span>Subtotal</span><span>{view.subtotal}</span></div>
      {view.showTax && <div className="tpl-totals__row"><span>Tax</span><span>{view.tax}</span></div>}
      {view.showDiscount && <div className="tpl-totals__row"><span>Discount</span><span>−{view.discount}</span></div>}
      <div className="tpl-totals__total"><span>{totalLabel}</span><span>{view.total}</span></div>
      {children}
    </div>
  );
}

/** The sender's note. Renders nothing when there is none. */
export function Notes({ view, label = "Notes", className }: Props & { label?: string; className?: string }) {
  if (!view.note) return null;
  return (
    <div className={cx("tpl-notes tpl-break", className)}>
      <p className="tpl-label">{label}</p>
      <p className="tpl-pre">{view.note}</p>
    </div>
  );
}

/** Pinned to the foot of the page: the sender's sign-off and the number. */
export function Footer({ view, className, fallback = "Thank you for your business." }: Props & { className?: string; fallback?: string }) {
  return (
    <footer className={cx("tpl-footer invoice-tpl__keep", className)}>
      <span className="tpl-pre tpl-break">{view.from.message || fallback}</span>
      <span className="tpl-break">{view.invoiceNumber}</span>
    </footer>
  );
}
