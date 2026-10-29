import { expect, test } from "bun:test";
import * as businessModule from "./BusinessProfile";
import * as customerModule from "./Customers";
import * as recurringModule from "./RecurringInvoices";

test("business actions move into one overflow menu without code regeneration", () => {
  expect(typeof businessModule.businessActionIds).toBe("function");
  expect(businessModule.businessActionIds?.(false, false)).toEqual([
    "make-default",
    "edit",
    "archive",
  ]);
  expect(businessModule.businessActionIds?.(true, false)).toEqual([
    "edit",
    "archive",
  ]);
  expect(businessModule.businessActionIds?.(false, true)).toEqual([
    "edit",
    "restore",
  ]);
});

test("connected customers expose their actions through one overflow menu", () => {
  expect(typeof customerModule.customerActionIds).toBe("function");
  expect(customerModule.customerActionIds?.("active")).toEqual([
    "edit",
    "disconnect",
    "delete",
  ]);
});

test("recurring schedule actions follow status", () => {
  expect(typeof recurringModule.recurringActionIds).toBe("function");
  expect(recurringModule.recurringActionIds?.("active")).toEqual(["open", "edit", "generate", "pause", "stop", "delete"]);
  expect(recurringModule.recurringActionIds?.("paused")).toEqual(["open", "edit", "generate", "resume", "stop", "delete"]);
  // A stopped schedule cannot bill until it is restarted.
  expect(recurringModule.recurringActionIds?.("cancelled")).toEqual(["open", "edit", "restart", "delete"]);
});
