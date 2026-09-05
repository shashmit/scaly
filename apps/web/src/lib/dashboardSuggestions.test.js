import { expect, test } from "bun:test";

test("dashboard prompts surface overdue work without the sample billing pill", async () => {
  const module = await import("./dashboardSuggestions").catch(() => null);
  expect(module?.dashboardSuggestions).toBeFunction();
  if (!module) return;

  const prompts = module.dashboardSuggestions({
    hasOverdue: true,
  });

  expect(prompts.some((prompt) => prompt.startsWith("Bill "))).toBe(false);
  expect(prompts.some((prompt) => /overdue/i.test(prompt))).toBe(true);
  expect(prompts).toHaveLength(2);
});
