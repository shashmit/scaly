import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { businessAddresses, validateBusinessAddresses } from "./lib/businessAddresses";
import { requireUser } from "./lib/auth";
import { generateConnectCode, formatConnectCode } from "./lib/connectCode";
import type { Doc, Id } from "./_generated/dataModel";
import type { GenericDatabaseReader, GenericDatabaseWriter } from "convex/server";
import type { DataModel } from "./_generated/dataModel";

type ReaderDb = GenericDatabaseReader<DataModel>;
type WriterDb = GenericDatabaseWriter<DataModel>;

/**
 * The sender ("From") for a new invoice, resolved server-side so every caller —
 * the invoice form, the REST API, recurring schedules and the AI agent — lands
 * on the same business instead of each inventing a default.
 *
 * Ownership is checked here rather than trusted from the argument: a business id
 * arrives from the client, and without this check anyone could invoice as
 * someone else's business.
 */
export async function resolveBusiness(
  db: ReaderDb,
  user: Doc<"users">,
  businessId?: Id<"businesses">
): Promise<Doc<"businesses">> {
  if (businessId) {
    const explicit = await db.get(businessId);
    if (!explicit || explicit.userId !== user._id) {
      throw new ConvexError("Business not found or access denied");
    }
    return explicit;
  }

  if (user.defaultBusinessId) {
    const preferred = await db.get(user.defaultBusinessId);
    // A dangling or archived default falls through rather than throwing, so a
    // stale pointer can't block invoicing.
    if (preferred && preferred.userId === user._id && !preferred.archived) {
      return preferred;
    }
  }

  const owned = await db
    .query("businesses")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .collect();
  const usable = owned.find((b) => !b.archived);
  if (!usable) {
    throw new ConvexError(
      "No sender business configured. Add one under Customers → Business before creating an invoice."
    );
  }
  return usable;
}

/**
 * The From block frozen onto an invoice. Written as a whole: a half-snapshot
 * that falls back to the live profile per field would print a sender that never
 * existed.
 */
export function businessSnapshot(business: Doc<"businesses">) {
  return {
    businessId: business._id,
    fromName: business.name,
    fromAddress: businessAddresses(business).billingAddress,
    fromEmail: business.email,
    fromPhone: business.phone,
    fromTaxId: business.taxId,
    fromMessage: business.message,
  };
}

/** A code no other business holds. Collisions are ~1 in 10^12; retry anyway. */
async function unusedConnectCode(db: ReaderDb): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateConnectCode();
    const clash = await db
      .query("businesses")
      .withIndex("by_connect_code", (q) => q.eq("connectCode", code))
      .unique();
    if (!clash) return code;
  }
  throw new ConvexError("Could not allocate a connect code, please retry");
}

/** Display shape: the stored code formatted, never the raw form. */
export function presentBusiness(b: Doc<"businesses">) {
  return { ...b, ...businessAddresses(b), connectCode: b.connectCode ? formatConnectCode(b.connectCode) : null };
}

export const list = query({
  args: { includeArchived: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const all = await ctx.db
      .query("businesses")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    const visible = args.includeArchived ? all : all.filter((b) => !b.archived);
    return {
      businesses: visible.map(presentBusiness),
      defaultBusinessId: user.defaultBusinessId ?? null,
    };
  },
});

