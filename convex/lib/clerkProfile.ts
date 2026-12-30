import { ConvexError } from "convex/values";
export type ProfileChange = { firstName?: string; lastName?: string };

export function validateProfileChange(change: ProfileChange): void {
  if (change.firstName !== undefined || change.lastName !== undefined) {
    if (![change.firstName, change.lastName].some(n => n?.trim())) throw new ConvexError("Enter your name.");
    for (const name of [change.firstName, change.lastName]) {
      if (name !== undefined && (name.trim().length > 100 || /[\u0000-\u001f\u007f]/.test(name))) throw new ConvexError("Names must be at most 100 characters without control characters.");
    }
  }
}

// Both the signed webhook and the server API response use Clerk's wire format.
export function parseClerkProfile(data: any, expectedId: string) {
  if (!data || data.id !== expectedId || typeof data.updated_at !== "number" || !Number.isFinite(data.updated_at)) throw new Error("Invalid identity profile response.");
  const firstName = typeof data.first_name === "string" ? data.first_name : "";
  const lastName = typeof data.last_name === "string" ? data.last_name : "";
  const primary = Array.isArray(data.email_addresses) ? data.email_addresses.find((e: any) => e.id === data.primary_email_address_id && e.verification?.status === "verified") : undefined;
  return {
    clerkUserId: expectedId, firstName, lastName, name: [firstName, lastName].filter(Boolean).join(" ") || "Unnamed",
    email: typeof primary?.email_address === "string" ? primary.email_address : "",
    profileUpdatedAt: data.updated_at,
  };
}

export async function fetchClerkProfile(id: string, change: ProfileChange, secret: string, request: (url: string, options?: RequestInit) => Promise<Response> = fetch) {
  validateProfileChange(change);
  const url = `https://api.clerk.com/v1/users/${encodeURIComponent(id)}`;
  const headers = { Authorization: `Bearer ${secret}` };
  const call = async (suffix: string, options: RequestInit) => {
    try {
      const response = await request(url + suffix, { ...options, signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error("Provider unavailable");
      return await response.json();
    } catch {
      throw new ConvexError("Unable to save or sync your profile. Some changes may already be saved; reload your profile and retry.");
    }
  };
  let data;
  if (change.firstName !== undefined || change.lastName !== undefined) {
    data = await call("", { method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ first_name: change.firstName?.trim(), last_name: change.lastName?.trim(), delete_self_enabled: false }) });
  }
  if (!data) data = await call("", { method: "GET", headers });
  if (data && typeof data === "object" && "delete_self_enabled" in data && data.delete_self_enabled === true) {
    data = await call("", { method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ delete_self_enabled: false }) });
  }
  return parseClerkProfile(data, id);
}
