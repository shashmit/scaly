import { expect, test } from "bun:test";
import { createMemoryRouter, matchRoutes } from "react-router-dom";
import { dashboardPath, parseDashboardPath, dashboardRoutePaths, legacyDashboardPath } from "./dashboardNavigation";

test("standalone pages have top-level URLs registered with the router", () => {
  for (const [view, path] of Object.entries({
    list: "/dashboard", create: "/invoices/new", analytics: "/analytics",
    recurring: "/recurring", history: "/history", customers: "/customers",
    settings: "/setting",
  })) {
    expect(dashboardPath(view)).toBe(path);
    expect(matchRoutes(dashboardRoutePaths.map(path => ({ path })), path)).not.toBeNull();
  }
  for (const [view, path] of Object.entries({
    view: "/invoices/invoice-1", edit: "/invoices/invoice-1/edit",
    history: "/history/invoice-1",
  })) {
    expect(dashboardPath(view, "invoice-1")).toBe(path);
    expect(matchRoutes(dashboardRoutePaths.map(path => ({ path })), path)).not.toBeNull();
  }
});

test("old dashboard links redirect to the same page and invoice", () => {
  for (const [oldPath, newPath] of [
    ["/dashboard/settings", "/setting"], ["/dashboard/setting", "/setting"],
    ["/dashboard/customers", "/customers"], ["/dashboard/analytics", "/analytics"],
    ["/dashboard/recurring", "/recurring"], ["/dashboard/history", "/history"],
    ["/dashboard/inbox", "/history"], ["/dashboard/invoices/new", "/invoices/new"],
    ["/dashboard/invoices/invoice%20%231", "/invoices/invoice%20%231"],
    ["/dashboard/invoices/invoice-1/edit", "/invoices/invoice-1/edit"],
    ["/dashboard/inbox/invoice-1", "/history"],
    ["/dashboard/history/invoice-1", "/history/invoice-1"],
    ["/dashboard/settings/extra", "/dashboard"],
  ]) {
    expect(legacyDashboardPath(oldPath)).toBe(newPath);
  }
});

test("all dashboard sections and invoice routes round trip for direct loads", () => {
  for (const view of ["list", "create", "analytics", "history", "recurring", "customers", "settings"]) {
    expect(parseDashboardPath(dashboardPath(view))).toEqual({ view, selectedInvoiceId: null });
  }
  for (const view of ["view", "edit", "history"]) {
    expect(parseDashboardPath(dashboardPath(view, "invoice #1"))).toEqual({ view, selectedInvoiceId: "invoice #1" });
  }
});

test("bookmarks to the retired inbox open the invoice list", () => {
  for (const path of ["/inbox", "/inbox/invoice-1"]) {
    expect(matchRoutes(dashboardRoutePaths.map(path => ({ path })), path)).not.toBeNull();
    expect(parseDashboardPath(path)).toEqual({ view: "history", selectedInvoiceId: null });
  }
});

test("back and forward restore section, invoice detail and editor without local state", async () => {
  const router = createMemoryRouter([{ path: "*", element: null }], { initialEntries: ["/customers"] });
  const current = () => parseDashboardPath(router.state.location.pathname);
  await router.navigate(dashboardPath("view", "invoice-1"));
  await router.navigate(dashboardPath("edit", "invoice-1"));
  expect(current()).toEqual({ view: "edit", selectedInvoiceId: "invoice-1" });
  await router.navigate(-1);
  expect(current()).toEqual({ view: "view", selectedInvoiceId: "invoice-1" });
  await router.navigate(-1);
  expect(current()).toEqual({ view: "customers", selectedInvoiceId: null });
  await router.navigate(1);
  expect(current()).toEqual({ view: "view", selectedInvoiceId: "invoice-1" });
  router.dispose();
});

test("malformed/unknown routes never leave an edit view without an invoice", () => {
  for (const path of ["/invoices", "/invoices/%zz", "/invoices/i/delete", "/elsewhere/invoices/i", "/setting/extra", "/customers/extra", "/invoices//edit"]) {
    expect(parseDashboardPath(path)).toEqual({ view: "list", selectedInvoiceId: null });
  }
});
