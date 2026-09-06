import { expect, test } from "bun:test";
import { requireQAConfig } from "./config";

test("browser QA cannot pass without a fully configured isolated environment", () => {
  expect(() => requireQAConfig({})).toThrow("BLOCKED");
  const config = { QA_ISOLATED: "1", QA_BASE_URL: "http://localhost:5173", QA_CONVEX_URL: "https://synthetic-qa.convex.cloud",
    QA_CLERK_PUBLISHABLE_KEY: "pk_test_placeholder", QA_CLERK_SECRET_KEY: "sk_test_placeholder",
    QA_OWNER_EMAIL: "owner+clerk_test@example.test", QA_OWNER_PASSWORD: "synthetic", QA_OTHER_EMAIL: "other+clerk_test@example.test", QA_OTHER_PASSWORD: "synthetic" };
  expect(requireQAConfig(config).QA_BASE_URL).toBe(config.QA_BASE_URL);
  expect(() => requireQAConfig({ ...config, QA_ISOLATED: "0" })).toThrow("BLOCKED");
  expect(() => requireQAConfig({ ...config, QA_BASE_URL: "https://www.scaly.site" })).toThrow("production");
  expect(() => requireQAConfig({ ...config, QA_CLERK_SECRET_KEY: "sk_live_placeholder" })).toThrow("development keys");
  expect(() => requireQAConfig({ ...config, QA_OTHER_EMAIL: config.QA_OWNER_EMAIL })).toThrow("distinct");
});
