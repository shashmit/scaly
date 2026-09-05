import { expect, test } from "bun:test";
import express from "express";
import { convexTest } from "convex-test";
import schema from "../../../../convex/schema";
import { api } from "../../../../convex/_generated/api";
import { createUsersRouter } from "./users";
import { ApiError } from "../middleware/errorHandler";

test("DELETE /me validates confirmation and retries retain the same soft-deleted record", async () => {
  const backend = convexTest(schema, {
    "./_generated/server.ts": () => import("../../../../convex/_generated/server"),
    "./users.ts": () => import("../../../../convex/users"),
  });
  const owner = backend.withIdentity({ subject: "http-delete", name: "Synthetic", email: "synthetic@example.test" });
  const user = await owner.mutation(api.users.ensure, {});
  const app = express();
  app.use(express.json());
  // The JWT verification boundary is supplied a synthetic authenticated client;
  // the real route and Convex mutation still perform their own validation.
  app.use((req, _res, next) => { (req as any).convex = owner; (req as any).clerkUserId = "http-delete"; next(); });
  const deletedIdentities: string[] = [];
  app.use("/api/users", createUsersRouter(async id => {
    expect((await backend.run(ctx => ctx.db.get(user._id)))?.deletedAt).toBeTruthy();
    deletedIdentities.push(id);
    if (deletedIdentities.length === 1) throw { status: 503 };
    if (deletedIdentities.length > 2) throw { status: 404 };
  }));
  app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof ApiError ? error.statusCode : 400).json({ error: error.message });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const port = (server.address() as { port: number }).port;
  const remove = (confirmation: string) => fetch(`http://127.0.0.1:${port}/api/users/me`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation }) });
  try {
    expect((await remove("delete")).status).toBe(400);
    expect((await backend.run(ctx => ctx.db.get(user._id)))?.deletedAt).toBeUndefined();
    expect(deletedIdentities).toEqual([]);
    expect((await remove("delete my account")).status).toBe(503);
    expect((await backend.run(ctx => ctx.db.get(user._id)))?.deletedAt).toBeTruthy();
    const response = await remove("delete my account");
    expect(response.status).toBe(200);
    const first = await response.json() as { deletedAt: string };
    const retry = await remove("delete my account");
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(first);
    expect((await backend.run(ctx => ctx.db.get(user._id)))?.deletedAt).toBe(first.deletedAt);
    expect(deletedIdentities).toEqual(["http-delete", "http-delete", "http-delete"]);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
