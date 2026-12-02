import { Router } from "express";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";

const router = Router();

// Get dashboard metrics
router.get("/metrics", async (req: UserRequest, res, next) => {
  try {
    const dashboard = await req.convex!.query(api.invoices.getDashboardKpis, {
    });
    
    res.json(dashboard);
  } catch (error) {
    next(error);
  }
});

// Get revenue analytics. The dashboard KPIs are served by /metrics; this route
// used to recompute them on every call only to attach a field nothing read.
router.get("/analytics", async (req: UserRequest, res, next) => {
  try {
    res.json(await req.convex!.query(api.payments.getRevenueAnalyticsComputed, {}));
  } catch (error) {
    next(error);
  }
});

export { router as dashboardRouter };
