import jsPDF from "jspdf";
import { groupedAmount, joinMoney } from "../money";
import { PDF_FONT } from "./font";
import { PDF_SERIF_FONT } from "./serifFont";
import { roundedProduct } from "../../convex/lib/finance";

/** Pure snapshot renderer, shared by the API and unsaved browser drafts. */
export interface InvoiceDocument {
  invoiceNumber?: string; issueDate?: string; dueDate?: string; currency?: string;
  template?: string; status?: string; fromName?: string; fromAddress?: string;
  fromEmail?: string; fromPhone?: string; fromTaxId?: string; fromMessage?: string;
  customerName?: string; customerAddress?: string; customerEmail?: string;
  customerPhone?: string; customerGst?: string; customerTaxId?: string; customerMessage?: string;
  shippingAddress?: string; showBillingAddress?: boolean; showShippingAddress?: boolean;
  note?: string; taxCents?: number; discountCents?: number; subtotalCents?: number;
  totalCents?: number;
  lineItems?: Array<{ description?: string; quantity: number; unitPriceCents?: number; unitPrice?: number; amountCents?: number }>;
}

const STYLES: Record<string, { accent: string; title: string; fill: string; band?: boolean }> = {
  classic: { accent: "#12173f", title: "INVOICE", fill: "#fffdf8" },
  modern: { accent: "#12173f", title: "Invoice", fill: "#f6e4be", band: true },
  minimal: { accent: "#18181b", title: "invoice", fill: "#fafafa" },
  bold: { accent: "#d4581c", title: "INVOICE", fill: "#fffdf8", band: true },
  ledger: { accent: "#12173f", title: "INVOICE / LEDGER", fill: "#f6e4be" },
  editorial: { accent: "#12173f", title: "Invoice.", fill: "#fbf6ea" },
  kami: { accent: "#1b365d", title: "Invoice", fill: "#f5f4ed" },
};

export class UnsupportedPdfTextError extends Error {
  constructor() { super("This invoice contains characters unsupported by the PDF font. Please use supported Latin, Greek or Cyrillic text."); }
}

