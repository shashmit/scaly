import { businessLines, senderFor, type Business } from "./business";
import { roundedProduct } from "../../../../convex/lib/finance";

export interface InvoiceViewParty {
  heading: string;
  lines: string[];
  message: string;
}
export interface InvoiceViewBillTo {
  name: string;
  address: string;
  email: string;
  phone: string;
  message: string;
}
export interface InvoiceViewShipTo {
  address: string;
  sameAsBilling: boolean;
  gstNumber: string;
}
export interface InvoiceViewLine {
  description: string;
  isPlaceholder: boolean;
  quantity: number;
  unitPrice: string;
  amount: string;
}
export interface InvoiceView {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  from: InvoiceViewParty;
  hasSender: boolean;
  /** null: no customer picked yet. */
  billTo: InvoiceViewBillTo | null;
  /** null: Ship To is hidden for this customer, or no customer picked. */
  shipTo: InvoiceViewShipTo | null;
  lines: InvoiceViewLine[];
  subtotal: string;
  tax: string;
  discount: string;
  showDiscount: boolean;
  total: string;
  note: string;
  currencySymbol: string;
}

export interface BuildInvoiceViewInput {
  /** Draft form values (unitPrice in major units) or a saved row (unitPriceCents). */
  invoice: any;
  /** A live customer row while drafting, or a snapshot object from the viewer. */
  customer?: any;
  /** Sender for drafts. Ignored when the invoice carries a from* snapshot. */
  business?: Business | null;
  currencySymbol: string;
}

export const LINE_PLACEHOLDER = "Item description...";

export function formatMoney(cents: number, symbol: string): string {
  return `${symbol} ${(cents / 100).toFixed(2)}`;
}

/** Cents for one line, whichever shape it arrived in. */
function unitCents(item: any): number {
  if (typeof item.unitPriceCents === "number") return item.unitPriceCents;
  const price = item.unitPrice || 0;
  return Number.isFinite(price) && price >= 0 ? roundedProduct(price, 100) : 0;
}

/**
 * The viewer passes a snapshot object as `customer`. A bare saved row does not,
 * so read the invoice's own customer* snapshot fields in that case.
 */
function customerFrom(invoice: any, customer: any) {
  if (customer) return customer;
  if (!invoice?.customerName) return null;
  return {
    name: invoice.customerName,
    email: invoice.customerEmail,
    phone: invoice.customerPhone,
    billingAddress: invoice.customerAddress,
    shippingAddress: invoice.shippingAddress,
    gstNumber: invoice.customerGst,
    showBillingAddress: invoice.showBillingAddress,
    showShippingAddress: invoice.showShippingAddress,
    message: invoice.customerMessage,
  };
}

/**
 * One plain object for every template to render from. The preview and the PDF
 * used to each compute this with slightly different money handling.
 */
export function buildInvoiceView(input: BuildInvoiceViewInput): InvoiceView {
  const { invoice, currencySymbol } = input;
  const money = (cents: number) => formatMoney(cents, currencySymbol);

  // Snapshot wins: an issued invoice shows the sender it was issued with.
  const sender = senderFor(invoice, input.business);
  const from = businessLines(sender);
  const hasSender = Boolean(from.heading || from.lines.length);

  const customer = customerFrom(invoice, input.customer);
  // Absent on customers saved before the toggles existed, which means show.
  const showBilling = customer?.showBillingAddress ?? true;
  const showShipping = customer?.showShippingAddress ?? true;

  const billTo: InvoiceViewBillTo | null = customer
    ? {
        name: customer.name ?? "",
        address: showBilling ? customer.billingAddress ?? "" : "",
        email: customer.email ?? "",
        phone: customer.phone ?? "",
        message: customer.message ?? "",
      }
    : null;

  let shipTo: InvoiceViewShipTo | null = null;
  if (customer && showShipping) {
    const address = customer.shippingAddress ?? "";
    shipTo = {
      address,
      sameAsBilling: !address && showBilling && Boolean(customer.billingAddress),
      gstNumber: customer.gstNumber ?? "",
    };
  }

  const items: any[] = invoice?.lineItems ?? [];
  let subtotalCents = 0;
  const lines: InvoiceViewLine[] = items.map((item) => {
    const quantity = Number.isFinite(item.quantity) && item.quantity >= 0 ? item.quantity : 0;
    const unit = unitCents(item);
    const amount = Number.isSafeInteger(item.amountCents) && item.amountCents >= 0 ? item.amountCents : roundedProduct(quantity, unit);
    subtotalCents += amount;
    const description = (item.description ?? "").trim();
    return {
      description: description || LINE_PLACEHOLDER,
      isPlaceholder: !description,
      quantity,
      unitPrice: money(unit),
      amount: money(amount),
    };
  });

  const taxCents = invoice?.taxCents || 0;
  const discountCents = invoice?.discountCents || 0;
  const totalCents = subtotalCents + taxCents - discountCents;

  return {
    invoiceNumber: invoice?.invoiceNumber || "INV-0000",
    issueDate: invoice?.issueDate ?? "",
    dueDate: invoice?.dueDate ?? "",
    from,
    hasSender,
    billTo,
    shipTo,
    lines,
    subtotal: money(subtotalCents),
    tax: money(taxCents),
    discount: money(discountCents),
    showDiscount: discountCents > 0,
    total: money(totalCents),
    note: invoice?.note ?? "",
    currencySymbol,
  };
}
