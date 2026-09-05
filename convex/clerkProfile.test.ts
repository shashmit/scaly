import { expect, test } from "bun:test";
import { fetchClerkProfile, parseClerkProfile, validateProfileChange } from "./lib/clerkProfile";

const remote = { id: "owner", first_name: "Ada", last_name: "Lovelace", updated_at: 200,
  image_url: "https://img.clerk.com/test", primary_email_address_id: "primary",
  email_addresses: [{ id: "secondary", email_address: "wrong@example.test", verification: { status: "verified" } },
    { id: "primary", email_address: "right@example.test", verification: { status: "verified" } }] };

test("profile mirror uses verified primary email and rejects an unrelated Clerk identity", () => {
  expect(parseClerkProfile(remote, "owner").email).toBe("right@example.test");
  expect(parseClerkProfile({ ...remote, email_addresses: [] }, "owner").email).toBe("");
  expect(() => parseClerkProfile(remote, "attacker")).toThrow();
});

test("profile validation rejects blank, oversized and control-character names", () => {
  expect(() => validateProfileChange({ firstName: " ", lastName: " " })).toThrow();
  expect(() => validateProfileChange({ firstName: "x".repeat(101) })).toThrow();
  expect(() => validateProfileChange({ firstName: "Ada\nLovelace" })).toThrow();
});

test("Clerk name updates cannot enable self deletion or change email and return the authoritative snapshot", async () => {
  const profile = await fetchClerkProfile("owner", { firstName: " Ada ", lastName: "Lovelace" }, "synthetic-test-key", async (url, options) => {
    expect(String(url)).toBe("https://api.clerk.com/v1/users/owner");
    expect(options?.method).toBe("PATCH");
    expect(JSON.parse(options?.body as string)).toEqual({ first_name: "Ada", last_name: "Lovelace", delete_self_enabled: false });
    return Response.json(remote);
  });
  expect(profile.name).toBe("Ada Lovelace");
  expect(profile).not.toHaveProperty("imageUrl");
});

test("Clerk failures are explicit and never produce a successful profile snapshot", async () => {
  await expect(fetchClerkProfile("owner", { firstName: "Ada" }, "synthetic-test-key", async () => new Response("private upstream detail", { status: 503 }))).rejects.toThrow("Unable to save");
});

test("sync disables Clerk frontend self-deletion while leaving server deletion available", async () => {
  const methods: string[] = [];
  await fetchClerkProfile("owner", {}, "synthetic-test-key", async (_url, options) => {
    methods.push(options?.method ?? "");
    if (options?.method === "PATCH") expect(JSON.parse(options.body as string)).toEqual({ delete_self_enabled: false });
    return Response.json({ ...remote, delete_self_enabled: options?.method === "GET" });
  });
  expect(methods).toEqual(["GET", "PATCH"]);
});
