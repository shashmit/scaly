import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";

const router = Router();

const createCustomerSchema = z.object({
  name: z.string().min(1),
  // "" clears a saved value; the edit form sends it for an emptied field.
  email: z.string().email().or(z.literal("")).optional(),
  phone: z.string().optional(),
  billingAddress: z.string().optional(),
  shippingAddress: z.string().optional(),
  taxId: z.string().optional(),
  gstNumber: z.string().optional(),
  paymentTermsDays: z.number().int().positive().optional(),
  currency: z.string().length(3).or(z.literal("")).optional(),
  // Whether each address prints on the invoice. Absent means show.
  showBillingAddress: z.boolean().optional(),
  showShippingAddress: z.boolean().optional(),
  // Free-text extra details printed under Bill To on the invoice.
  message: z.string().max(800).optional(),
});

const updateCustomerSchema = createCustomerSchema.partial();

// List customers
router.get("/", async (req: UserRequest, res, next) => {
  try {
    const search = req.query.search as string | undefined;
    const customers = await req.convex!.query(api.customers.list, {
      search,
    });
    res.json({ customers });
  } catch (error) {
    next(error);
  }
});

// Get customer by ID
router.get("/:id", async (req: UserRequest, res, next) => {
  try {
    const customer = await req.convex!.query(api.customers.get, {
      customerId: req.params.id as any,
    });
    
    if (!customer) {
      throw new ApiError(404, "Customer not found");
    }
    
    res.json({ customer });
  } catch (error) {
    next(error);
  }
});

// Create customer
router.post("/", async (req: UserRequest, res, next) => {
  try {
    const data = createCustomerSchema.parse(req.body);
    
    const customerId = await req.convex!.mutation(api.customers.create, {
      ...data,
    });
    
    res.status(201).json({ customerId, message: "Customer created successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

// Update customer
router.patch("/:id", async (req: UserRequest, res, next) => {
  try {
    const data = updateCustomerSchema.parse(req.body);
    
    await req.convex!.mutation(api.customers.update, {
      customerId: req.params.id as any,
      ...data,
    });
    
    res.json({ message: "Customer updated successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

// Delete customer
router.delete("/:id", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.customers.remove, {
      customerId: req.params.id as any,
    });
    
    res.json({ message: "Customer deleted successfully" });
  } catch (error) {
    next(error);
  }
});

export { router as customersRouter };
