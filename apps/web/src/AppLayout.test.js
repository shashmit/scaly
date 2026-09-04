import { expect, test } from "bun:test";
import * as appModule from "./App";

test("hides dashboard customization while a recent invoice is open", () => {
  expect(typeof appModule.shouldShowDashboardCustomization).toBe("function");
  expect(appModule.shouldShowDashboardCustomization?.("list", null)).toBe(true);
  expect(appModule.shouldShowDashboardCustomization?.("view", "invoice-123")).toBe(false);
});

test("never shows the retired floating chat dock", () => {
  expect(typeof appModule.shouldShowFloatingChat).toBe("function");
  expect(appModule.shouldShowFloatingChat?.("list")).toBe(false);
  expect(appModule.shouldShowFloatingChat?.("history")).toBe(false);
  expect(appModule.shouldShowFloatingChat?.("create")).toBe(false);
  expect(appModule.shouldShowFloatingChat?.("edit")).toBe(false);
});
