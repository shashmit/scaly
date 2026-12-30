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
