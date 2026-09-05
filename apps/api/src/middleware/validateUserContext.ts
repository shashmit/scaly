import { Request, Response, NextFunction } from "express";
import { verifyToken } from "@clerk/clerk-sdk-node";
import type { ConvexHttpClient } from "convex/browser";
import { convexForToken } from "../lib/convex";
import { api } from "../../../../convex/_generated/api";
import { ApiError } from "./errorHandler";
import { ACCOUNT_DELETED, isDeletedAccountError } from "../../../../convex/lib/account";

export interface UserRequest extends Request {
  /** Convex client bound to this caller's verified identity. */
  convex?: ConvexHttpClient;
  /** Clerk user id from the verified token (`sub`). */
  clerkUserId?: string;
}

const secretKey = process.env.CLERK_SECRET_KEY;

/**
 * Authenticates the request and attaches an identity-bound Convex client.
 *
 * The client sends a Clerk JWT minted from the "convex" template, so the SAME
 * token authenticates here and at Convex. Convex verifies it independently (see
 * convex/auth.config.ts) and every function derives the user from it, which is
 * why no route passes a userId any more — there is nothing left for a caller to
 * forge.
 *
 * Replaces ClerkExpressRequireAuth, which threw an error shape the error handler
 * did not recognise, so every unauthenticated request returned 500 instead of
 * 401.
 */
export const validateUserContext = async (
  req: UserRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    if (!secretKey) {
      return next(
        new ApiError(503, "Server is not configured: CLERK_SECRET_KEY is missing")
      );
    }

    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      return next(new ApiError(401, "Missing bearer token"));
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      return next(new ApiError(401, "Missing bearer token"));
    }

    let clerkUserId: string;
    try {
      const payload = await verifyToken(token, { secretKey });
      if (!payload.sub) {
        return next(new ApiError(401, "Token has no subject"));
      }
      clerkUserId = payload.sub;
    } catch {
      // Deliberately not forwarding the verifier's message — it can describe key
      // material and token internals.
      return next(new ApiError(401, "Invalid or expired token"));
    }

    const convex = convexForToken(token);

    // Provision on first request so a valid identity never 404s. Convex derives
    // the Clerk id, name and email from the token itself, so this cannot be used
    // to create or modify anyone else's account.
    try {
      // Deletion authenticates its own existing user and is retry-safe even
      // after the tombstone has been written. It must not provision an account.
      if (!(req.method === "DELETE" && req.originalUrl.split("?")[0] === "/api/users/me")) {
        await convex.mutation(api.users.ensure, {});
      }
    } catch (err: any) {
      if (isDeletedAccountError(err)) return next(new ApiError(403, "This account has been deleted.", { code: ACCOUNT_DELETED }));
      return next(
        new ApiError(
          502,
          `Could not resolve the account for this identity: ${err?.message ?? "unknown error"}`
        )
      );
    }

    req.convex = convex;
    req.clerkUserId = clerkUserId;
    next();
  } catch (err) {
    next(err);
  }
};
