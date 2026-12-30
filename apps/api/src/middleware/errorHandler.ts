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

/** "lineItems.0.unitPriceCents" -> "line items 1 unit price". */
function fieldName(path: Array<string | number>) {
  return path
    .map((part) => typeof part === "number" ? String(part + 1) : part.replace(/Cents$|Id$/, "").replace(/([A-Z])/g, " $1").toLowerCase())
    .join(" ");
}

/** Names the first field a zod check refused; "Validation error" alone tells nobody what to fix. */
function validationMessage(details: unknown): string | null {
  const issue = Array.isArray(details) ? details[0] : null;
  if (!issue || typeof issue.message !== "string" || !Array.isArray(issue.path)) return null;
  const field = fieldName(issue.path);
  return field ? `Check the ${field}: ${issue.message}` : issue.message;
}

/**
 * The sentence a Convex function refused with. Production strips the message
 * from a plain Error, so rules throw ConvexError and the text arrives as
 * `data`; a development deployment also spells it out in the message.
 */
function ruleMessage(err: Error): string | null {
  const data = (err as Error & { data?: unknown }).data;
  if (typeof data === "string" && data.trim()) return data.trim();
  const match = /Uncaught (?:Convex)?Error: ([^\n]+)/.exec(err.message);
  return match ? match[1].trim() : null;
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
      error: (err.message === "Validation error" && validationMessage(err.details)) || err.message,
      details: err.details,
    });
  }

  // A Convex function threw on purpose (ownership, validation, a business
  // rule). The request id and stack around the sentence are noise to the person
  // reading the toast. These are the caller's mistake, so 400, not 500.
  const refused = ruleMessage(err);
  if (refused) {
    return res.status(400).json({ error: refused });
  }

  // express.json() refusing the body: also the caller's mistake.
  const bodyError = (err as Error & { type?: string }).type;
  if (bodyError === "entity.too.large") return res.status(413).json({ error: "That request is too large." });
  if (bodyError === "entity.parse.failed") return res.status(400).json({ error: "The request body is not valid JSON." });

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
