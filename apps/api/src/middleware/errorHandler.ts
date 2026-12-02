import { Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { ACCOUNT_DELETED, isDeletedAccountError } from "../../../../convex/lib/account";
import { describeError, logError } from "../lib/log";

/**
 * Tags every request with an id, returned as `x-request-id`. A failed request
 * logs the same id, so a user quoting it from an error message leads straight
 * to the log line.
 */
export function requestId(req: Request, res: Response, next: NextFunction) {
  const id = randomUUID();
  (req as Request & { requestId?: string }).requestId = id;
  res.setHeader("x-request-id", id);
  next();
}

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
) {
  // A deletion racing an already-authenticated request still returns a clear
  // forbidden response, without exposing the Convex request/stack wrapper.
  if (isDeletedAccountError(err)) {
    return res.status(403).json({ error: "This account has been deleted.", details: { code: ACCOUNT_DELETED } });
  }
  const id = (req as Request & { requestId?: string }).requestId;
  const context = {
    requestId: id,
    method: req.method,
    path: req.originalUrl.split("?")[0],
    userId: (req as Request & { clerkUserId?: string }).clerkUserId,
  };

  if (err instanceof ApiError) {
    // Expected refusals (401, 404, validation) are not incidents; only log
    // the ones that mean the server itself is unhealthy.
    if (err.statusCode >= 500) logError("api_error", { ...context, status: err.statusCode, error: describeError(err) });
    return res.status(err.statusCode).json({
      error: err.message,
      details: err.details,
    });
  }

  // A Convex function threw on purpose (ownership, validation, a business
  // rule). The useful sentence is after "Uncaught Error:"; the request id and
  // stack around it are noise to the person reading the toast. These are the
  // caller's mistake, so 400, not 500.
  const ruleError = /Uncaught Error: ([^\n]+)/.exec(err.message);
  if (ruleError) {
    return res.status(400).json({ error: ruleError[1].trim() });
  }

  // Convex infrastructure errors
  if (err.message.includes("Convex")) {
    logError("api_error", { ...context, status: 502, error: describeError(err) });
    return res.status(502).json({
      error: "Backend service error",
      message: err.message,
      requestId: id,
    });
  }

  // Default error
  logError("api_error", { ...context, status: 500, error: describeError(err) });
  res.status(500).json({
    error: "Internal server error",
    message: process.env.NODE_ENV === "development" ? err.message : undefined,
    requestId: id,
  });
}
