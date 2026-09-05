import { expect, test } from "bun:test";
import express from "express";
import { createUsersRouter } from "./users";
import { ApiError } from "../middleware/errorHandler";

test("profile route rejects identity and email overrides and forwards only editable fields", async () => {
  const app = express();
  app.use(express.json());
  const requests: unknown[] = [];
  app.use((req, _res, next) => {
    (req as any).convex = { action: async (_action: unknown, args: unknown) => { requests.push(args); return { name: "Ada Lovelace", email: "verified@example.test" }; } };
    next();
  });
  app.use("/api/users", createUsersRouter());
  app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(error instanceof ApiError ? error.statusCode : 500).json({ error: error.message }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/users/me/profile`;
  const patch = (body: unknown) => fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    expect((await patch({ firstName: "Ada", email: "attacker@example.test" })).status).toBe(400);
    expect((await patch({ clerkUserId: "other-user", firstName: "Ada" })).status).toBe(400);
    expect((await patch({ firstName: "Ada", image: { mimeType: "image/png", base64: "iVBORw0KGgo=" } })).status).toBe(400);
    expect(requests).toHaveLength(0);
    const saved = await patch({ firstName: "Ada", lastName: "Lovelace" });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ user: { name: "Ada Lovelace", email: "verified@example.test" } });
    expect(requests).toEqual([{ firstName: "Ada", lastName: "Lovelace" }]);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
