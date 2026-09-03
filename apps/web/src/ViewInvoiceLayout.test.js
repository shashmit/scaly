import { expect, test } from "bun:test";
import * as viewInvoiceModule from "./ViewInvoice";

test("puts every side-panel action row beside the close button", () => {
  expect(typeof viewInvoiceModule.invoiceActionPlacement).toBe("function");
  expect(viewInvoiceModule.invoiceActionPlacement?.(true, true, "owner")).toBe("header");
  expect(viewInvoiceModule.invoiceActionPlacement?.(true, false, "owner")).toBe("header");
  expect(viewInvoiceModule.invoiceActionPlacement?.(true, true, "received")).toBe("header");
  expect(viewInvoiceModule.invoiceActionPlacement?.(false, true, "owner")).toBe("toolbar");
});
