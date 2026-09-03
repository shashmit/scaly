import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/auth";

export const listChatRuns = query({
  args: {
    conversationId: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("aiRuns")
      .withIndex("by_user_conversation", (q) =>
        q.eq("userId", user._id).eq("conversationId", args.conversationId)
      )
      .order("asc")
      .collect();
  },
});

export const createChatRun = mutation({
  args: {
    conversationId: v.string(),
    model: v.string(),
    input: v.string(),
    output: v.optional(v.string()),
    tokenUsage: v.optional(v.number()),
    status: v.union(v.literal("completed"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("aiRuns", {
      ...args,
      userId: user._id,
      kind: "chat",
    });
  },
});
