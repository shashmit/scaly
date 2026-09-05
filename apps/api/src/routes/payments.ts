import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";

const router = Router();

const recordPaymentSchema = z.object({
  invoiceId: z.string(),
  amountCents: z.number().int().nonnegative(),
  withholdingCents: z.number().int().nonnegative().optional(),
  withholdingRate: z.number().min(0).max(100).optional(),
  withholdingBaseCents: z.number().int().nonnegative().optional(),
  operationId: z.string().min(1).max(200),
  paidAt: z.string(),
  method: z.string().optional(),
  reference: z.string().optional(),
});

// List payments for an invoice
router.get("/invoice/:invoiceId", async (req: UserRequest, res, next) => {
  try {
    const detail = await req.convex!.query(api.payments.detail, {
      invoiceId: req.params.invoiceId as Id<"invoices">,
    });
    
    res.json(detail);
  } catch (error) {
    next(error);
  }
});

// Record a payment
router.post("/", async (req: UserRequest, res, next) => {
  try {
    const data = recordPaymentSchema.parse(req.body);
    
    const paymentId = await req.convex!.mutation(api.payments.record, {
      ...data,
      invoiceId: data.invoiceId as Id<"invoices">,
    });
    
    res.status(201).json({ paymentId, message: "Payment recorded successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

export { router as paymentsRouter };

router.post("/report", async (req: UserRequest, res, next) => {
  try {
    const data = recordPaymentSchema.parse(req.body);
    const reportId = await req.convex!.mutation(api.payments.report, { ...data, invoiceId: data.invoiceId as Id<"invoices"> });
    res.status(201).json({ reportId });
  } catch (error) {
    next(error instanceof z.ZodError ? new ApiError(400, "Validation error", error.errors) : error);
  }
});
// Reports awaiting the signed-in issuer's confirmation. Registered before
// /reports/:id/:action so "pending" is never read as a report id.
router.get("/reports/pending", async (req: UserRequest, res, next) => {
  try {
    res.json({ reports: await req.convex!.query(api.payments.pendingReportsForIssuer, {}) });
  } catch (error) {
    next(error);
  }
});
for (const action of ["confirm", "reject"] as const) {
  router.post(`/reports/:id/${action}`, async (req: UserRequest, res, next) => {
    try {
      const { operationId } = z.object({ operationId: z.string().min(1).max(200) }).parse(req.body);
      const fn = action === "confirm" ? api.payments.confirmReport : api.payments.rejectReport;
      await req.convex!.mutation(fn, { reportId: req.params.id as Id<"paymentReports">, operationId });
      res.json({ message: action === "confirm" ? "Payment confirmed" : "Payment report rejected" });
    } catch (error) {
      next(error instanceof z.ZodError ? new ApiError(400, "Validation error", error.errors) : error);
    }
  });
}
