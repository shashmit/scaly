import { action, internalMutation, query, mutation } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { fetchClerkProfile } from "./lib/clerkProfile";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { ensureUser, getUser, requireUser } from "./lib/auth";
import { invoiceTemplateValidator, type InvoiceTemplateId } from "./lib/invoiceTemplate";
import { validateCurrency } from "./lib/finance";
import { DELETE_ACCOUNT_CONFIRMATION } from "./lib/account";

/** The signed-in user, derived from the verified token. */
export const me = query({
  args: {},
  handler: async (ctx) => await getUser(ctx),
});

/** Public callers supply only editable fields; identity and mirror data are server-derived. */
export const syncProfile = action({
  args: {
    firstName: v.optional(v.string()), lastName: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Doc<"users">> => {
    const user = await ctx.runQuery(api.users.me, {});
    if (!user) throw new ConvexError("Account unavailable.");
    const secret = process.env.CLERK_SECRET_KEY;
    if (!secret) throw new ConvexError("Profile updates are not configured. Contact support.");
    const profile = await fetchClerkProfile(user.clerkUserId, args, secret);
    try { await ctx.runMutation(internal.users.upsertFromClerk, profile); }
    catch { throw new ConvexError("Your profile changed at the sign-in provider, but Scaly could not sync it. Reload your profile to retry syncing."); }
    const saved = await ctx.runQuery(api.users.me, {});
    if (!saved) throw new ConvexError("Account unavailable.");
    return saved;
  },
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

/** Retain the row as a tombstone so provisioning cannot recreate the account. */
export const softDelete = mutation({
  args: { confirmation: v.string() },
  handler: async (ctx, args) => {
    if (args.confirmation !== DELETE_ACCOUNT_CONFIRMATION) throw new ConvexError(`Type "${DELETE_ACCOUNT_CONFIRMATION}" exactly to confirm.`);
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    const user = await ctx.db.query("users").withIndex("by_clerk_id", q => q.eq("clerkUserId", identity.subject)).unique();
    if (!user) throw new ConvexError("Account not found");
    const deletedAt = user.deletedAt ?? new Date().toISOString();
    if (user.deletedAt === undefined) await ctx.db.patch(user._id, { deletedAt });
    return { deletedAt };
  },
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
    onboardingCustomerSkipped: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const updates: {
      defaultCurrency?: string;
      dashboardLayout?: string[];
      theme?: string;
      defaultBusinessId?: Id<"businesses">;
      defaultInvoiceTemplate?: InvoiceTemplateId;
      onboardingCustomerSkipped?: boolean;
    } = {};
    if (args.defaultCurrency !== undefined) {
      updates.defaultCurrency = validateCurrency(args.defaultCurrency);
    }
    if (args.dashboardLayout !== undefined) {
      updates.dashboardLayout = args.dashboardLayout;
    }
    if (args.theme !== undefined) updates.theme = args.theme;
    if (args.defaultBusinessId !== undefined) {
      const business = await ctx.db.get(args.defaultBusinessId);
      if (!business || business.userId !== user._id) throw new ConvexError("Business not found or access denied");
      if (business.archived) throw new ConvexError("Cannot default to an archived business");
      updates.defaultBusinessId = args.defaultBusinessId;
    }
    if (args.defaultInvoiceTemplate !== undefined) {
      updates.defaultInvoiceTemplate = args.defaultInvoiceTemplate;
    }
    if (args.onboardingCustomerSkipped !== undefined) {
      updates.onboardingCustomerSkipped = args.onboardingCustomerSkipped;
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
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    profileUpdatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkUserId", args.clerkUserId))
      .unique();

    if (existing) {
      if (existing.deletedAt !== undefined) return existing._id;
      if (existing.profileUpdatedAt !== undefined && (args.profileUpdatedAt === undefined || args.profileUpdatedAt < existing.profileUpdatedAt)) return existing._id;
      await ctx.db.patch(existing._id, {
        name: args.name,
        email: args.email,
        firstName: args.firstName,
        lastName: args.lastName,
        imageUrl: args.imageUrl,
        profileUpdatedAt: args.profileUpdatedAt,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      name: args.name,
      email: args.email,
      clerkUserId: args.clerkUserId,
      firstName: args.firstName,
      lastName: args.lastName,
      imageUrl: args.imageUrl,
      profileUpdatedAt: args.profileUpdatedAt,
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

    if (existing && existing.deletedAt === undefined) {
      await ctx.db.patch(existing._id, { deletedAt: new Date().toISOString() });
    }
  },
});
