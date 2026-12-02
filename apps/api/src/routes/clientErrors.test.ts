import { expect, test } from "bun:test";
import { allowReport } from "./clientErrors";

test("a browser in an error loop is cut off after the per-minute cap", () => {
  const user = `user-${Math.random()}`;
  const start = 1_000_000;
  const allowed = Array.from({ length: 25 }, (_, index) => allowReport(user, start + index)).filter(Boolean);
  expect(allowed).toHaveLength(20);
});

test("the cap resets once the window has passed, and is per user", () => {
  const user = `user-${Math.random()}`;
  const start = 2_000_000;
  for (let index = 0; index < 30; index += 1) allowReport(user, start);
  expect(allowReport(user, start + 1)).toBe(false);
  expect(allowReport(`other-${Math.random()}`, start + 1)).toBe(true);
  expect(allowReport(user, start + 60_000)).toBe(true);
});
