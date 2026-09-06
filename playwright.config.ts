import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./qa/browser",
  testMatch: /.*\.e2e\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240000,
  expect: { timeout: 15000 },
  reporter: "./qa/browser/reporter.ts",
  outputDir: ".qa-artifacts/browser",
  use: {
    baseURL: process.env.QA_BASE_URL,
    ...devices["Desktop Chrome"],
    // No persistent login state, HAR, traces or screenshots containing tokens.
    trace: "off", screenshot: "off", video: "off",
  },
  projects: [
    { name: "setup", testMatch: /setup\.e2e\.ts/ },
    { name: "chromium", testMatch: /flows\.e2e\.ts/, dependencies: ["setup"] },
  ],
});
