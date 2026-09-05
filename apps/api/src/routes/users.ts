import { Router } from "express";
import { clerkClient } from "@clerk/clerk-sdk-node";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";
import { INVOICE_TEMPLATE_IDS } from "../../../../convex/lib/invoiceTemplate";
import { DELETE_ACCOUNT_CONFIRMATION } from "../../../../convex/lib/account";

export function createUsersRouter(deleteClerkUser: (id: string) => Promise<unknown> = id => clerkClient.users.deleteUser(id)) {
const router = Router();

const profileSchema = z.object({
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
}).strict();

router.patch("/me/profile", async (req: UserRequest, res, next) => {
  try {
    const changes = profileSchema.parse(req.body);
    res.json({ user: await req.convex!.action(api.users.syncProfile, changes) });
  } catch (error) {
    next(error instanceof z.ZodError ? new ApiError(400, "Invalid profile. Only your first and last name can be changed.") : error);
  }
});

router.post("/me/profile/sync", async (req: UserRequest, res, next) => {
  try { res.json({ user: await req.convex!.action(api.users.syncProfile, {}) }); }
  catch (error) { next(error); }
});

router.delete("/me", async (req: UserRequest, res, next) => {
  try {
    const data = z.object({ confirmation: z.literal(DELETE_ACCOUNT_CONFIRMATION) }).strict().parse(req.body);
    if (!req.clerkUserId) throw new ApiError(401, "Unauthenticated");
    // Retain financial records and revoke app access before removing sign-in.
    // Always target the verified subject, never an email or a caller-supplied ID.
    const deleted = await req.convex!.mutation(api.users.softDelete, data);
    try {
      await deleteClerkUser(req.clerkUserId);
    } catch (error) {
      // A lost response or concurrent retry may have already removed this identity.
      if (!(error && typeof error === "object" && "status" in error && error.status === 404)) {
        throw new ApiError(503, "Scaly access is disabled, but sign-in account deletion could not finish. Retry to finish deletion and reuse your email.", { code: "ACCOUNT_DELETION_PENDING" });
      }
    }
    res.json(deleted);
  } catch (error) {
    next(error instanceof z.ZodError ? new ApiError(400, `Type "${DELETE_ACCOUNT_CONFIRMATION}" exactly to confirm.`) : error);
  }
});

const updateSettingsSchema = z.object({
  defaultCurrency: z.string().length(3).optional(),
  dashboardLayout: z.array(z.string()).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  // Sender details moved to /api/businesses; this only picks the default sender.
  defaultBusinessId: z.string().optional(),
  defaultInvoiceTemplate: z.enum(INVOICE_TEMPLATE_IDS).optional(),
  onboardingCustomerSkipped: z.boolean().optional(),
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
      onboardingCustomerSkipped: data.onboardingCustomerSkipped,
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

return router;
}

export const usersRouter = createUsersRouter();
