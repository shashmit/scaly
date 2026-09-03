import { internalMutation, query, mutation } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { ensureUser, getUser, requireUser } from "./lib/auth";
import { invoiceTemplateValidator, type InvoiceTemplateId } from "./lib/invoiceTemplate";

/** The signed-in user, derived from the verified token. */
export const me = query({
  args: {},
  handler: async (ctx) => await getUser(ctx),
});

/**
 * Provisions the signed-in user on first request and returns them. Replaces
 * `syncUser`, which accepted `clerkUserId`, `name` and `email` as arguments and
 * was public — so anyone could overwrite any user's name and email knowing only
 * their Clerk id, and could mint arbitrary user records.
 */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => await ensureUser(ctx),
});

export const updateSettings = mutation({
  args: {
    defaultCurrency: v.optional(v.string()),
    dashboardLayout: v.optional(v.array(v.string())),
    theme: v.optional(v.string()),
    // Sender details live in the `businesses` table now; this only picks which
    // one new invoices default to.
    defaultBusinessId: v.optional(v.id("businesses")),
    defaultInvoiceTemplate: v.optional(invoiceTemplateValidator),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const updates: {
      defaultCurrency?: string;
      dashboardLayout?: string[];
      theme?: string;
      defaultBusinessId?: Id<"businesses">;
      defaultInvoiceTemplate?: InvoiceTemplateId;
    } = {};
    if (args.defaultCurrency !== undefined) {
      updates.defaultCurrency = args.defaultCurrency;
    }
    if (args.dashboardLayout !== undefined) {
      updates.dashboardLayout = args.dashboardLayout;
    }
    if (args.theme !== undefined) updates.theme = args.theme;
    if (args.defaultBusinessId !== undefined) {
      updates.defaultBusinessId = args.defaultBusinessId;
    }
    if (args.defaultInvoiceTemplate !== undefined) {
      updates.defaultInvoiceTemplate = args.defaultInvoiceTemplate;
    }

    if (Object.keys(updates).length === 0) return;

    // Applied in one transaction so settings cannot be partially saved.
    await ctx.db.patch(user._id, updates);
  },
});

// --- Clerk webhook targets (internal: unreachable from any client) ---

export const upsertFromClerk = internalMutation({
  args: {
    clerkUserId: v.string(),
    name: v.string(),
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkUserId", args.clerkUserId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        email: args.email,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      name: args.name,
      email: args.email,
      clerkUserId: args.clerkUserId,
    });
  },
});

export const deleteFromClerk = internalMutation({
  args: { clerkUserId: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkUserId", args.clerkUserId))
      .unique();

    if (existing) {
      await ctx.db.delete(existing._id);
    }
  },
});
