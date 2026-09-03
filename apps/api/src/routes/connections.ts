import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";

const router = Router();

// Codes are the only secret in this flow, so guessing is throttled per user.
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 10;
const attempts = new Map<string, number[]>();

function tooManyAttempts(userId: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  attempts.set(userId, recent);
  return recent.length > MAX_ATTEMPTS;
}

const connectSchema = z.object({
  code: z.string().min(1).max(40),
  businessId: z.string().optional(),
});

router.post("/", async (req: UserRequest, res, next) => {
  try {
    if (tooManyAttempts(req.clerkUserId!)) {
      throw new ApiError(429, "Too many attempts. Try again in a minute.");
    }
    const data = connectSchema.parse(req.body);
    const result = await req.convex!.mutation(api.connections.connect, {
      code: data.code,
      businessId: data.businessId as any,
    });
    res.status(result.alreadyConnected ? 200 : 201).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) next(new ApiError(400, "Validation error", error.errors));
    else next(error);
  }
});

router.get("/", async (req: UserRequest, res, next) => {
  try {
    const connections = await req.convex!.query(api.connections.listMine, {});
    res.json({ connections });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.connections.revoke, { connectionId: req.params.id as any });
    res.json({ message: "Disconnected" });
  } catch (error) {
    next(error);
  }
});

export { router as connectionsRouter };
