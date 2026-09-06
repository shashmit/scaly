import { downloadInvoicePdf } from "./api";
import { uuidFileName } from "../../../../shared/fileName";
import { loadBusinesses, type Business } from "./business";

export interface RowRect {
  top: number;
  bottom: number;
}

/**
 * Where each PDF page starts, in CSS px from the top of the content. A cut
 * that would land inside a row moves up to that row's top, unless doing so
 * would not advance past the previous cut (a row taller than a page).
 */
export function sliceIntoPages(contentHeight: number, pageHeight: number, rows: RowRect[]): number[] {
  const cuts = [0];
  let last = 0;
  while (last + pageHeight < contentHeight) {
    let cut = last + pageHeight;
    const straddled = rows.find((r) => r.top < cut && r.bottom > cut);
    // Nudge up to the row's top so it prints whole — but only when the row
    // fits on a page at all. A row taller than a page can never be rescued,
    // and nudging to its top would push every later cut back to the same
    // place, emitting a run of near-empty pages.
    if (straddled && straddled.top > last && straddled.bottom - straddled.top <= pageHeight) {
      cut = straddled.top;
    }
    cuts.push(cut);
    last = cut;
  }
  return cuts;
}

/** Saved invoices are rendered from authenticated server snapshots. */
export const generateInvoicePDF = async (invoice: any, business?: Business | null) => {
  let blob: Blob;
  if (invoice._id) {
    blob = await downloadInvoicePdf(invoice._id);
  } else {
    const { renderInvoicePdf } = await import("../../../../shared/pdf/invoice");
    let fallback = business ?? null;
    if (!fallback && !invoice.fromName && !invoice.businessId) {
      const { businesses, defaultBusinessId } = await loadBusinesses();
      fallback = businesses.find((b) => b._id === defaultBusinessId) ?? businesses[0] ?? null;
    }
    const hasSnapshot = ["fromName", "fromAddress", "fromEmail", "fromPhone", "fromTaxId", "fromMessage"].some(key => invoice[key] !== undefined);
    const snapshot = hasSnapshot ? invoice : {
      ...invoice, fromName: fallback?.name, fromAddress: fallback?.address,
      fromEmail: fallback?.email, fromPhone: fallback?.phone,
      fromTaxId: fallback?.taxId, fromMessage: fallback?.message,
    };
    blob = renderInvoicePdf(snapshot).output("blob");
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = uuidFileName("application/pdf");
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
