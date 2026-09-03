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

test("recurring schedule actions follow status and editing state", () => {
  expect(typeof recurringModule.recurringActionIds).toBe("function");
  expect(recurringModule.recurringActionIds?.("active", false)).toEqual([
    "edit",
    "pause",
    "stop",
  ]);
  expect(recurringModule.recurringActionIds?.("paused", false)).toEqual([
    "edit",
    "resume",
    "stop",
  ]);
  expect(recurringModule.recurringActionIds?.("cancelled", false)).toEqual([
    "edit",
    "restart",
  ]);
  expect(recurringModule.recurringActionIds?.("active", true)).toEqual([
    "save",
    "cancel",
    "delete",
  ]);
});
