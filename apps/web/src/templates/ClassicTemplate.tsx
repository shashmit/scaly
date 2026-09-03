import type React from "react";
import type { InvoiceTemplateProps } from "./index";

const label: React.CSSProperties = {
  fontSize: "0.75rem",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  color: "var(--tpl-faint)",
  marginBottom: "0.75rem",
};
const th: React.CSSProperties = {
  padding: "0.75rem 0",
  color: "var(--tpl-muted)",
  fontSize: "0.75rem",
  textTransform: "uppercase",
  borderBottom: "2px solid var(--tpl-rule)",
};
const td: React.CSSProperties = { padding: "1rem 0", verticalAlign: "top" };

export function ClassicTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--classic">
      <div className="invoice-preview-top">
        <div>
          <h3 style={label}>From</h3>
          {view.hasSender ? (
            <div style={{ lineHeight: "1.5" }}>
              {view.from.heading && (
                <p style={{ fontWeight: 600, color: "var(--tpl-ink)", margin: 0 }}>{view.from.heading}</p>
              )}
              {view.from.lines.map((line, i) => (
                <p key={i} style={{ margin: 0, whiteSpace: "pre-line" }}>{line}</p>
              ))}
              {view.from.message && (
                <p style={{ margin: "0.5rem 0 0 0", whiteSpace: "pre-line", fontSize: "0.8rem", color: "var(--tpl-muted)" }}>
                  {view.from.message}
                </p>
              )}
            </div>
          ) : (
            <p style={{ color: "var(--tpl-faint)", fontStyle: "italic", margin: 0 }}>
              Select a business, or add one under Customers → Business
            </p>
          )}
        </div>
        <div className="invoice-preview-date-column">
          <div className="invoice-preview-dates">
            {view.issueDate && (
              <>
                <span style={{ color: "var(--tpl-muted)" }}>Issued</span>
                <span style={{ fontWeight: 500 }}>{view.issueDate}</span>
              </>
            )}
            {view.dueDate && (
              <>
                <span style={{ color: "var(--tpl-muted)" }}>Due</span>
                <span style={{ fontWeight: 500 }}>{view.dueDate}</span>
              </>
            )}
            <span style={{ color: "var(--tpl-muted)" }}>Invoice</span>
            <span style={{ fontWeight: 600, color: "var(--tpl-ink)" }}>#{view.invoiceNumber}</span>
          </div>
        </div>
      </div>

      <div className={`invoice-preview-addresses${view.shipTo ? " invoice-preview-addresses--shipping" : ""}`}>
        <div>
          <h3 style={label}>Bill To</h3>
          {view.billTo ? (
            <div style={{ lineHeight: "1.5" }}>
              <p style={{ fontWeight: 600, color: "var(--tpl-ink)", margin: 0 }}>{view.billTo.name}</p>
              {view.billTo.address && <p style={{ margin: 0, whiteSpace: "pre-line" }}>{view.billTo.address}</p>}
              {view.billTo.email && <p style={{ margin: 0 }}>{view.billTo.email}</p>}
              {view.billTo.phone && <p style={{ margin: 0 }}>{view.billTo.phone}</p>}
              {view.billTo.message && (
                <p style={{ margin: "0.5rem 0 0 0", whiteSpace: "pre-line", fontSize: "0.8rem", color: "var(--tpl-muted)" }}>
                  {view.billTo.message}
                </p>
              )}
            </div>
          ) : (
            <p style={{ color: "var(--tpl-faint)", fontStyle: "italic", margin: 0 }}>Select a customer...</p>
          )}
        </div>
        {view.shipTo && (
          <div>
            <h3 style={label}>Ship To</h3>
            <div style={{ lineHeight: "1.5" }}>
              {view.shipTo.address ? (
                <p style={{ margin: 0, whiteSpace: "pre-line" }}>{view.shipTo.address}</p>
              ) : view.shipTo.sameAsBilling ? (
                <p style={{ color: "var(--tpl-faint)", margin: 0 }}>Same as billing address</p>
              ) : null}
              {view.shipTo.gstNumber && <p style={{ marginTop: "0.5rem", fontSize: "0.8rem" }}>GST: {view.shipTo.gstNumber}</p>}
            </div>
          </div>
        )}
      </div>

      <table className="invoice-preview-items">
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>Description</th>
            <th style={{ ...th, textAlign: "right", width: "10%" }}>Qty</th>
            <th style={{ ...th, textAlign: "right", width: "20%" }}>Price</th>
            <th style={{ ...th, textAlign: "right", width: "20%" }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row" style={{ borderBottom: "1px solid var(--tpl-rule)" }}>
              <td style={td}>
                <span style={{ display: "block", color: line.isPlaceholder ? "var(--tpl-faint)" : "var(--tpl-ink)" }}>
                  {line.description}
                </span>
              </td>
              <td style={{ ...td, textAlign: "right" }}>{line.quantity}</td>
              <td style={{ ...td, textAlign: "right" }}>{line.unitPrice}</td>
              <td style={{ ...td, textAlign: "right", fontWeight: 500 }}>{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="invoice-preview-totals">
        <div style={{ width: "280px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <span style={{ color: "var(--tpl-muted)" }}>Subtotal</span>
            <span style={{ fontWeight: 500 }}>{view.subtotal}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <span style={{ color: "var(--tpl-muted)" }}>Tax</span>
            <span style={{ fontWeight: 500 }}>{view.tax}</span>
          </div>
          {view.showDiscount && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
              <span style={{ color: "var(--tpl-muted)" }}>Discount</span>
              <span style={{ fontWeight: 500 }}>-{view.discount}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "2px solid var(--tpl-rule-strong)", paddingTop: "1rem", marginTop: "1rem" }}>
            <span style={{ fontSize: "1.1rem", fontWeight: 700 }}>Total</span>
            <span style={{ fontSize: "1.1rem", fontWeight: 700 }}>{view.total}</span>
          </div>
        </div>
      </div>

      {view.note && (
        <div className="invoice-preview-notes">
          <h4 style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--tpl-faint)", margin: "0 0 0.5rem 0" }}>Notes</h4>
          <p style={{ margin: 0, whiteSpace: "pre-wrap", color: "var(--tpl-muted)", fontSize: "0.85rem" }}>{view.note}</p>
        </div>
      )}

      <div className="preview-footer">
        <p style={{ fontSize: "0.75rem", color: "var(--tpl-faint)", margin: 0 }}>Thank you for your business!</p>
      </div>
    </div>
  );
}
