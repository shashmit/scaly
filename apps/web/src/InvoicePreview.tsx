import type { Business } from "./lib/business";
import { buildInvoiceView } from "./lib/invoiceView";
import { resolveTemplate } from "./templates";

interface InvoicePreviewProps {
  data: any;
  customer?: any;
  currencySymbol: string;
  /** The selected sender while drafting. Ignored once `data` carries a snapshot. */
  business?: Business | null;
  /** Template id. Absent or unknown renders classic. */
  template?: string;
}

/**
 * Thin shell: build the view model once, pick the template, render it inside
 * the framed card. All layout lives in the template components.
 */
export function InvoicePreview({ data, customer, currencySymbol, business, template }: InvoicePreviewProps) {
  const view = buildInvoiceView({ invoice: data, customer, business, currencySymbol });
  const Template = resolveTemplate(template ?? data?.template).component;
  return (
    <div className="invoice-preview">
      <Template view={view} />
    </div>
  );
}
