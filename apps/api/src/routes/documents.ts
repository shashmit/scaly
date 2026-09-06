import { Router } from "express";
import { uuidFileName } from "../../../../shared/fileName";
import { api } from "../../../../convex/_generated/api";
import { renderInvoicePdf, UnsupportedPdfTextError } from "../../../../shared/pdf/invoice";
import { ApiError } from "../middleware/errorHandler";
import type { UserRequest } from "../middleware/validateUserContext";

export const documentsRouter = Router();

documentsRouter.get("/invoices/:id/pdf", async (req: UserRequest, res, next) => {
  try {
    if (!req.convex) throw new ApiError(401, "Authentication required");
    const args = { invoiceId: req.params.id as any };
    const invoice = await req.convex.query(api.invoices.get, args)
      ?? await req.convex.query(api.invoices.getReceived, args);
    if (!invoice) throw new ApiError(404, "Invoice not found");
    const document = renderInvoicePdf(invoice);
    const filename = uuidFileName("application/pdf");
    res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" });
    res.send(Buffer.from(document.output("arraybuffer")));
  } catch (error) {
    next(error instanceof UnsupportedPdfTextError ? new ApiError(422, error.message) : error);
  }
});
