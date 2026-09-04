import { describe, expect, test } from "bun:test";
import {
  INVOICE_TEMPLATE_IDS,
  DEFAULT_TEMPLATE_ID,
  resolveTemplateId,
  templateChangeAllowed,
  pickRecurringTemplate,
} from "./invoiceTemplate";

describe("template ids", () => {
  test("seven ids in the agreed order", () => {
    expect([...INVOICE_TEMPLATE_IDS]).toEqual([
      "classic", "modern", "minimal", "bold", "ledger", "editorial", "kami",
    ]);
    expect(DEFAULT_TEMPLATE_ID).toBe("classic");
  });
});

describe("resolveTemplateId", () => {
  test("returns known ids unchanged", () => {
    expect(resolveTemplateId("ledger")).toBe("ledger");
    expect(resolveTemplateId("kami")).toBe("kami");
  });
  test("falls back to classic for absent or unknown", () => {
    expect(resolveTemplateId(undefined)).toBe("classic");
    expect(resolveTemplateId(null)).toBe("classic");
    expect(resolveTemplateId("")).toBe("classic");
    expect(resolveTemplateId("neon")).toBe("classic");
    expect(resolveTemplateId(42)).toBe("classic");
  });
});

describe("templateChangeAllowed", () => {
  test("draft may change", () => {
    expect(templateChangeAllowed("draft", "classic", "bold")).toBe(true);
  });
  test("issued may not change", () => {
    expect(templateChangeAllowed("sent", "classic", "bold")).toBe(false);
    expect(templateChangeAllowed("paid", undefined, "bold")).toBe(false);
  });
  test("issued may omit or restate the same value", () => {
    expect(templateChangeAllowed("sent", "bold", undefined)).toBe(true);
    expect(templateChangeAllowed("sent", "bold", "bold")).toBe(true);
    // Absent stored value means classic, so restating classic is not a change.
    expect(templateChangeAllowed("sent", undefined, "classic")).toBe(true);
  });
});

describe("pickRecurringTemplate", () => {
  test("schedule wins", () => {
    expect(pickRecurringTemplate("ledger", "bold")).toBe("ledger");
  });
  test("then the user default", () => {
    expect(pickRecurringTemplate(undefined, "bold")).toBe("bold");
  });
  test("then classic", () => {
    expect(pickRecurringTemplate(undefined, undefined)).toBe("classic");
    expect(pickRecurringTemplate("neon", "neon")).toBe("classic");
  });
});
