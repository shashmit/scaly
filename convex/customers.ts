import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireUser } from "./lib/auth";

/** An emptied form field arrives as "". Store it as absent, so "no email" has one meaning. */
function cleared<T extends Record<string, unknown>>(fields: T): T {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, value === "" ? undefined : value])
  ) as T;
}

export const list = query({
  args: {
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    // Returns a bare array. This previously wrapped results in
    // { customers, error } and swallowed failures, which double-wrapped through
    // the API route into { customers: { customers: [...] } } and left the
    // Customers page permanently empty. Convex surfaces errors to the caller on
    // its own; catching them here only hid them.
    if (args.search) {
      return await ctx.db
        .query("customers")
        .withSearchIndex("search_all", (q) =>
          q.search("name", args.search!).eq("userId", user._id)
        )
        .collect();
    }

    return await ctx.db
      .query("customers")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    billingAddress: v.optional(v.string()),
    shippingAddress: v.optional(v.string()),
    taxId: v.optional(v.string()),
    gstNumber: v.optional(v.string()),
    paymentTermsDays: v.optional(v.number()),
    currency: v.optional(v.string()),
    showBillingAddress: v.optional(v.boolean()),
    showShippingAddress: v.optional(v.boolean()),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    // Returns the id directly. This used to return { customerId, error }, and
    // callers passing that wrapper into a v.id("customers") validator failed.
    if (!args.name.trim()) throw new ConvexError("A customer name is required");
    return await ctx.db.insert("customers", { ...cleared(args), userId: user._id });
  },
});

export const get = query({
  args: {
    customerId: v.id("customers"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const customer = await ctx.db.get(args.customerId);
    if (!customer || customer.userId !== user._id) {
      return null;
    }
    return customer;
  },
});

export const getByName = query({
  args: {
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("customers")
      .withIndex("by_user_name", (q) =>
        q.eq("userId", user._id).eq("name", args.name)
      )
      // Names are not unique; .unique() would throw on two customers called the same.
      .first();
  },
});

export const update = mutation({
  args: {
    customerId: v.id("customers"),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    billingAddress: v.optional(v.string()),
    shippingAddress: v.optional(v.string()),
    taxId: v.optional(v.string()),
    gstNumber: v.optional(v.string()),
    paymentTermsDays: v.optional(v.number()),
    currency: v.optional(v.string()),
    showBillingAddress: v.optional(v.boolean()),
    showShippingAddress: v.optional(v.boolean()),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const { customerId, ...updates } = args;
    const customer = await ctx.db.get(customerId);

    if (!customer || customer.userId !== user._id) {
      throw new ConvexError("Customer not found or access denied");
    }

    if (updates.name !== undefined && !updates.name.trim()) throw new ConvexError("A customer name is required");
    await ctx.db.patch(customerId, cleared(updates));
  },
});

export const remove = mutation({
  args: {
    customerId: v.id("customers"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const customer = await ctx.db.get(args.customerId);

    if (!customer || customer.userId !== user._id) {
      throw new ConvexError("Customer not found or access denied");
    }

    // Deleting a customer used to orphan their invoices, leaving rows that still
    // counted toward dashboard totals but pointed at a customer that no longer
    // existed. Cascading is the wrong remedy for financial records — silently
    // destroying invoices and payment history is worse than refusing — so this
    // blocks instead and tells the caller why.
    const [invoices, schedules] = await Promise.all([
      ctx.db
        .query("invoices")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .filter((q) => q.eq(q.field("customerId"), args.customerId))
        .take(1),
      // Also guard recurring schedules: processRecurring skips a schedule whose
      // customer is gone, so deleting the customer would leave an "active"
      // schedule that silently never generates anything again.
      ctx.db
        .query("recurringInvoices")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .filter((q) => q.eq(q.field("customerId"), args.customerId))
        .take(1),
    ]);

    if (invoices.length > 0) {
      throw new ConvexError(
        `Cannot delete ${customer.name}: they still have invoices. Delete those invoices first.`
      );
    }

    if (schedules.length > 0) {
      throw new ConvexError(
        `Cannot delete ${customer.name}: they have a recurring invoice schedule. Delete the schedule first.`
      );
    }

    await ctx.db.delete(args.customerId);
  },
});
