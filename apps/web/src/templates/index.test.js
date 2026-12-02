import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INVOICE_TEMPLATES, INVOICE_TEMPLATE_IDS, resolveTemplate, resolveTemplateId } from "./index";
import { INVOICE_TEMPLATE_IDS as SHARED_IDS } from "../../../../convex/lib/invoiceTemplate";
import { SAMPLE_INVOICE_VIEW } from "./sample";

describe("registry", () => {
  test("seven entries with unique ids in the shared order", () => {
    expect(INVOICE_TEMPLATES).toHaveLength(7);
    expect(INVOICE_TEMPLATES.map((t) => t.id)).toEqual([...SHARED_IDS]);
    expect([...INVOICE_TEMPLATE_IDS]).toEqual([...SHARED_IDS]);
    expect(INVOICE_TEMPLATES.at(-1)?.id).toBe("kami");
    expect(INVOICE_TEMPLATES.at(-1)?.name).toBe("Kami");
  });
  test("every entry has a name, description and component", () => {
    for (const entry of INVOICE_TEMPLATES) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.description.length).toBeGreaterThan(0);
      expect(typeof entry.component).toBe("function");
    }
  });
  test("resolveTemplate falls back to classic", () => {
    expect(resolveTemplate(undefined).id).toBe("classic");
    expect(resolveTemplate(null).id).toBe("classic");
    expect(resolveTemplate("").id).toBe("classic");
    expect(resolveTemplate("neon").id).toBe("classic");
    expect(resolveTemplate("bold").id).toBe("bold");
  });
  test("resolveTemplateId mirrors resolveTemplate", () => {
    expect(resolveTemplateId("neon")).toBe("classic");
    expect(resolveTemplateId("ledger")).toBe("ledger");
    expect(resolveTemplate("kami").id).toBe("kami");
  });
});

const render = (id, view = SAMPLE_INVOICE_VIEW) => renderToStaticMarkup(createElement(resolveTemplate(id).component, { view }));

describe("every template", () => {
  for (const { id } of INVOICE_TEMPLATES) {
    test(`${id} prints the invoice's identity, parties, lines and total`, () => {
      const html = render(id);
      expect(html).toContain(`invoice-tpl--${id}`);
      expect(html).toContain("INV-0042");
      expect(html).toContain("Studio Meridian");
      expect(html).toContain("Northwind Traders");
      expect(html).toContain("Brand identity design");
      expect(html).toContain("$6,500.00");
    });

    test(`${id} prints dates as a reader expects, with the terms they imply`, () => {
      const html = render(id);
      expect(html).toContain("Sep 3, 2026");
      expect(html).toContain("Oct 3, 2026");
      expect(html).not.toContain("2026-09-03");
    });

    test(`${id} prints optional shipping, tax, discount and notes when present`, () => {
      const html = render(id, {
        ...SAMPLE_INVOICE_VIEW,
        from: { ...SAMPLE_INVOICE_VIEW.from, message: "Reference INV-0042 with payment." },
        shipTo: { address: "9 Harbor Road", sameAsBilling: false, gstNumber: "GST-42" },
        note: "Pay by bank transfer.",
        tax: "$650.00", showTax: true,
        discount: "$100.00", showDiscount: true,
      });
      expect(html).toContain("9 Harbor Road");
      expect(html).toContain("GST-42");
      expect(html).toContain("Pay by bank transfer.");
      expect(html).toContain("Reference INV-0042 with payment.");
      expect(html).toContain("$650.00");
      expect(html).toContain("−$100.00");
    });

    test(`${id} leaves out a zero tax line and an absent discount`, () => {
      const html = render(id);
      expect(html).not.toContain(">Tax<");
      expect(html).not.toContain(">Discount<");
    });

    test(`${id} does not claim a fixed PDF page count`, () => {
      expect(render(id)).not.toContain("1 of 1");
    });

    test(`${id} marks rows and closing blocks to stay intact across PDF page cuts`, () => {
      const html = render(id);
      expect(html.match(/class="invoice-tpl__row"/g)).toHaveLength(SAMPLE_INVOICE_VIEW.lines.length);
      // The sum and the footer must never be split from themselves.
      expect(html.match(/invoice-tpl__keep/g).length).toBeGreaterThanOrEqual(2);
      expect(html).toContain("tpl-footer invoice-tpl__keep");
    });

    test(`${id} lets unbounded text wrap instead of widening the page`, () => {
      const longToken = "reference".repeat(24);
      const html = render(id, {
        ...SAMPLE_INVOICE_VIEW,
        invoiceNumber: longToken,
        note: longToken,
        lines: [{ ...SAMPLE_INVOICE_VIEW.lines[0], description: longToken }],
      });
      expect(html).toContain(`<td class="tpl-break">${longToken}</td>`);
      expect(html).toContain('class="tpl-notes tpl-break');
      // Wherever the number is printed, it sits in a breakable box.
      for (const match of html.matchAll(new RegExp(`<(\\w+)([^>]*)>(?:Invoice )?${longToken}<`, "g"))) {
        const ownsBreak = match[2].includes("tpl-break");
        const index = match.index ?? 0;
        const parentBreaks = html.lastIndexOf("tpl-break", index) > html.lastIndexOf("</", index) - 400;
        expect(ownsBreak || parentBreaks).toBe(true);
      }
    });
  }
});

describe("payment terms on the printed invoice", () => {
  test("the sample is thirty days", () => {
    expect(SAMPLE_INVOICE_VIEW.terms).toBe("Net 30");
    expect(SAMPLE_INVOICE_VIEW.issued).toBe("Sep 3, 2026");
  });
});
