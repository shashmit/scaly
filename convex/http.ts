import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { verifySvixSignature } from "./lib/svix";

const http = httpRouter();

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
          await ctx.runMutation(internal.users.upsertFromClerk, {
            clerkUserId: data.id,
            name: `${data.first_name ?? ""} ${data.last_name ?? ""}`.trim(),
            email: data.email_addresses?.[0]?.email_address || "",
          });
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
