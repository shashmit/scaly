import { expect, test } from "bun:test";

test("deletion never submits a partial, differently cased or padded confirmation", async () => {
  const { deleteConfirmedAccount } = await import("./accountDeletion");
  let calls = 0;
  for (const phrase of ["", "delete", "Delete my account", "delete my account "]) {
    await expect(deleteConfirmedAccount(phrase, async () => { calls++; })).rejects.toThrow();
  }
  expect(calls).toBe(0);
  await deleteConfirmedAccount("delete my account", async (confirmation) => { expect(confirmation).toBe("delete my account"); calls++; });
  expect(calls).toBe(1);
});

test("failed deletion remains a failure, allowing a retry with the same confirmation", async () => {
  const { deleteConfirmedAccount } = await import("./accountDeletion");
  await expect(deleteConfirmedAccount("delete my account", async () => { throw new Error("Network unavailable"); })).rejects.toThrow("Network unavailable");
});