export const get = query({
  args: { businessId: v.id("businesses") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const business = await ctx.db.get(args.businessId);
    if (!business || business.userId !== user._id) return null;
    return presentBusiness(business);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    address: v.optional(v.string()),
    billingAddress: v.optional(v.string()),
    shippingAddress: v.optional(v.string()),
    shippingSameAsBilling: v.optional(v.boolean()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    taxId: v.optional(v.string()),
    message: v.optional(v.string()),
    makeDefault: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const { makeDefault, ...fields } = args;
    validateBusinessAddresses(fields);
    const addresses = businessAddresses(fields);

    const businessId = await ctx.db.insert("businesses", {
      ...fields,
      ...addresses,
      address: addresses.billingAddress,
      userId: user._id,
      connectCode: await unusedConnectCode(ctx.db),
    });

    // The first business becomes the default automatically — otherwise a brand
    // new account has a business but still can't create an invoice.
    const existing = await ctx.db
      .query("businesses")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    if (makeDefault || existing.length === 1 || !user.defaultBusinessId) {
      await ctx.db.patch(user._id, { defaultBusinessId: businessId });
    }

    return businessId;
  },
});

export const update = mutation({
  args: {
    businessId: v.id("businesses"),
    name: v.optional(v.string()),
    address: v.optional(v.string()),
    billingAddress: v.optional(v.string()),
    shippingAddress: v.optional(v.string()),
    shippingSameAsBilling: v.optional(v.boolean()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    taxId: v.optional(v.string()),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const { businessId, ...updates } = args;

    const business = await ctx.db.get(businessId);
    if (!business || business.userId !== user._id) {
      throw new ConvexError("Business not found or access denied");
    }

    // Editing a business does NOT touch invoices already issued from it — their
    // From block is snapshotted, so history keeps the details it was issued with.
    validateBusinessAddresses(updates);
    const billingAddress = updates.billingAddress ?? updates.address ?? businessAddresses(business).billingAddress;
    const addresses = businessAddresses({ ...business, ...updates, billingAddress });
    await ctx.db.patch(businessId, { ...updates, ...addresses, address: billingAddress });

    if (updates.billingAddress !== undefined || updates.address !== undefined || updates.shippingAddress !== undefined || updates.shippingSameAsBilling !== undefined) {
      const [asA, asB] = await Promise.all([
        ctx.db.query("connections").withIndex("by_user_a", q => q.eq("userAId", user._id)).collect(),
        ctx.db.query("connections").withIndex("by_user_b", q => q.eq("userBId", user._id)).collect(),
      ]);
      for (const connection of [...asA, ...asB]) {
        if (connection.status !== "active") continue;
        const customerId = connection.businessAId === businessId ? connection.customerForBId : connection.businessBId === businessId ? connection.customerForAId : null;
        if (!customerId) continue;
        const customer = await ctx.db.get(customerId);
        if (customer?.connectionId === connection._id && customer.linkedBusinessId === businessId) {
          await ctx.db.patch(customerId, addresses);
        }
      }
    }
  },
});

export const setDefault = mutation({
  args: { businessId: v.id("businesses") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const business = await ctx.db.get(args.businessId);
    if (!business || business.userId !== user._id) {
      throw new ConvexError("Business not found or access denied");
    }
    if (business.archived) {
      throw new ConvexError("Cannot default to an archived business");
    }
    await ctx.db.patch(user._id, { defaultBusinessId: args.businessId });
  },
});

/**
 * A new code. Old code stops working immediately; existing connections are
 * untouched because they reference ids, not codes.
 */
export const regenerateCode = mutation({
  args: { businessId: v.id("businesses") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const business = await ctx.db.get(args.businessId);
    if (!business || business.userId !== user._id) {
      throw new ConvexError("Business not found or access denied");
    }
    const connectCode = await unusedConnectCode(ctx.db);
    await ctx.db.patch(args.businessId, {
      connectCode,
      connectCodeRotatedAt: new Date().toISOString(),
    });
    return { connectCode: formatConnectCode(connectCode) };
  },
});

/**
 * Archive, not delete. Past invoices point at this row, and an active recurring
 * schedule would silently stop generating if its sender vanished.
 */
export const archive = mutation({
  args: { businessId: v.id("businesses"), archived: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const business = await ctx.db.get(args.businessId);
    if (!business || business.userId !== user._id) {
      throw new ConvexError("Business not found or access denied");
    }

    if (args.archived) {
      const schedule = await ctx.db
        .query("recurringInvoices")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .filter((q) =>
          q.and(
            q.eq(q.field("businessId"), args.businessId),
            q.eq(q.field("status"), "active")
          )
        )
        .take(1);
      if (schedule.length > 0) {
        throw new ConvexError(
          "This business is used by an active recurring schedule. Pause or reassign the schedule first."
        );
      }
    }

    await ctx.db.patch(args.businessId, { archived: args.archived });

    // Never leave the account pointing at an archived default.
    if (args.archived && user.defaultBusinessId === args.businessId) {
      const owned = await ctx.db
        .query("businesses")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect();
      const next = owned.find((b) => b._id !== args.businessId && !b.archived);
      await ctx.db.patch(user._id, { defaultBusinessId: next?._id });
    }
  },
});

/**
 * Hard delete, allowed only when nothing references the row. Invoices carry
 * their own snapshot, but keeping the id resolvable is what lets the UI show
 * "issued by" without guessing, so this refuses when any invoice points here.
 */
export const remove = mutation({
  args: { businessId: v.id("businesses") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const business = await ctx.db.get(args.businessId);
    if (!business || business.userId !== user._id) {
      throw new ConvexError("Business not found or access denied");
    }

    const [invoices, schedules] = await Promise.all([
      ctx.db
        .query("invoices")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .filter((q) => q.eq(q.field("businessId"), args.businessId))
        .take(1),
      ctx.db
        .query("recurringInvoices")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .filter((q) => q.eq(q.field("businessId"), args.businessId))
        .take(1),
    ]);

    if (invoices.length > 0 || schedules.length > 0) {
      throw new ConvexError(
        "This business has invoices or schedules attached. Archive it instead of deleting."
      );
    }

    // The other side still has a customer pointing here. End the connection so
    // it reads as disconnected rather than failing when they press Send.
    const [asA, asB] = await Promise.all([
      ctx.db.query("connections").withIndex("by_user_a", (q) => q.eq("userAId", user._id)).collect(),
      ctx.db.query("connections").withIndex("by_user_b", (q) => q.eq("userBId", user._id)).collect(),
    ]);
    for (const connection of [...asA, ...asB]) {
      if (connection.status !== "active") continue;
      if (connection.businessAId !== args.businessId && connection.businessBId !== args.businessId) continue;
      await ctx.db.patch(connection._id, { status: "revoked", revokedByUserId: user._id, revokedAt: new Date().toISOString() });
    }

    await (ctx.db as WriterDb).delete(args.businessId);

    if (user.defaultBusinessId === args.businessId) {
      const owned = await ctx.db
        .query("businesses")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect();
      await ctx.db.patch(user._id, {
        defaultBusinessId: owned.find((b) => !b.archived)?._id,
      });
    }
  },
});