export function renderInvoicePdf(invoice: InvoiceDocument): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  // jsPDF otherwise generates random IDs and current creation dates. Neither
  // belongs to the issued record: identical snapshots produce identical bytes.
  doc.setFileId("00000000000000000000000000000000");
  doc.setCreationDate("D:20000101000000+00'00'");
  doc.setProperties({ title: `Invoice ${invoice.invoiceNumber || "Draft"}`, creator: "Scaly", author: "" });
  const serif = invoice.template === "kami" || invoice.template === "editorial";
  doc.addFileToVFS("NotoSans-Regular.ttf", serif ? PDF_SERIF_FONT : PDF_FONT);
  doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  doc.setFont("NotoSans");
  const glyph = (doc.getFont().metadata as any).characterToGlyph.bind(doc.getFont().metadata);
  const checked = (value: unknown) => {
    const text = String(value ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
    for (const char of text) if (char !== "\n" && !glyph(char.codePointAt(0))) throw new UnsupportedPdfTextError();
    return text;
  };
  const style = STYLES[invoice.template ?? "classic"] ?? STYLES.classic;
  const symbol = ({ INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥" } as Record<string, string>)[invoice.currency ?? "USD"] ?? invoice.currency ?? "USD";
  // The same rule as the on-screen templates (shared/money.ts).
  const money = (cents: number) => joinMoney(symbol, groupedAmount(cents));
  const left = 18, right = 192, bottom = 275;
  let y = 20;
  function paper() {
    if (serif) { doc.setFillColor(style.fill); doc.rect(0, 0, 210, 297, "F"); }
  }
  paper();
  function text(value: unknown, x: number, size = 10, align: "left" | "right" = "left") {
    doc.setFontSize(size); doc.setTextColor("#172033");
    doc.text(checked(value), x, y, { align });
  }
  function fittedNumber(value: string, x: number, width: number, preferredSize = 10) {
    doc.setFontSize(preferredSize);
    const size = Math.min(preferredSize, preferredSize * width / Math.max(width, doc.getTextWidth(checked(value))));
    text(value, x, size, "right");
  }
  function newPage() {
    doc.addPage(); paper(); y = 20;
    text(`Invoice ${invoice.invoiceNumber || "Draft"} - continued`, left, 9);
    y += 12;
  }
  function ensure(height: number) { if (y + height > bottom) newPage(); }
  function paragraph(value: unknown, size = 10, width = right - left) {
    if (!value) return;
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(checked(value), width) as string[];
    for (const line of lines) { ensure(6); text(line, left, size); y += 5; }
    y += 2;
  }
  function section(label: string, lines: unknown[]) {
    ensure(22); doc.setDrawColor(style.accent); doc.line(left, y, right, y); y += 7;
    text(label, left, 9); y += 7;
    for (const line of lines) paragraph(line);
    y += 4;
  }
  if (style.band) { doc.setFillColor(style.accent); doc.rect(0, 0, 210, 7, "F"); }
  doc.setDrawColor(style.accent); doc.setLineWidth(1); doc.line(left, 12, right, 12);
  paragraph(style.title, 28);
  paragraph(invoice.invoiceNumber || "Draft", 13);
  paragraph(`Issued: ${invoice.issueDate || "-"}    Due: ${invoice.dueDate || "-"}`, 9);
  if (invoice.status === "draft" || invoice.status === "void") paragraph(invoice.status.toUpperCase(), 10);
  section("FROM", [invoice.fromName, invoice.fromAddress, invoice.fromEmail, invoice.fromPhone,
    invoice.fromTaxId && `Tax ID: ${invoice.fromTaxId}`, invoice.fromMessage]);
  section("BILL TO", [invoice.customerName, invoice.showBillingAddress !== false && invoice.customerAddress,
    invoice.customerEmail, invoice.customerPhone, invoice.customerTaxId && `Tax ID: ${invoice.customerTaxId}`,
    invoice.customerGst && `GST: ${invoice.customerGst}`, invoice.customerMessage]);
  if (invoice.showShippingAddress !== false && invoice.shippingAddress) section("SHIP TO", [invoice.shippingAddress]);

  function tableHeader() {
    ensure(14); doc.setFillColor(style.fill); doc.rect(left, y - 5, right - left, 9, "F");
    text("Description", left + 2, 9); text("Qty", 125, 9, "right");
    text("Unit price", 157, 9, "right"); text("Amount", right - 2, 9, "right"); y += 11;
  }
  tableHeader();
  let computedSubtotal = 0;
  for (const item of invoice.lineItems ?? []) {
    const unit = item.unitPriceCents ?? roundedProduct(item.unitPrice ?? 0, 100);
    const amount = item.amountCents ?? roundedProduct(item.quantity, unit); computedSubtotal += amount;
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(checked(item.description || "Item description..."), 89) as string[];
    // Keep ordinary rows together; exceptionally long descriptions continue
    // line by line, always reserving space for the repeated table heading.
    const height = lines.length * 5 + 5;
    if (height <= 225 && y + height > bottom) { newPage(); tableHeader(); }
    let first = true;
    for (const line of lines) {
      if (y + 6 > bottom) { newPage(); tableHeader(); }
      text(line, left + 2);
      if (first) {
        // Fit long numeric values within their own columns as well.
        for (const [value, x, width] of [[String(item.quantity), 125, 15], [money(unit), 157, 29], [money(amount), right - 2, 30]] as const) {
          fittedNumber(value, x, width);
        }
        first = false;
      }
      y += 5;
    }
    doc.setDrawColor("#e5e7eb"); doc.setLineWidth(0.2); doc.line(left, y, right, y); y += 5;
  }
  const subtotal = invoice.subtotalCents ?? computedSubtotal;
  const tax = invoice.taxCents ?? 0, discount = invoice.discountCents ?? 0;
  ensure(43); y += 5;
  for (const [label, value] of [["Subtotal", subtotal], ["Tax", tax], ["Discount", -discount], ["Total", invoice.totalCents ?? subtotal + tax - discount]] as const) {
    text(label, 115, label === "Total" ? 13 : 10);
    fittedNumber(money(value), right - 2, 49, label === "Total" ? 13 : 10); y += 8;
  }
  if (invoice.note) { y += 6; section("NOTES", [invoice.note]); }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); y = 287; text(`${i} / ${pages}`, right, 8, "right");
  }
  return doc;
}
