import { afterAll, expect, test } from "bun:test";
import express from "express";
import { getFunctionName } from "convex/server";
import { documentsRouter } from "./documents";
import { renderInvoicePdf, UnsupportedPdfTextError, type InvoiceDocument } from "../../../../shared/pdf/invoice";

const fixture: InvoiceDocument = {
  invoiceNumber: "SYNTHETIC-001", issueDate: "2026-09-01", dueDate: "2026-09-15",
  currency: "INR", template: "kami", fromName: "Synthetic Sender", customerName: "Synthetic Customer",
  lineItems: [{ description: "Café consultation", quantity: 2, unitPriceCents: 4250 }],
  taxCents: 100, discountCents: 50, totalCents: 8550,
};

async function extract(bytes: ArrayBuffer): Promise<string> {
  const child = Bun.spawn(["pdftotext", "-", "-"], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  child.stdin.write(bytes); child.stdin.end();
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  return output;
}

test("identical snapshots generate identical searchable bytes including the rupee glyph", async () => {
  const first = renderInvoicePdf(fixture).output("arraybuffer");
  expect(Buffer.from(first)).toEqual(Buffer.from(renderInvoicePdf(fixture).output("arraybuffer")));
  const text = await extract(first);
  for (const expected of ["SYNTHETIC-001", "Synthetic Sender", "Café consultation", "₹85.50"]) expect(text).toContain(expected);
});

test("all seven styles retain searchable text", async () => {
  for (const template of ["classic", "modern", "minimal", "bold", "ledger", "editorial", "kami"]) {
    expect(await extract(renderInvoicePdf({ ...fixture, template }).output("arraybuffer"))).toContain("Café consultation");
  }
});

test("long invoices paginate descriptions, notes, and totals without losing text", async () => {
  const invoice = { ...fixture, lineItems: Array.from({ length: 80 }, (_, i) => ({ description: `Service item ${i}`, quantity: 1, unitPriceCents: 100 })), note: "Long note ".repeat(800) + "FINAL NOTE MARKER" };
  const doc = renderInvoicePdf(invoice);
  expect(doc.getNumberOfPages()).toBeGreaterThan(3);
  const text = await extract(doc.output("arraybuffer"));
  for (let i = 0; i < 80; i++) expect(text).toContain(`Service item ${i}`);
  expect(text).toContain("FINAL NOTE MARKER");
  expect(text).toContain("₹85.50");
});

test("unsupported glyphs fail explicitly instead of silently disappearing", () => {
  expect(() => renderInvoicePdf({ ...fixture, customerName: "客户" })).toThrow(UnsupportedPdfTextError);
});

test("decimal quantities round half up and saved amounts override recomputation", async () => {
  const decimal = { ...fixture, totalCents: undefined, taxCents: 0, discountCents: 0,
    lineItems: [{ description: "Decimal rounding", quantity: 0.58, unitPriceCents: 25 }] };
  expect(await extract(renderInvoicePdf(decimal).output("arraybuffer"))).toContain("₹0.15");
  const saved = { ...decimal, lineItems: [{ ...decimal.lineItems[0], amountCents: 17 }] };
  const savedText = await extract(renderInvoicePdf(saved).output("arraybuffer"));
  expect(savedText).toContain("₹0.17");
  expect(savedText).not.toContain("₹0.15");
});

test("customer tax ID and GST remain distinct searchable snapshot fields", async () => {
  const text = await extract(renderInvoicePdf({ ...fixture, customerTaxId: "TAX-SYNTHETIC", customerGst: "GST-SYNTHETIC" }).output("arraybuffer"));
  expect(text).toContain("Tax ID: TAX-SYNTHETIC");
  expect(text).toContain("GST: GST-SYNTHETIC");
});

test("both font families preserve all supported currency symbols and large totals", async () => {
  for (const template of ["classic", "kami"]) {
    for (const [currency, symbol] of [["USD", "$"], ["EUR", "€"], ["GBP", "£"], ["INR", "₹"], ["JPY", "¥"], ["AUD", "AUD"], ["CAD", "CAD"], ["SGD", "SGD"]]) {
      const text = await extract(renderInvoicePdf({ ...fixture, currency, template, subtotalCents: 9000000000000000, totalCents: 9000000000000000 }).output("arraybuffer"));
      // A symbol sits against the figure; an alphabetic code is spaced from it.
      expect(text).toContain(/[A-Za-z]$/.test(symbol) ? `${symbol} 90,000,000,000,000.00` : `${symbol}90,000,000,000,000.00`);
    }
  }
});

const app = express();
const calls: string[] = [];
app.use((req: any, _res, next) => {
  if (req.headers["x-test-user"]) req.convex = { query: async (name: any) => {
    const functionName = getFunctionName(name); calls.push(functionName);
    if (req.headers["x-test-user"] === "owner" && functionName === "invoices:get") return fixture;
    if (req.headers["x-test-user"] === "recipient" && functionName === "invoices:getReceived") return fixture;
    return null;
  } };
  next();
});
app.use("/api/documents", documentsRouter);
app.use((error: any, _req: any, res: any, _next: any) => res.status(error.statusCode ?? 500).json({ error: error.message }));
const server = app.listen(0);
afterAll(() => server.close());
const url = () => `http://127.0.0.1:${(server.address() as any).port}/api/documents/invoices/synthetic/pdf`;

test("document endpoint permits owner and addressed recipient and returns a private PDF", async () => {
  for (const user of ["owner", "recipient"]) {
    calls.length = 0;
    const response = await fetch(url(), { headers: { "x-test-user": user } });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/pdf");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf"$/);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await extract(await response.arrayBuffer())).toContain("₹85.50");
    expect(calls).toEqual(user === "owner" ? ["invoices:get"] : ["invoices:get", "invoices:getReceived"]);
  }
});

test("document endpoint rejects anonymous and unrelated callers", async () => {
  expect((await fetch(url())).status).toBe(401);
  expect((await fetch(url(), { headers: { "x-test-user": "unrelated" } })).status).toBe(404);
});
