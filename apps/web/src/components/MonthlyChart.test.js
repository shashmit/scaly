import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MonthlyChart, axisTicks } from "./MonthlyChart";

const render = (months) => renderToStaticMarkup(createElement(MonthlyChart, { months, currency: "USD" }));

test("the axis starts at zero, uses round steps and clears the tallest month", () => {
  for (const max of [1, 99, 4200, 602000, 7_654_321]) {
    const ticks = axisTicks(max);
    expect(ticks[0]).toBe(0);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
    expect(ticks.length).toBeLessThanOrEqual(5);
  }
  expect(axisTicks(6000)).toEqual([0, 2000, 4000, 6000]);
  expect(axisTicks(0)).toEqual([0]);
});

test("each column names its month, amount and payments for a screen reader", () => {
  const html = render([{ month: "2026-08", revenue: 21000, count: 1 }, { month: "2026-09", revenue: 42000, count: 2 }]);
  expect(html).toContain('aria-label="Aug 2026: $210.00, 1 payment"');
  expect(html).toContain('aria-label="Sep 2026: $420.00, 2 payments"');
  expect(html).not.toContain("Forecast");
});

test("a forecast is drawn and named differently, and left out when it is zero", () => {
  const received = { month: "2026-09", revenue: 42000, count: 2 };
  const html = render([received, { month: "2026-10", revenue: 30000, isForecast: true }]);
  expect(html).toContain('aria-label="Oct 2026: $300.00, forecast"');
  expect(html).toContain("month-chart-legend");
  expect(render([received, { month: "2026-10", revenue: 0, isForecast: true }])).not.toContain("Oct");
});
