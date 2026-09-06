import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";

test("missing isolation configuration exits blocked, not PASS", () => {
  const result = spawnSync("bun", ["run", "scripts/verify-auth.ts"], {
    cwd: new URL("../../", import.meta.url), encoding: "utf8",
    env: { PATH: process.env.PATH, QA_ISOLATED: "", QA_CONVEX_URL: "", QA_OWNER_TOKEN: "" }, timeout: 20000,
  });
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("BLOCKED");
  expect(result.stdout).not.toContain("PASS");
});

test("unreachable deployment exits failed without leaking the synthetic token or target", () => {
  const target = "http://127.0.0.1:1";
  const token = "synthetic-token-never-log";
  const result = spawnSync("bun", ["run", "scripts/verify-auth.ts"], {
    cwd: new URL("../../", import.meta.url), encoding: "utf8",
    env: { PATH: process.env.PATH, QA_ISOLATED: "1", QA_CONVEX_URL: target, QA_OWNER_TOKEN: token }, timeout: 20000,
  });
  expect(result.status).toBe(1);
  expect(result.stdout).not.toContain("PASS");
  expect(result.stdout + result.stderr).not.toContain(token);
  expect(result.stdout + result.stderr).not.toContain(target);
});
