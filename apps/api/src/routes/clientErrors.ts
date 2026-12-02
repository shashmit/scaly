import { Router, type NextFunction, type Request, type Response } from "express";
import { verifyToken } from "@clerk/clerk-sdk-node";
import { ApiError } from "../middleware/errorHandler";
import { clip, logError } from "../lib/log";

/**
 * Receives uncaught errors from signed-in browsers and writes each as one
 * structured log line. It only verifies the token: no account lookup and no
 * database call, so a browser stuck in an error loop cannot load the backend.
 */
const router = Router();

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const recent = new Map<string, { start: number; count: number }>();

/** Per-user cap. Held in memory, so it is per server instance: a brake, not a quota. */
export function allowReport(userId: string, now = Date.now()): boolean {
  const entry = recent.get(userId);
  if (!entry || now - entry.start >= WINDOW_MS) {
    if (recent.size > 5000) recent.clear();
    recent.set(userId, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_PER_WINDOW;
}

async function verifiedUser(req: Request, _res: Response, next: NextFunction) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const header = req.headers.authorization;
  if (!secretKey) return next(new ApiError(503, "Server is not configured: CLERK_SECRET_KEY is missing"));
  if (!header?.startsWith("Bearer ")) return next(new ApiError(401, "Missing bearer token"));
  try {
    const payload = await verifyToken(header.slice("Bearer ".length).trim(), { secretKey });
    if (!payload.sub) return next(new ApiError(401, "Token has no subject"));
    (req as Request & { clerkUserId?: string }).clerkUserId = payload.sub;
    next();
  } catch {
    next(new ApiError(401, "Invalid or expired token"));
  }
}

router.post("/", verifiedUser, (req, res) => {
  const userId = (req as Request & { clerkUserId?: string }).clerkUserId!;
  if (!allowReport(userId)) return res.status(429).end();
  const body = (req.body ?? {}) as Record<string, unknown>;
  logError("web_error", {
    source: "web",
    userId,
    kind: clip(body.kind, 20),
    message: clip(body.message, 1000),
    stack: clip(body.stack, 4000),
    path: clip(body.path, 300),
    userAgent: clip(req.headers["user-agent"], 200),
  });
  res.status(204).end();
});

export { router as clientErrorsRouter };
