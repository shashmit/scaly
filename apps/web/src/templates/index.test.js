import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INVOICE_TEMPLATES, INVOICE_TEMPLATE_IDS, resolveTemplate, resolveTemplateId } from "./index";
import { INVOICE_TEMPLATE_IDS as SHARED_IDS } from "../../../../convex/lib/invoiceTemplate";
import { KamiTemplate } from "./KamiTemplate";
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

describe("Kami template", () => {
  test("renders invoice identity, parties, line items, and totals", () => {
    const html = renderToStaticMarkup(createElement(KamiTemplate, { view: SAMPLE_INVOICE_VIEW }));

    expect(html).toContain("invoice-tpl--kami");
    expect(html).toContain("INV-0042");
    expect(html).toContain("Studio Meridian");
    expect(html).toContain("Northwind Traders");
    expect(html).toContain("Brand identity design");
    expect(html).toContain("$ 6500.00");
  });

  test("renders optional shipping and payment notes", () => {
    const view = {
      ...SAMPLE_INVOICE_VIEW,
      from: { ...SAMPLE_INVOICE_VIEW.from, message: "Reference INV-0042 with payment." },
      shipTo: { address: "9 Harbor Road", sameAsBilling: false, gstNumber: "GST-42" },
      note: "Pay by bank transfer.",
    };
    const html = renderToStaticMarkup(createElement(KamiTemplate, { view }));

    expect(html).toContain("9 Harbor Road");
    expect(html).toContain("GST-42");
    expect(html).toContain("Pay by bank transfer.");
    expect(html).toContain("Reference INV-0042 with payment.");
  });

  test("does not claim a fixed PDF page count", () => {
    const html = renderToStaticMarkup(createElement(KamiTemplate, { view: SAMPLE_INVOICE_VIEW }));

    expect(html).toContain("INV-0042");
    expect(html).not.toContain("1 of 1");
  });

  test("marks closing blocks to stay intact across PDF page cuts", () => {
    const html = renderToStaticMarkup(createElement(KamiTemplate, { view: SAMPLE_INVOICE_VIEW }));

    expect(html).toContain('class="kami-bottom invoice-tpl__keep"');
    expect(html).toContain('class="kami-footer invoice-tpl__keep"');
  });

  test("marks unbounded text fields as breakable", () => {
    const longToken = "reference".repeat(24);
    const view = {
      ...SAMPLE_INVOICE_VIEW,
      invoiceNumber: longToken,
      note: longToken,
      lines: [{ ...SAMPLE_INVOICE_VIEW.lines[0], description: longToken }],
    };
    const html = renderToStaticMarkup(createElement(KamiTemplate, { view }));

    expect(html).toContain('class="kami-meta kami-breakable"');
    expect(html).toContain(`<td class="kami-breakable">${longToken}</td>`);
    expect(html).toContain('class="kami-payment kami-breakable"');
  });
});
