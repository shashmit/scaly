import { expect, test } from "bun:test";
import { liveErrorMessage } from "./convexLive";

test("a refused live read shows the rule, and a redacted one a plain sentence", () => {
  expect(liveErrorMessage(Object.assign(new Error("[Request ID: 1] Server Error"), { data: "Customer not found" }))).toBe("Customer not found");
  expect(liveErrorMessage(new Error("[CONVEX Q(invoices:list)] [Request ID: 1] Server Error"))).toBe("Something went wrong while loading.");
  expect(liveErrorMessage(new Error("[Request ID: 1] Server Error\nUncaught Error: Unauthenticated\n  at x"))).toBe("Unauthenticated");
});
