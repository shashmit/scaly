import { expect, test } from "bun:test";

test("history includes empty conversations and legacy run-only conversations", async () => {
  const module = await import("./chatConversations").catch(() => null);
  expect(module?.mergeConversationHistory).toBeFunction();
  if (!module) return;

  const history = module.mergeConversationHistory(
    [
      {
        conversationId: "new-chat",
        title: "New conversation",
        lastAt: 200,
        messageCount: 0,
      },
    ],
    [
      { conversationId: "legacy", kind: "chat", input: "Second question", _creationTime: 150 },
      { conversationId: "legacy", kind: "chat", input: "Opening question", _creationTime: 100 },
      { conversationId: undefined, kind: "risk_score", input: "Ignore me", _creationTime: 300 },
    ],
  );

  expect(history).toEqual([
    { conversationId: "new-chat", title: "New conversation", lastAt: 200, messageCount: 0 },
    { conversationId: "legacy", title: "Opening question", lastAt: 150, messageCount: 2 },
  ]);
});
