import { expect, test } from "bun:test";
import { onboardingStepsNeeded } from "./onboarding";

test("a fresh account needs both a business and a customer", () => {
  expect(onboardingStepsNeeded({ businesses: [], customers: [], invoices: [] })).toEqual([
    "business",
    "customer",
  ]);
});

test("an archived business does not count as a sender", () => {
  expect(
    onboardingStepsNeeded({
      businesses: [{ archived: true }],
      customers: [{}],
      invoices: [],
    }),
  ).toEqual(["business"]);
});

test("only the missing side is asked for", () => {
  expect(
    onboardingStepsNeeded({ businesses: [{}], customers: [], invoices: [] }),
  ).toEqual(["customer"]);
  expect(
    onboardingStepsNeeded({ businesses: [], customers: [{}], invoices: [] }),
  ).toEqual(["business"]);
});

test("existing accounts without a business are still asked to add one", () => {
  expect(
    onboardingStepsNeeded({ businesses: [], customers: [{}], invoices: [{}] }),
  ).toEqual(["business"]);
  expect(
    onboardingStepsNeeded({ businesses: [{ archived: true }], customers: [], invoices: [{}] }),
  ).toEqual(["business"]);
});

test("accounts that already invoiced are not asked for a customer again", () => {
  expect(
    onboardingStepsNeeded({ businesses: [{}], customers: [], invoices: [{}] }),
  ).toEqual([]);
});

test("a complete account needs nothing", () => {
  expect(
    onboardingStepsNeeded({ businesses: [{}], customers: [{}], invoices: [] }),
  ).toEqual([]);
});

test("an account that skipped the customer step is not asked again", () => {
  expect(
    onboardingStepsNeeded({
      businesses: [{}],
      customers: [],
      invoices: [],
      user: { onboardingCustomerSkipped: true },
    }),
  ).toEqual([]);
  // Skipping customers never waives the business step: nothing can be invoiced without one.
  expect(
    onboardingStepsNeeded({
      businesses: [],
      customers: [],
      invoices: [],
      user: { onboardingCustomerSkipped: true },
    }),
  ).toEqual(["business"]);
});
