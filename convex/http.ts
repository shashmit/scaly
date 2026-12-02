import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { verifySvixSignature } from "./lib/svix";
import { parseClerkProfile } from "./lib/clerkProfile";
import { parseMcpKey } from "../shared/mcpKey";
import type { McpRequest } from "./mcp";

const http = httpRouter();

http.route({
  path: "/mcp-data",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const key = parseMcpKey(request.headers.get("authorization"));
    if (!key) return new Response(null, { status: 401 });

    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
    const input = await request.json().catch(() => null);
    if (!input || typeof input !== "object" || Array.isArray(input)) return new Response(null, { status: 400 });

    // The internal function validates the request against its tool union.
    const result = await ctx.runQuery(internal.mcp.read, { digest, request: input as McpRequest });
    if (result.status !== 200) return new Response(null, { status: result.status });
    return Response.json("data" in result ? result.data : {}, { headers: { "Cache-Control": "no-store" } });
  }),
});

http.route({
  path: "/clerk-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const payloadString = await request.text();

    const secret = process.env.CLERK_WEBHOOK_SECRET;
    if (!secret) {
      // Fail closed. Accepting unsigned payloads because the secret is missing
      // is what made this endpoint an unauthenticated way to create and delete
      // user records.
      console.error("CLERK_WEBHOOK_SECRET is not set; rejecting webhook");
      return new Response("Webhook not configured", { status: 500 });
    }

    const verification = await verifySvixSignature({
      body: payloadString,
      secret,
      svixId: request.headers.get("svix-id"),
      svixTimestamp: request.headers.get("svix-timestamp"),
      svixSignature: request.headers.get("svix-signature"),
    });

    if (!verification.ok) {
      console.error(`Rejected Clerk webhook: ${verification.reason}`);
      return new Response("Invalid signature", { status: 401 });
    }

    try {
      const result = JSON.parse(payloadString);
      const type = result.type;
      const data = result.data;

      switch (type) {
        case "user.created":
        case "user.updated":
          await ctx.runMutation(internal.users.upsertFromClerk, parseClerkProfile(data, data.id));
          break;
        case "user.deleted":
          await ctx.runMutation(internal.users.deleteFromClerk, {
            clerkUserId: data.id,
          });
          break;
      }

      return new Response(null, { status: 200 });
    } catch (err) {
      console.error(err);
      return new Response("Webhook Error", { status: 400 });
    }
  }),
});

export default http;
