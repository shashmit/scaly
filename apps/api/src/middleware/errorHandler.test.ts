import { afterAll, beforeAll, expect, test } from "bun:test";
import express from "express";
import { z } from "zod";
import type { Server } from "node:http";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import { ApiError, errorHandler, requestId } from "./errorHandler";

/**
 * Drives the real Convex HTTP client against a stand-in that answers the way a
 * production deployment does: the message is redacted, only errorData survives.
 */
let convexServer: ReturnType<typeof Bun.serve>;
let server: Server;
let base = "";
let reply: Record<string, unknown> = {};

beforeAll(async () => {
  convexServer = Bun.serve({ port: 0, fetch: () => Response.json(reply, { status: 560 }) });
  const convex = new ConvexHttpClient(`http://127.0.0.1:${convexServer.port}`, { logger: false });
  const app = express();
  app.use(requestId);
  app.use(express.json({ limit: "1kb" }));
  app.post("/convex", (_req, _res, next) => { convex.mutation(api.users.ensure, {}).catch(next); });
  app.post("/zod", (req, res, next) => {
    try { res.json(z.object({ lineItems: z.array(z.object({ unitPriceCents: z.number().int() })) }).parse(req.body)); }
    catch (error) { next(new ApiError(400, "Validation error", (error as z.ZodError).errors)); }
  });
  app.use(errorHandler);
  await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => { convexServer.stop(true); server.close(); });

const post = async (path: string, body: string) => {
  const response = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  return { status: response.status, body: await response.json() as any };
};

test("a rule refused by a production deployment reaches the person as a 400 with its reason", async () => {
  reply = { status: "error", errorMessage: "[Request ID: abc] Server Error", errorData: "Invoice number INV-0005 is already in use" };
  expect(await post("/convex", "{}")).toEqual({ status: 400, body: { error: "Invoice number INV-0005 is already in use" } });
});

test("an unexpected production failure stays a 500 with nothing leaked", async () => {
  reply = { status: "error", errorMessage: "[Request ID: abc] Server Error" };
  const logged = console.error;
  console.error = () => {};
  try {
    const result = await post("/convex", "{}");
    expect(result.status).toBe(500);
    expect(result.body.error).toBe("Internal server error");
  } finally { console.error = logged; }
});

test("a deleted account is still a 403", async () => {
  reply = { status: "error", errorMessage: "[Request ID: abc] Server Error", errorData: { code: "ACCOUNT_DELETED", message: "This account has been deleted." } };
  expect((await post("/convex", "{}")).status).toBe(403);
});

test("malformed and oversized bodies are the caller's error", async () => {
  expect((await post("/zod", "{nope")).status).toBe(400);
  expect((await post("/zod", JSON.stringify({ pad: "x".repeat(2000) }))).status).toBe(413);
});

test("a validation failure names the field", async () => {
  const result = await post("/zod", JSON.stringify({ lineItems: [{ unitPriceCents: 1.5 }] }));
  expect(result.status).toBe(400);
  expect(result.body.error).toBe("Check the line items 1 unit price: Expected integer, received float");
});
