import { expect, test } from "bun:test";

test("dashboard prompts use a real customer and surface overdue work", async () => {
  const module = await import("./dashboardSuggestions").catch(() => null);
  expect(module?.dashboardSuggestions).toBeFunction();
  if (!module) return;

  const prompts = module.dashboardSuggestions({
    customers: [{ name: "Meridian Labs" }],
    hasOverdue: true,
  });

  expect(prompts[0]).toContain("Meridian Labs");
  expect(prompts.some((prompt) => /overdue/i.test(prompt))).toBe(true);
  expect(prompts).toHaveLength(3);
});
