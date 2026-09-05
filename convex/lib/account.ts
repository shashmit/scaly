import { ConvexError } from "convex/values";

export const DELETE_ACCOUNT_CONFIRMATION = "delete my account";
export const ACCOUNT_DELETED = "ACCOUNT_DELETED";

export function assertAccountActive(user: { deletedAt?: string }) {
  if (user.deletedAt !== undefined) throw new ConvexError({ code: ACCOUNT_DELETED, message: "This account has been deleted." });
}

export function isDeletedAccountError(error: unknown): boolean {
  return !!error && typeof error === "object" && "data" in error &&
    !!error.data && typeof error.data === "object" && "code" in error.data && error.data.code === ACCOUNT_DELETED;
}
