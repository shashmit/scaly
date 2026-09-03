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

// Get revenue analytics
router.get("/analytics", async (req: UserRequest, res, next) => {
  try {
    const [analytics, dashboard] = await Promise.all([
      req.convex!.query(api.payments.getRevenueAnalyticsComputed, {
      }),
      req.convex!.query(api.invoices.getDashboardKpis, {
      }),
    ]);
    
    res.json({
      ...analytics,
      dashboardKpisByType: dashboard.kpisByType,
    });
  } catch (error) {
    next(error);
  }
});

export { router as dashboardRouter };
