import { expect, test } from "bun:test";
import { chatRequestSchema, invoiceAttachmentSchema } from "./schemas";
import { invoiceFileError, MAX_INVOICE_FILE_BYTES } from "../../../../../shared/invoiceAttachment";

const pdf = { name: "synthetic.pdf", mediaType: "application/pdf", data: Buffer.from("%PDF-1.7\nSynthetic test only").toString("base64") } as const;

test("text-only chat remains valid and an invoice can accompany a message", () => {
  expect(chatRequestSchema.parse({ message: "Help with an invoice" }).attachment).toBeUndefined();
  expect(chatRequestSchema.parse({ message: "Analyze this invoice", attachment: pdf }).attachment).toEqual(pdf);
});

test("rejects MIME spoofing, malformed base64 and unsupported document types", () => {
  expect(invoiceAttachmentSchema.safeParse({ ...pdf, mediaType: "image/png" }).success).toBe(false);
  expect(invoiceAttachmentSchema.safeParse({ ...pdf, data: "https://example.com/private.pdf" }).success).toBe(false);
  expect(invoiceAttachmentSchema.safeParse({ ...pdf, mediaType: "text/html" }).success).toBe(false);
  expect(invoiceAttachmentSchema.safeParse({ ...pdf, data: Buffer.from("<html>not a pdf</html>").toString("base64") }).success).toBe(false);
});

test("accepts supported image signatures", () => {
  for (const [mediaType, bytes] of [
    ["image/png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])],
    ["image/jpeg", Buffer.from([255, 216, 255, 224])],
    ["image/webp", Buffer.from("RIFF0000WEBP")],
  ] as const) {
    expect(invoiceAttachmentSchema.safeParse({ name: "synthetic", mediaType, data: bytes.toString("base64") }).success).toBe(true);
  }
});

test("enforces the same file size boundary before reading and on the server", () => {
  expect(invoiceFileError({ size: 0, type: "application/pdf" })).toContain("empty");
  expect(invoiceFileError({ size: MAX_INVOICE_FILE_BYTES, type: "application/pdf" })).toBeNull();
  expect(invoiceFileError({ size: MAX_INVOICE_FILE_BYTES + 1, type: "application/pdf" })).toContain("too large");
  const bytes = Buffer.alloc(MAX_INVOICE_FILE_BYTES + 1, 32);
  bytes.write("%PDF-");
  expect(invoiceAttachmentSchema.safeParse({ ...pdf, data: bytes.toString("base64") }).success).toBe(false);
});
