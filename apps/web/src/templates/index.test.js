import { describe, expect, test } from "bun:test";
import { INVOICE_TEMPLATES, INVOICE_TEMPLATE_IDS, resolveTemplate, resolveTemplateId } from "./index";
import { INVOICE_TEMPLATE_IDS as SHARED_IDS } from "../../../../convex/lib/invoiceTemplate";

describe("registry", () => {
  test("six entries with unique ids in the shared order", () => {
    expect(INVOICE_TEMPLATES).toHaveLength(6);
    expect(INVOICE_TEMPLATES.map((t) => t.id)).toEqual([...SHARED_IDS]);
    expect([...INVOICE_TEMPLATE_IDS]).toEqual([...SHARED_IDS]);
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
  });
});
