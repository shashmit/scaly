import type jsPDF from "jspdf";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { uuidFileName } from "../../../../shared/fileName";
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

/** Breathing room on continuation pages, in CSS px, so a row never sits on the paper's edge. */
export const PAGE_MARGINS = { top: 48, bottom: 40 };

/**
 * Where each PDF page starts, in CSS px from the top of the content. A cut
 * that would land inside a row moves up to that row's top, unless doing so
 * would not advance past the previous cut (a row taller than a page).
 *
 * `margins` keeps content off the paper's edges across a page break: every
 * page but the last stops `bottom` short, and every page but the first starts
 * `top` down, so it holds that much less.
 */
export function sliceIntoPages(contentHeight: number, pageHeight: number, rows: RowRect[], margins = { top: 0, bottom: 0 }): number[] {
  const cuts = [0];
  let last = 0;
  for (;;) {
    // What this page holds if it is the last one.
    const room = pageHeight - (cuts.length === 1 ? 0 : margins.top);
    if (last + room >= contentHeight) break;
    const capacity = room - margins.bottom;
    let cut = last + capacity;
    const straddled = rows.find((r) => r.top < cut && r.bottom > cut);
    // Nudge up to the row's top so it prints whole — but only when the row
    // fits on a page at all. A row taller than a page can never be rescued,
    // and nudging to its top would push every later cut back to the same
    // place, emitting a run of near-empty pages.
    if (straddled && straddled.top > last && straddled.bottom - straddled.top <= capacity) {
      cut = straddled.top;
    }
    cuts.push(cut);
    last = cut;
  }
  return cuts;
}

/** "rgb(245, 242, 233)" -> [245, 242, 233]; anything unreadable is white. */
export function parseRgb(color: string): [number, number, number] {
  const match = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(color);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [255, 255, 255];
}

/**
 * Resolve once React has committed the template into the stage. Bounded by a
 * frame count and a wall-clock deadline: a backgrounded tab throttles rAF to
 * ~0 fps, and the timeout makes that fail loudly instead of hanging the
 * bulk-download loop behind its toast.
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

/** Capture the mounted template into an A4 document, one slice per page. */
async function renderNodeToPdf(stage: HTMLElement): Promise<jsPDF> {
  const rows = measureRows(stage);
  const contentHeight = stage.scrollHeight;
  // Loaded on first download so neither library weighs on the app bundle.
  const [{ default: html2canvas }, { default: JsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);

  const canvas = await html2canvas(stage, {
    scale: CAPTURE_SCALE,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    windowWidth: PAGE_WIDTH_PX,
  });

  const cuts = sliceIntoPages(contentHeight, PAGE_HEIGHT_PX, rows, PAGE_MARGINS);
  const doc = new JsPDF({ unit: "mm", format: "a4", compress: true });
  const pxToMm = A4_MM.w / PAGE_WIDTH_PX;
  // Every page is the template's paper edge to edge: a cream template must
  // not turn white in a continuation page's margin or below its last line.
  const template = stage.querySelector<HTMLElement>(".invoice-tpl");
  const paper = parseRgb(template ? getComputedStyle(template).backgroundColor : "");
  const paperCss = `rgb(${paper.join(",")})`;

  cuts.forEach((start, i) => {
    const end = i + 1 < cuts.length ? cuts[i + 1] : contentHeight;
    const sliceHeight = Math.max(1, end - start);

    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = Math.round(sliceHeight * CAPTURE_SCALE);
    const ctx = slice.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.fillStyle = paperCss;
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(
      canvas,
      0, Math.round(start * CAPTURE_SCALE), canvas.width, slice.height,
      0, 0, slice.width, slice.height
    );

    if (i > 0) doc.addPage();
    doc.setFillColor(paper[0], paper[1], paper[2]);
    doc.rect(0, 0, A4_MM.w, A4_MM.h, "F");
    doc.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, i === 0 ? 0 : PAGE_MARGINS.top * pxToMm, A4_MM.w, sliceHeight * pxToMm);
  });

  return doc;
}

/**
 * Downloads the invoice exactly as its template renders on screen: the same
 * component and view model as InvoicePreview, mounted off screen and captured.
 * The server's text renderer (/api/documents/invoices/:id/pdf) drew its own
 * layout and only borrowed each template's colours, so downloads looked
 * nothing like the invoice. `business` is the sender for an unsaved draft; a
 * saved invoice's From snapshot always wins.
 */
export const generateInvoicePDF = async (invoice: any, business?: Business | null) => {
  let fallback = business ?? null;
  if (!fallback && !invoice.fromName && !invoice.businessId) {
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

  let blob: Blob;
  try {
    root.render(createElement(Template, { view }));
    await waitForMount(stage);
    // Forces layout, which is what starts the webfont fetch; without it the
    // first PDF of a session can be drawn in a fallback face even after
    // fonts.ready. Looks like a pointless read; it is not.
    stage.getBoundingClientRect();
    if (document.fonts?.ready) await document.fonts.ready;
    blob = (await renderNodeToPdf(stage)).output("blob");
  } finally {
    root.unmount();
    stage.remove();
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
