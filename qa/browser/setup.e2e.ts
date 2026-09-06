import { test } from "@playwright/test";
import { clerkSetup } from "@clerk/testing/playwright";
import { requireQAConfig } from "./config";
import { spawnSync } from "node:child_process";

test("isolated QA preflight", async () => {
  const config = requireQAConfig();
  const fixtures = spawnSync("bun", ["run", "qa:fixtures"], { stdio: "ignore" });
  if (fixtures.status !== 0) throw new Error("QA fixture generation failed; check Poppler installation.");
  await clerkSetup({ publishableKey: config.QA_CLERK_PUBLISHABLE_KEY, secretKey: config.QA_CLERK_SECRET_KEY, dotenv: false, debug: false });
});
