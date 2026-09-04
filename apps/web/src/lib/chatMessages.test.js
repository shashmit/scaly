import { expect, test } from "bun:test";
import {
  appendThinking,
  failPending,
  replacePending,
  setNotice,
} from "./chatMessages";

const user = { id: "u1", role: "user", content: "Bill Acme 500" };

test("appendThinking adds a pending assistant placeholder", () => {
  const next = appendThinking([user], "t1");
  expect(next).toHaveLength(2);
  expect(next[1]).toEqual({ id: "t1", role: "assistant", content: "", pending: true });
});

test("replacePending swaps the placeholder for the real reply in place", () => {
  const withThinking = appendThinking([user], "t1");
  const next = replacePending(withThinking, "t1", {
    role: "assistant",
    content: "Drafted it.",
    proposal: { customerName: "Acme" },
  });
  expect(next).toHaveLength(2);
  expect(next[1].id).toBe("t1");
  expect(next[1].pending).toBeUndefined();
  expect(next[1].content).toBe("Drafted it.");
  expect(next[1].proposal).toEqual({ customerName: "Acme" });
});

test("failPending turns the placeholder into an error note, not a toast", () => {
  const withThinking = appendThinking([user], "t1");
  const next = failPending(withThinking, "t1", "Rate limit exceeded");
  expect(next[1]).toEqual({
    id: "t1",
    role: "assistant",
    content: "",
    notice: { variant: "error", text: "Rate limit exceeded" },
  });
});

test("setNotice attaches and clears a note on a specific message", () => {
  const messages = [user, { id: "a1", role: "assistant", content: "ok" }];
  const noted = setNotice(messages, "a1", { variant: "success", text: "Invoice INV-1 created." });
  expect(noted[1].notice).toEqual({ variant: "success", text: "Invoice INV-1 created." });
  expect(noted[0].notice).toBeUndefined();
  const cleared = setNotice(noted, "a1", undefined);
  expect(cleared[1].notice).toBeUndefined();
});
