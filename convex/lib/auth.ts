import type { Doc } from "../_generated/dataModel";
import type {
  GenericDatabaseReader,
  GenericDatabaseWriter,
} from "convex/server";
import type { DataModel } from "../_generated/dataModel";
import type { Auth } from "convex/server";
import { assertAccountActive } from "./account";

/**
 * IDENTITY IS DERIVED, NEVER PASSED IN.
 *
 * Every data function used to accept `userId: v.id("users")` (or a bare
 * `clerkUserId: v.string()`) and authorise by comparing that argument against
 * the record. Since all of them were public and the deployment URL ships in the
 * browser bundle, anyone could call the backend with no token at all and claim
 * to be any user. That was verified against the live deployment: an anonymous
 * client reading `getDashboardKpis`, `customers.list`, `invoices.list` and
 * `getRevenueAnalyticsComputed` for an arbitrary user id.
 *
 * The caller now proves who it is with a Clerk JWT that Convex verifies (see
 * auth.config.ts), and `identity.subject` is the Clerk user id. It cannot be
 * spoofed without the signing key, so there is nothing left to forge.
 */

type ReaderCtx = { auth: Auth; db: GenericDatabaseReader<DataModel> };
type WriterCtx = { auth: Auth; db: GenericDatabaseWriter<DataModel> };

/** The authenticated user, or null when unauthenticated / not yet provisioned. */
export async function getUser(ctx: ReaderCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkUserId", identity.subject))
    .unique();
  return user?.deletedAt === undefined ? user : null;
}

/**
 * The authenticated user, or throws. Use this in every public function that
 * touches user-scoped data.
 */
export async function requireUser(ctx: ReaderCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthenticated: no valid identity token was provided");
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkUserId", identity.subject))
    .unique();

  if (!user) {
    throw new Error(
      "Unauthenticated: no account exists for this identity. Call users.ensure first."
    );
  }

  assertAccountActive(user);
  return user;
}

/**
 * Provisions the user record from the verified token on first use, so a valid
 * identity never 404s. Name and email come from the token, not from caller
 * input — the old `syncUser` took `clerkUserId` as an argument, which let anyone
 * overwrite any user's name and email given only their Clerk id.
 */
export async function ensureUser(ctx: WriterCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthenticated: no valid identity token was provided");
  }

  const existing = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkUserId", identity.subject))
    .unique();

  const name =
    identity.name ??
    [identity.givenName, identity.familyName].filter(Boolean).join(" ").trim();
  const email = identity.email ?? "";

  if (existing) {
    assertAccountActive(existing);
    // Once synced from Clerk, token claims may be older than the saved profile.
    if (existing.profileUpdatedAt !== undefined) return existing;
    // Only write when something actually changed, so this stays cheap to call
    // on every request.
    const patch: { name?: string; email?: string } = {};
    if (name && name !== existing.name) patch.name = name;
    if (email && email !== existing.email) patch.email = email;
    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(existing._id, patch);
      return { ...existing, ...patch };
    }
    return existing;
  }

  const userId = await ctx.db.insert("users", {
    name: name || "Unnamed",
    email,
    clerkUserId: identity.subject,
  });

  const created = await ctx.db.get(userId);
  if (!created) throw new Error("Failed to provision user");
  return created;
}
