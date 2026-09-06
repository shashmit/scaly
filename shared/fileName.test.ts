import { expect, test } from "bun:test";
import { normalizeAttachmentName, uuidFileName } from "./fileName";

test("filenames use unique UUIDs and MIME-derived extensions", () => {
  for (const [mediaType, extension] of [
    ["application/pdf", "pdf"], ["image/png", "png"],
    ["image/jpeg", "jpg"], ["image/webp", "webp"],
  ] as const) {
    const name = uuidFileName(mediaType);
    expect(name).toMatch(new RegExp(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.${extension}$`));
    expect(uuidFileName(mediaType)).not.toBe(name);
    expect(normalizeAttachmentName(name, mediaType)).toBe(name);
  }
});

test("original names and incorrect extensions are replaced", () => {
  for (const original of ["original-invoice.pdf", "../../original.png", uuidFileName("image/png")]) {
    const name = normalizeAttachmentName(original, "application/pdf");
    expect(name).not.toBe(original);
    expect(name.endsWith(".pdf")).toBe(true);
    expect(name).not.toContain("original");
  }
});
