import { expect, test } from "bun:test";
import { resolveApiBaseUrl } from "./api";

test("uses the same origin when production has no configured API URL", () => {
  expect(resolveApiBaseUrl(undefined, false)).toBe("");
});
