import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";

const router = Router();

// Caps mirror the customer route: long enough for real details, short enough
// that a pasted essay can't blow out the PDF layout.
const createBusinessSchema = z.object({
  name: z.string().min(1).max(120),
  address: z.string().max(400).optional(),
  billingAddress: z.string().max(400).optional(),
  shippingAddress: z.string().max(400).optional(),
  shippingSameAsBilling: z.boolean().optional(),
  email: z.string().max(160).optional(),
  phone: z.string().max(40).optional(),
  taxId: z.string().max(60).optional(),
  message: z.string().max(800).optional(),
  makeDefault: z.boolean().optional(),
});

const updateBusinessSchema = createBusinessSchema.omit({ makeDefault: true }).partial();

// List businesses (plus which one is the account default)
router.get("/", async (req: UserRequest, res, next) => {
  try {
    const result = await req.convex!.query(api.businesses.list, {
      includeArchived: req.query.includeArchived === "true",
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req: UserRequest, res, next) => {
  try {
    const data = createBusinessSchema.parse(req.body);
    const businessId = await req.convex!.mutation(api.businesses.create, data);
    res.status(201).json({ businessId, message: "Business created successfully" });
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
    const data = updateBusinessSchema.parse(req.body);
    await req.convex!.mutation(api.businesses.update, {
      businessId: req.params.id as any,
      ...data,
    });
    res.json({ message: "Business updated successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

router.post("/:id/default", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.businesses.setDefault, {
      businessId: req.params.id as any,
    });
    res.json({ message: "Default business updated" });
  } catch (error) {
    next(error);
  }
});

// Archive / restore. Preferred over deletion: past invoices reference the row.
router.post("/:id/code/regenerate", async (req: UserRequest, res, next) => {
  try {
    const result = await req.convex!.mutation(api.businesses.regenerateCode, {
      businessId: req.params.id as any,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.post("/:id/archive", async (req: UserRequest, res, next) => {
  try {
    const { archived } = z
      .object({ archived: z.boolean().default(true) })
      .parse(req.body ?? {});
    await req.convex!.mutation(api.businesses.archive, {
      businessId: req.params.id as any,
      archived,
    });
    res.json({ message: archived ? "Business archived" : "Business restored" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

// Hard delete — the Convex mutation refuses when invoices or schedules point here.
router.delete("/:id", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.businesses.remove, {
      businessId: req.params.id as any,
    });
    res.json({ message: "Business deleted successfully" });
  } catch (error) {
    next(error);
  }
});

export { router as businessesRouter };
