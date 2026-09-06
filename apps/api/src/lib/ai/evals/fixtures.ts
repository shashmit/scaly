import { jsPDF } from "jspdf";
import { PDF_FONT } from "../../../../../../shared/pdf/font";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

export const fixtureDirectory = new URL("../../../../../../.qa-artifacts/fixtures/", import.meta.url).pathname;
export const fixtureSpecs = [
  { id: "rupee", symbol: "₹", currency: "INR" },
  { id: "euro", symbol: "€", currency: "EUR" },
  { id: "ambiguous-dollar", symbol: "$", currency: null },
] as const;

/** Symbols are deliberately the ONLY currency evidence in these documents. */
export function generateFixtures() {
  mkdirSync(fixtureDirectory, { recursive: true });
  for (const fixture of fixtureSpecs) {
    const document = new jsPDF();
    document.addFileToVFS("qa-noto.ttf", PDF_FONT);
    document.addFont("qa-noto.ttf", "qa-noto", "normal");
    document.setFont("qa-noto");
    document.setFontSize(22);
    document.text("INVOICE", 20, 25);
    document.setFontSize(11);
    document.text([
      "SYNTHETIC QA DOCUMENT - no real people or transactions",
      "From: Scaly QA Studio",
      "Bill to: Scaly QA Customer",
      "Invoice: QA-001",
      "Issue date: 2026-09-01    Due date: 2026-09-30",
      "",
      `Design service    Quantity: 1    Unit price: ${fixture.symbol} 1,250.00`,
      `Subtotal: ${fixture.symbol} 1,250.00`,
      `Tax: ${fixture.symbol} 0.00`,
      `Total: ${fixture.symbol} 1,250.00`,
    ], 20, 42, { lineHeightFactor: 1.8 });
    const path = join(fixtureDirectory, `${fixture.id}.pdf`);
    writeFileSync(path, Buffer.from(document.output("arraybuffer")));
    const render = spawnSync("pdftoppm", ["-scale-to", "1400", "-singlefile", "-png", path, join(fixtureDirectory, fixture.id)], { stdio: "ignore" });
    if (render.status !== 0) throw new Error("Fixture rendering requires pdftoppm (Poppler).");
  }
}

if (import.meta.main) {
  generateFixtures();
  console.log("Generated 3 synthetic PDFs and 3 PNGs in .qa-artifacts/fixtures.");
}
