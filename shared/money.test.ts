import { expect, test } from "bun:test";
import { groupedAmount, joinMoney } from "./money";

const money = (symbol: string, cents: number) => joinMoney(symbol, groupedAmount(cents));

test("negative amounts lead with the sign and zero is never negative", () => {
  expect(money("$", -500)).toBe("-$5.00");
  expect(money("CHF", -123456)).toBe("-CHF 1,234.56");
  expect(money("$", -0)).toBe("$0.00");
  expect(money("A$", 12000)).toBe("A$120.00");
});
