import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireUser } from "./lib/auth";
import { normalizeConnectCode } from "./lib/connectCode";
import { resolveBusiness } from "./businesses";
import { businessAddresses } from "./lib/businessAddresses";
import type { Doc, Id } from "./_generated/dataModel";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel } from "./_generated/dataModel";

type ReaderDb = GenericDatabaseReader<DataModel>;

/** The active connection behind a connected customer, or null. */
export async function activeConnectionForCustomer(
  db: ReaderDb,
  customer: Doc<"customers">
): Promise<Doc<"connections"> | null> {
  if (!customer.connectionId) return null;
  const connection = await db.get(customer.connectionId);
  if (!connection || connection.status !== "active") return null;
  return connection;
}

/**
 * The connection row for a pair, in either ordering. A pair can accumulate a
 * revoked row and, later, an active one, so this prefers active and otherwise
 * returns the most recent — never assumes uniqueness.
 */
async function findPair(db: ReaderDb, a: Id<"businesses">, b: Id<"businesses">) {
  const [ab, ba] = await Promise.all([
    db.query("connections").withIndex("by_business_pair", (q) => q.eq("businessAId", a).eq("businessBId", b)).collect(),
    db.query("connections").withIndex("by_business_pair", (q) => q.eq("businessAId", b).eq("businessBId", a)).collect(),
  ]);
  const rows = [...ab, ...ba];
  return rows.find((r) => r.status === "active") ?? rows.sort((x, y) => y._creationTime - x._creationTime)[0] ?? null;
}

/** A customer row describing `other`, owned by `ownerUserId`. */
function customerFromBusiness(ownerUserId: Id<"users">, other: Doc<"businesses">) {
  return {
    userId: ownerUserId,
    name: other.name,
    email: other.email,
    phone: other.phone,
    ...businessAddresses(other),
    taxId: other.taxId,
    linkedBusinessId: other._id,
  };
}

export const connect = mutation({
  args: { code: v.string(), businessId: v.optional(v.id("businesses")) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const mine = await resolveBusiness(ctx.db, user, args.businessId);

    const code = normalizeConnectCode(args.code);
    const theirs = code
      ? await ctx.db
          .query("businesses")
          .withIndex("by_connect_code", (q) => q.eq("connectCode", code))
          .unique()
      : null;
    // Archived businesses and closed accounts are hidden behind the same
    // message: don't confirm they exist.
    const owner = theirs ? await ctx.db.get(theirs.userId) : null;
    if (!theirs || theirs.archived || !owner || owner.deletedAt !== undefined) {
      throw new ConvexError("That code doesn't match any business.");
    }
    if (theirs.userId === user._id) {
      throw new ConvexError("That's one of your own businesses.");
    }

    const existing = await findPair(ctx.db, mine._id, theirs._id);
    if (existing) {
      // A new handshake refreshes both mirrors, including after a disconnect.
      const mirror = async (customerId: Id<"customers">, ownerUserId: Id<"users">, business: Doc<"businesses">) => {
        const customer = await ctx.db.get(customerId);
        // The owner deleted this customer. Entering the code again is how they
        // ask for it back; returning the dead id would leave them without one.
        if (!customer) {
          return await ctx.db.insert("customers", { ...customerFromBusiness(ownerUserId, business), connectionId: existing._id });
        }
        if (customer.connectionId === existing._id && customer.linkedBusinessId === business._id) {
          await ctx.db.patch(customerId, businessAddresses(business));
        }
        return customerId;
      };
      const iAmA = existing.userAId === user._id;
      const customerForAId = await mirror(existing.customerForAId, existing.userAId, iAmA ? theirs : mine);
      const customerForBId = await mirror(existing.customerForBId, existing.userBId, iAmA ? mine : theirs);
      await ctx.db.patch(existing._id, { customerForAId, customerForBId });
      const myCustomerId = iAmA ? customerForAId : customerForBId;
      if (existing.status === "active") {
        return { connectionId: existing._id, customerId: myCustomerId, businessName: theirs.name, alreadyConnected: true };
      }
      // Reconnecting after a disconnect revives the same row and the same
      // customer rows, so neither side collects duplicate customers.
      await ctx.db.patch(existing._id, { status: "active", revokedByUserId: undefined, revokedAt: undefined });
      return { connectionId: existing._id, customerId: myCustomerId, businessName: theirs.name, alreadyConnected: false };
    }

    // Mirror customer rows: I get one describing them, they get one describing me.
    const customerForAId = await ctx.db.insert("customers", customerFromBusiness(user._id, theirs));
    const customerForBId = await ctx.db.insert("customers", customerFromBusiness(theirs.userId, mine));

    const connectionId = await ctx.db.insert("connections", {
      businessAId: mine._id,
      businessBId: theirs._id,
      userAId: user._id,
      userBId: theirs.userId,
      customerForAId,
      customerForBId,
      status: "active",
    });
    await ctx.db.patch(customerForAId, { connectionId });
    await ctx.db.patch(customerForBId, { connectionId });

    return { connectionId, customerId: customerForAId, businessName: theirs.name, alreadyConnected: false };
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const [asA, asB] = await Promise.all([
      ctx.db.query("connections").withIndex("by_user_a", (q) => q.eq("userAId", user._id)).collect(),
      ctx.db.query("connections").withIndex("by_user_b", (q) => q.eq("userBId", user._id)).collect(),
    ]);
    const rows = [...asA, ...asB];
    return await Promise.all(
      rows.map(async (c) => {
        const iAmA = c.userAId === user._id;
        const [mine, other] = await Promise.all([
          ctx.db.get(iAmA ? c.businessAId : c.businessBId),
          ctx.db.get(iAmA ? c.businessBId : c.businessAId),
        ]);
        return {
          connectionId: c._id,
          status: c.status,
          myBusinessId: iAmA ? c.businessAId : c.businessBId,
          myBusinessName: mine?.name ?? "",
          otherBusinessId: iAmA ? c.businessBId : c.businessAId,
          otherBusinessName: other?.name ?? "",
          myCustomerId: iAmA ? c.customerForAId : c.customerForBId,
        };
      })
    );
  },
});

export const revoke = mutation({
  args: { connectionId: v.id("connections") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const c = await ctx.db.get(args.connectionId);
    if (!c || (c.userAId !== user._id && c.userBId !== user._id)) {
      throw new ConvexError("Connection not found or access denied");
    }
    if (c.status === "revoked") return;
    await ctx.db.patch(args.connectionId, {
      status: "revoked",
      revokedByUserId: user._id,
      revokedAt: new Date().toISOString(),
    });
  },
});
