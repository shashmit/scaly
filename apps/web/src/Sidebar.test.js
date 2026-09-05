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
