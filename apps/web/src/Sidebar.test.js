import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { Sidebar } from "./components/Sidebar";

test("moves settings and docs from primary navigation into the user menu", () => {
  const html = renderToStaticMarkup(
    createElement(
      StaticRouter,
      { location: "/dashboard" },
      createElement(Sidebar, {
        currentView: "list",
        onChangeView: () => {},
        userName: "Avery Stone",
        onSignOut: () => {},
      }),
    ),
  );

  const primaryNavigation = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";

  expect(primaryNavigation).not.toContain("Settings");
  expect(primaryNavigation).not.toContain("Docs");
  expect(html).toContain("Avery Stone");
  expect(html).toContain('aria-label="Open account menu"');
  expect(html).toContain("Settings");
  expect(html).toContain("Docs");
  expect(html).toContain("Sign out");
});

test("renders the hero landscape across the full sidebar", () => {
  const html = renderToStaticMarkup(
    createElement(
      StaticRouter,
      { location: "/dashboard" },
      createElement(Sidebar, {
        currentView: "list",
        onChangeView: () => {},
        userName: "Avery Stone",
        onSignOut: () => {},
      }),
    ),
  );

  expect(html).toContain('class="sidebar-scene"');
  expect(html).toContain('data-scene-layer="sky"');
  expect(html).toContain('data-scene-layer="clouds"');
  expect(html).toContain('data-scene-layer="hills"');
  expect(html).toContain('data-scene-layer="road"');
  expect(html).not.toContain('class="sidebar-hills"');
});

test("the sent-invoices section is labelled Invoices, not History", () => {
  const html = renderToStaticMarkup(
    createElement(
      StaticRouter,
      { location: "/dashboard" },
      createElement(Sidebar, { currentView: "list", onChangeView: () => {}, userName: "Avery Stone", onSignOut: () => {} }),
    ),
  );
  const primaryNavigation = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  expect(primaryNavigation).toContain("Invoices");
  expect(primaryNavigation).not.toContain("History");
});

// ---------------------------------------------------------------------------
// Mobile shell: below 900px the drawer is replaced by a bottom tab bar that
// carries every sidebar destination, plus an account sheet.
// ---------------------------------------------------------------------------
import { MobileShell } from "./components/Sidebar";
import { createHistorySheetController, isVirtualKeyboardOpen } from "./lib/mobileShell";

function renderMobile(props = {}) {
  return renderToStaticMarkup(
    createElement(
      StaticRouter,
      { location: "/dashboard" },
      createElement(MobileShell, {
        currentView: "list",
        onChangeView: () => {},
        userName: "Avery Stone",
        onSignOut: () => {},
        ...props,
      }),
    ),
  );
}

test("mobile ticket dock keeps five equal primary destinations with Invoices in the center", () => {
  const html = renderMobile();
  const tabBar = html.match(/<nav[^>]*class="mobile-tabbar[^"]*"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  for (const label of ["Dashboard", "Customers", "Invoices", "Analytics", "Account"]) {
    expect(tabBar).toContain(label);
  }
  expect(tabBar).not.toContain("Recurring");
  expect(tabBar.indexOf("Customers")).toBeLessThan(tabBar.indexOf("Invoices"));
  expect(tabBar.indexOf("Invoices")).toBeLessThan(tabBar.indexOf("Analytics"));
  expect(tabBar).not.toContain("mobile-tab--primary");
  expect(tabBar).not.toContain("History");
  expect(html).not.toContain('aria-label="Open navigation"');
  expect(html).not.toContain("sidebar-scene");
});

test("mobile shell marks the current tab and shows the unpaid count on Invoices", () => {
  const html = renderMobile({ currentView: "history", inboxCount: 3 });
  const active = html.match(/<button[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/button>/)?.[0] ?? "";
  expect(active).toContain("Invoices");
  expect(active).toContain(">3<");
});

test("received invoice routes keep Invoices selected in mobile navigation", () => {
  for (const currentView of ["inbox", "view"]) {
    const html = renderMobile({ currentView });
    const active = html.match(/<button[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/button>/)?.[0] ?? "";
    expect(active).toContain("Invoices");
  }
});

test("desktop sidebar does not render retired mobile drawer controls", () => {
  const html = renderToStaticMarkup(
    createElement(StaticRouter, { location: "/dashboard" }, createElement(Sidebar, { currentView: "list", onChangeView: () => {}, userName: "Avery Stone", onSignOut: () => {} })),
  );
  expect(html).not.toContain('aria-label="Open navigation"');
  expect(html).not.toContain('aria-label="Close navigation"');
});

test("mobile shell keeps account actions in a sheet, not the tab bar", () => {
  const html = renderMobile();
  const tabBar = html.match(/<nav[^>]*class="mobile-tabbar[^"]*"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  expect(tabBar).not.toContain("Sign out");
  expect(html).toContain('aria-label="Open account menu"');
  expect(html).toContain("Avery Stone");
  expect(html).toContain("Recurring");
  expect(html).toContain("Settings");
  expect(html).toContain("Docs");
  expect(html).toContain("Sign out");
});

test("Recurring lives in Account and marks the Account destination active", () => {
  const html = renderMobile({ currentView: "recurring" });
  const tabBar = html.match(/<nav[^>]*class="mobile-tabbar[^"]*"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  const account = tabBar.match(/<button[^>]*aria-label="Open account menu"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(account).toContain('aria-current="page"');
  const recurring = html.match(/<button[^>]*aria-current="page"[^>]*>[\s\S]*?Recurring[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(recurring).toContain("Recurring");
});

test("virtual keyboard detection ignores browser chrome but catches a keyboard", () => {
  // iOS Safari's toolbar collapsing shrinks the visual viewport by ~60-80px.
  expect(isVirtualKeyboardOpen(844, 780)).toBe(false);
  // A software keyboard takes at least a third of a phone screen.
  expect(isVirtualKeyboardOpen(844, 500)).toBe(true);
  expect(isVirtualKeyboardOpen(844, 844)).toBe(false);
  // Never a keyboard when the viewport grew (rotation resets the baseline).
  expect(isVirtualKeyboardOpen(390, 844)).toBe(false);
});

test("sheet actions run only after the synthetic browser-history entry is consumed", () => {
  const events = [];
  const controller = createHistorySheetController(() => events.push("closed"));
  const history = { state: { scalyMobileAccount: true }, back: () => events.push("back") };

  controller.dismiss(history, () => events.push("navigated"));
  expect(events).toEqual(["back"]);
  controller.complete();
  expect(events).toEqual(["back", "closed", "navigated"]);
});
