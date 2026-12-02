import type { InvoiceTemplateProps } from "./index";
import { BillTo, Footer, Lines, Notes, ShipTo, Totals, facts } from "./parts";

/**
 * Set like a letterhead: the sender's name centred in a serif over a double
 * rule, the details in one quiet line, the note in italics. For consultants,
 * writers and anyone sending few, considered invoices.
 */
export function EditorialTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--editorial">
      <header className="editorial-head">
        <h1 className="tpl-break">{view.hasSender && view.from.heading ? view.from.heading : "Invoice"}</h1>
        {view.hasSender && view.from.lines.length > 0 && (
          <p className="editorial-head__contact tpl-break">{view.from.lines.map((line) => line.replace(/\s*\n\s*/g, ", ")).join("  ·  ")}</p>
        )}
      </header>

      <dl className="editorial-meta">
        {facts(view).map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label === "Invoice no." ? "Invoice" : fact.label}</dt>
            <dd className="tpl-break">{fact.value}</dd>
          </div>
        ))}
      </dl>

      <section className="tpl-parties">
        <BillTo view={view} label="Billed to" />
        <ShipTo view={view} label="Shipped to" />
      </section>

      <Lines view={view} priceLabel="Rate" />

      <section className="tpl-close invoice-tpl__keep">
        <Notes view={view} label="A note" />
        <Totals view={view} totalLabel="Total due" />
      </section>

      <Footer view={view} fallback="With thanks." />
    </div>
  );
}
