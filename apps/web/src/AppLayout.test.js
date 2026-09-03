import { expect, test } from "bun:test";
import * as appModule from "./App";

test("hides dashboard customization while a recent invoice is open", () => {
  expect(typeof appModule.shouldShowDashboardCustomization).toBe("function");
  expect(appModule.shouldShowDashboardCustomization?.("list", null)).toBe(true);
  expect(appModule.shouldShowDashboardCustomization?.("view", "invoice-123")).toBe(false);
});

test("shows the floating chat on History but not in invoice editors", () => {
  expect(typeof appModule.shouldShowFloatingChat).toBe("function");
  expect(appModule.shouldShowFloatingChat?.("history")).toBe(true);
  expect(appModule.shouldShowFloatingChat?.("create")).toBe(false);
  expect(appModule.shouldShowFloatingChat?.("edit")).toBe(false);
});
