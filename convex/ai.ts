import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/auth";
import { mergeConversationHistory } from "./lib/chatConversations";

export const createConversation = mutation({
  args: { conversationId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const existing = await ctx.db
      .query("chatConversations")
      .withIndex("by_user_conversation", (q) =>
        q.eq("userId", user._id).eq("conversationId", args.conversationId)
      )
      .unique();

    if (existing) {
      return {
        conversationId: existing.conversationId,
        title: existing.title,
        lastAt: existing.lastAt,
        messageCount: existing.messageCount,
      };
    }

    const conversation = {
      userId: user._id,
      conversationId: args.conversationId,
      title: "New conversation",
      lastAt: Date.now(),
      messageCount: 0,
    };
    await ctx.db.insert("chatConversations", conversation);
    return {
      conversationId: conversation.conversationId,
      title: conversation.title,
      lastAt: conversation.lastAt,
      messageCount: conversation.messageCount,
    };
  },
});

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
    const runId = await ctx.db.insert("aiRuns", {
      ...args,
      userId: user._id,
      kind: "chat",
    });

    const conversation = await ctx.db
      .query("chatConversations")
      .withIndex("by_user_conversation", (q) =>
        q.eq("userId", user._id).eq("conversationId", args.conversationId)
      )
      .unique();
    const lastAt = Date.now();
    if (conversation) {
      await ctx.db.patch(conversation._id, {
        title: conversation.messageCount === 0 && args.input.trim() ? args.input : conversation.title,
        lastAt,
        messageCount: conversation.messageCount + 1,
      });
    } else {
      await ctx.db.insert("chatConversations", {
        userId: user._id,
        conversationId: args.conversationId,
        title: args.input.trim() || "New conversation",
        lastAt,
        messageCount: 1,
      });
    }

    return runId;
  },
});

/** Every chat the user has had, including legacy run-only conversations. */
export const listConversations = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const [conversations, runs] = await Promise.all([
      ctx.db
        .query("chatConversations")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect(),
      ctx.db
        .query("aiRuns")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .order("desc")
        .take(500),
    ]);

    return mergeConversationHistory(
      conversations.map((conversation) => ({
        conversationId: conversation.conversationId,
        title: conversation.title,
        lastAt: conversation.lastAt,
        messageCount: conversation.messageCount,
      })),
      runs,
    );
  },
});
