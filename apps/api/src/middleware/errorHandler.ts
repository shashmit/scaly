import { Request, Response, NextFunction } from "express";
import { ACCOUNT_DELETED, isDeletedAccountError } from "../../../../convex/lib/account";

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
  console.error("API Error:", err);

  if (err instanceof ApiError) {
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
    return res.status(502).json({
      error: "Backend service error",
      message: err.message,
    });
  }

  // Default error
  res.status(500).json({
    error: "Internal server error",
    message: process.env.NODE_ENV === "development" ? err.message : undefined,
  });
}
