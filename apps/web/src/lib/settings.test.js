import { expect, test } from "bun:test";
import { displayNameFor, initialsFor, settingsChanged } from "./settings";

test("settingsChanged is false when the draft matches what is saved", () => {
  const saved = { defaultCurrency: "USD", theme: "light", defaultInvoiceTemplate: "classic" };
  expect(settingsChanged(saved, { ...saved })).toBe(false);
});

test("settingsChanged is true when any single preference differs", () => {
  const saved = { defaultCurrency: "USD", theme: "light", defaultInvoiceTemplate: "classic" };
  expect(settingsChanged(saved, { ...saved, defaultCurrency: "EUR" })).toBe(true);
  expect(settingsChanged(saved, { ...saved, theme: "dark" })).toBe(true);
  expect(settingsChanged(saved, { ...saved, defaultInvoiceTemplate: "kami" })).toBe(true);
});

test("displayNameFor prefers the full name, then first and last, then a fallback", () => {
  expect(displayNameFor({ fullName: "Ada Lovelace", firstName: "Ada", lastName: "L" })).toBe("Ada Lovelace");
  expect(displayNameFor({ fullName: null, firstName: "Ada", lastName: "Lovelace" })).toBe("Ada Lovelace");
  expect(displayNameFor({ fullName: null, firstName: "Ada", lastName: null })).toBe("Ada");
  expect(displayNameFor(null)).toBe("Your account");
});

test("initialsFor takes up to two initials and falls back to a question mark", () => {
  expect(initialsFor("Ada Lovelace")).toBe("AL");
  expect(initialsFor("ada byron king lovelace")).toBe("AB");
  expect(initialsFor("Cher")).toBe("C");
  expect(initialsFor("   ")).toBe("?");
});
