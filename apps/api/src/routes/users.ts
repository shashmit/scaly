import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";
import { INVOICE_TEMPLATE_IDS } from "../../../../convex/lib/invoiceTemplate";

const router = Router();

const updateSettingsSchema = z.object({
  defaultCurrency: z.string().length(3).optional(),
  dashboardLayout: z.array(z.string()).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  // Sender details moved to /api/businesses; this only picks the default sender.
  defaultBusinessId: z.string().optional(),
  defaultInvoiceTemplate: z.enum(INVOICE_TEMPLATE_IDS).optional(),
});

// Get current user profile
router.get("/me", async (req: UserRequest, res, next) => {
  try {
    const user = await req.convex!.query(api.users.me, {});
    
    if (!user) {
      throw new ApiError(404, "User not found");
    }
    
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

// Update user settings
router.patch("/me/settings", async (req: UserRequest, res, next) => {
  try {
    const data = updateSettingsSchema.parse(req.body);

    // One transaction, so settings cannot be partially applied.
    await req.convex!.mutation(api.users.updateSettings, {
      defaultCurrency: data.defaultCurrency,
      dashboardLayout: data.dashboardLayout,
      theme: data.theme,
      defaultBusinessId: data.defaultBusinessId as any,
      defaultInvoiceTemplate: data.defaultInvoiceTemplate,
    });

    res.json({ message: "Settings updated successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

export { router as usersRouter };
