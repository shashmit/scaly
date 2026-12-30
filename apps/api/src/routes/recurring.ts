import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { INVOICE_TEMPLATE_IDS } from "../../../../convex/lib/invoiceTemplate";
import { DEFAULT_CURRENCY, dateOnly, SUPPORTED_CURRENCIES } from "../../../../convex/lib/finance";

const router = Router();

// YYYY-MM-DD, and a real calendar date. These strings are written straight to
// recurringInvoices.nextRunDate, which the daily cron parses — an unparseable
// value used to break invoice generation for every user, not just this one.
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((value) => { try { dateOnly(value); return true; } catch { return false; } }, {
    message: "Not a valid calendar date",
  });

const createRecurringSchema = z.object({
  customerId: z.string(),
  // Pinned onto the schedule so future occurrences can't switch sender when the
  // account default changes.
  businessId: z.string().optional(),
  template: z.enum(INVOICE_TEMPLATE_IDS).optional(),
  // Was `z.string().default("USD")` — an unvalidated currency reaches getRate(),
  // which returns 0 for anything it cannot find, silently zeroing the invoice in
  // every dashboard total.
  currency: z.enum(SUPPORTED_CURRENCIES).default(DEFAULT_CURRENCY),
  taxCents: z.number().int().nonnegative().optional(),
  discountCents: z.number().int().nonnegative().optional(),
  lineItems: z.array(z.object({
    description: z.string().min(1),
    quantity: z.number().positive(),
    unitPriceCents: z.number().int().nonnegative(),
  })).min(1, "At least one line item is required"),
  note: z.string().optional(),
  interval: z.enum(["weekly", "monthly", "quarterly", "biannually", "yearly"]),
  startDate: isoDate.optional(),
  generateFirstImmediately: z.boolean().optional(),
});

const updateRecurringSchema = z.object({
  interval: z.enum(["weekly", "monthly", "quarterly", "biannually", "yearly"]).optional(),
  nextRunDate: isoDate.optional(),
  status: z.enum(["active", "paused", "cancelled"]).optional(),
  note: z.string().optional(),
  customerId: createRecurringSchema.shape.customerId.optional(),
  businessId: createRecurringSchema.shape.businessId,
  template: createRecurringSchema.shape.template,
  currency: z.enum(SUPPORTED_CURRENCIES).optional(),
  taxCents: createRecurringSchema.shape.taxCents,
  discountCents: createRecurringSchema.shape.discountCents,
  lineItems: createRecurringSchema.shape.lineItems.optional(),
});

router.get("/", async (req: UserRequest, res, next) => {
  try {
    const recurring = await req.convex!.query(api.recurring.list, {
    });
    res.json({ recurring });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req: UserRequest, res, next) => {
  try {
    const data = createRecurringSchema.parse(req.body);
    
    const result = await req.convex!.mutation(api.recurring.create, {
      ...data,
      customerId: data.customerId as Id<"customers">,
      businessId: data.businessId as Id<"businesses"> | undefined,
    });
    
    // Result contains { recurringId, invoiceId }
    res.status(201).json({ ...result, message: "Recurring invoice scheduled successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

router.patch("/:id", async (req: UserRequest, res, next) => {
  try {
    const { id } = req.params;
    const data = updateRecurringSchema.parse(req.body);
    
    await req.convex!.mutation(api.recurring.update, {
      id: id as Id<"recurringInvoices">,
      ...data,
      customerId: data.customerId as Id<"customers"> | undefined,
      businessId: data.businessId as Id<"businesses"> | undefined,
    });
    
    res.json({ message: "Recurring invoice updated successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

// Bills the next occurrence now rather than waiting for the daily run.
router.post("/:id/generate", async (req: UserRequest, res, next) => {
  try {
    const result = await req.convex!.mutation(api.recurring.generateNow, {
      id: req.params.id as Id<"recurringInvoices">,
    });
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req: UserRequest, res, next) => {
  try {
    const { id } = req.params;
    
    await req.convex!.mutation(api.recurring.remove, {
      id: id as Id<"recurringInvoices">,
    });
    
    res.json({ message: "Recurring invoice deleted successfully" });
  } catch (error) {
    next(error);
  }
});

export const recurringRouter = router;
