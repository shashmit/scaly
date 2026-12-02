import express from "express";
import cors from "cors";
import { customersRouter } from "./routes/customers";
import { businessesRouter } from "./routes/businesses";
import { connectionsRouter } from "./routes/connections";
import { invoicesRouter } from "./routes/invoices";
import { documentsRouter } from "./routes/documents";
import { recurringRouter } from "./routes/recurring";
import { paymentsRouter } from "./routes/payments";
import { dashboardRouter } from "./routes/dashboard";
import { usersRouter } from "./routes/users";
import { aiRouter } from "./routes/ai";
import { clientErrorsRouter } from "./routes/clientErrors";
import { mcpRouter, mcpKeyRouter } from "./routes/mcp";
import { errorHandler, requestId } from "./middleware/errorHandler";
import { validateUserContext } from "./middleware/validateUserContext";

const app = express();

app.use("/api/mcp", requestId, mcpRouter);
app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173",
  credentials: true,
  exposedHeaders: ["x-request-id"],
}));
app.use(requestId);
// Invoice attachments are parsed only after authentication, with a bounded body.
app.use("/api/ai", validateUserContext, express.json({ limit: "6mb" }), aiRouter);
app.use(express.json());

app.get(["/health", "/api/health"], (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Browser error reports: token-verified only, small body, no database call.
app.use("/api/client-errors", clientErrorsRouter);
app.use("/api/customers", validateUserContext, customersRouter);
app.use("/api/businesses", validateUserContext, businessesRouter);
app.use("/api/connections", validateUserContext, connectionsRouter);
app.use("/api/invoices", validateUserContext, invoicesRouter);
app.use("/api/documents", validateUserContext, documentsRouter);
app.use("/api/recurring", validateUserContext, recurringRouter);
app.use("/api/payments", validateUserContext, paymentsRouter);
app.use("/api/dashboard", validateUserContext, dashboardRouter);
app.use("/api/users", validateUserContext, usersRouter);
app.use("/api/mcp-key", validateUserContext, mcpKeyRouter);

app.use(errorHandler);

export default app;
