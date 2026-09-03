import { describe, expect, test } from "bun:test";
import * as revenueAnalytics from "./RevenueAnalytics";

describe("revenue breakdown", () => {
  test("shows only months backed by recorded payments", () => {
    const months = [
      { month: "2026-09", revenue: 0, count: 0 },
      { month: "2026-08", revenue: 12500, count: 2 },
      { month: "2026-07", revenue: 0, count: 0 },
    ];

    expect(revenueAnalytics.recordedRevenueMonths?.(months)).toEqual([
      { month: "2026-08", revenue: 12500, count: 2 },
    ]);
  });

  test("keeps a real payment month even when currency conversion has no rate", () => {
    const months = [{ month: "2026-09", revenue: 0, count: 1 }];

    expect(revenueAnalytics.recordedRevenueMonths?.(months)).toEqual(months);
  });
});
