import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { currencySymbol } from "./constants";
import { loadBusinesses, type Business } from "./business";
import { buildInvoiceView } from "./invoiceView";
import { resolveTemplate } from "../templates";

// A4 at 96dpi. The template stylesheet's print stage is this wide too.
const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = Math.round((PAGE_WIDTH_PX * 297) / 210); // 1123
const CAPTURE_SCALE = 2;
const A4_MM = { w: 210, h: 297 };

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

/**
 * Resolve once React has committed the template into the stage. Bounded so a
 * render that never commits fails the capture instead of hanging the download.
 *
 * Bounded two ways on purpose: `requestAnimationFrame` alone is not enough
 * because a backgrounded tab gets throttled to ~0 fps, so the frame counter
 * would never advance and this would neither resolve nor reject — stalling
 * the bulk-download loop behind a "Generating PDFs" toast forever. The
 * `setTimeout` wall-clock deadline fires independently of rAF, so a
 * throttled tab fails loudly instead of hanging.
 */
function waitForMount(stage: HTMLElement, maxFrames = 60, maxWaitMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    let frames = 0;
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error("Invoice template did not render"));
    };
    const timer = setTimeout(fail, maxWaitMs);
    const tick = () => {
      if (settled) return;
      if (stage.querySelector(".invoice-tpl")) {
        settled = true;
        clearTimeout(timer);
        return resolve();
      }
      if (++frames > maxFrames) return fail();
      requestAnimationFrame(tick);
    };
    tick();
  });
}

/** Protected block rectangles relative to the stage, for the slicer. */
function measureRows(stage: HTMLElement): RowRect[] {
  const stageTop = stage.getBoundingClientRect().top;
  return Array.from(
    stage.querySelectorAll<HTMLElement>(".invoice-tpl__row, .invoice-tpl__keep")
  ).map((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top - stageTop, bottom: r.bottom - stageTop };
  });
}

/**
 * Capture a mounted node into an A4 jsPDF document. Isolated so a server-side
 * renderer can replace this one function later without touching templates.
 */
async function renderNodeToPdf(stage: HTMLElement): Promise<jsPDF> {
  const rows = measureRows(stage);
  const contentHeight = stage.scrollHeight;

  const canvas = await html2canvas(stage, {
    scale: CAPTURE_SCALE,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    windowWidth: PAGE_WIDTH_PX,
  });

  const cuts = sliceIntoPages(contentHeight, PAGE_HEIGHT_PX, rows);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pxToMm = A4_MM.w / PAGE_WIDTH_PX;

  cuts.forEach((start, i) => {
    const end = i + 1 < cuts.length ? cuts[i + 1] : contentHeight;
    const sliceHeight = Math.max(1, end - start);

    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = Math.round(sliceHeight * CAPTURE_SCALE);
    const ctx = slice.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(
      canvas,
      0, Math.round(start * CAPTURE_SCALE), canvas.width, slice.height,
      0, 0, slice.width, slice.height
    );

    if (i > 0) doc.addPage();
    doc.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, A4_MM.w, sliceHeight * pxToMm);
  });

  return doc;
}

/**
 * `business` is the sender to use for an unsaved draft. A saved invoice carries
 * its own From snapshot, which always wins.
 */
export const generateInvoicePDF = async (invoice: any, business?: Business | null) => {
  let fallback = business ?? null;
  if (!fallback && !invoice.fromName && !invoice.businessId) {
    // Only reached for a draft with no sender passed in: resolve the account
    // default rather than printing a blank From block.
    const { businesses, defaultBusinessId } = await loadBusinesses();
    fallback = businesses.find((b) => b._id === defaultBusinessId) ?? businesses[0] ?? null;
  }

  const view = buildInvoiceView({
    invoice,
    business: fallback,
    currencySymbol: currencySymbol(invoice.currency),
  });
  const Template = resolveTemplate(invoice.template).component;

  // Off screen, real DOM, real stylesheet. Detached containers do not lay out.
  const stage = document.createElement("div");
  stage.className = "invoice-tpl-print-stage";
  document.body.appendChild(stage);
  const root = createRoot(stage);

  try {
    root.render(createElement(Template, { view }));
    // A bare setTimeout(0) is not a commit guarantee under React 18's
    // concurrent root — wait for the node to actually exist. fonts.ready then
    // keeps the first PDF of a session from being drawn in a fallback face.
    await waitForMount(stage);
    // waitForMount only does a querySelector, which does not force layout, so
    // the browser may not have started fetching the template's webfonts yet
    // by the time we await fonts.ready below. Reading a layout property
    // forces a synchronous layout pass, which is what actually triggers the
    // font fetch — without this, the first PDF of a session can still be
    // drawn in a fallback face despite the fonts.ready await. Looks like a
    // pointless read; it is not, do not delete it.
    stage.getBoundingClientRect();
    if (document.fonts?.ready) await document.fonts.ready;

    const doc = await renderNodeToPdf(stage);
    doc.save(`${invoice.invoiceNumber}.pdf`);
  } finally {
    root.unmount();
    stage.remove();
  }
};
