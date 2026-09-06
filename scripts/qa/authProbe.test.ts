import { expect, test } from "bun:test";
import { classifyProbe } from "./authProbe";

test("only the known unauthenticated error counts as blocked", async () => {
  for (const message of ["Unauthenticated: no valid identity token was provided", "[Request ID: synthetic] Server Error\nUncaught Error: Unauthenticated: no valid identity token was provided\n    at requireUser"])
    expect(await classifyProbe(async () => { throw new Error(message); })).toBe("blocked");
  for (const message of ["fetch failed", "TimeoutError", "ArgumentValidationError", "Function not found", "Unauthenticated: no account exists for this identity", "Something mentions Unauthenticated: no valid identity token was provided"])
    expect(await classifyProbe(async () => { throw new Error(message); })).toBe("error");
});

test("successful empty writes and reads cannot falsely pass", async () => {
  for (const result of [undefined, null, [], {}, { secret: "synthetic" }])
    expect(await classifyProbe(async () => result)).toBe("reachable");
  expect(await classifyProbe(async () => null, true)).toBe("blocked");
});
