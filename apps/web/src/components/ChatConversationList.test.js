import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatConversationList, formatConversationDate } from "./ChatConversationList";

const now = new Date(2026, 8, 4, 15, 0, 0).getTime();

test("dates read as today, yesterday, or a short date", () => {
  expect(formatConversationDate(now - 60_000, now)).toBe("Today");
  expect(formatConversationDate(now - 24 * 60 * 60 * 1000, now)).toBe("Yesterday");
  expect(formatConversationDate(new Date(2026, 7, 20).getTime(), now)).toBe("Aug 20");
});

test("lists conversations by opening message and marks the active one", () => {
  const html = renderToStaticMarkup(
    createElement(ChatConversationList, {
      conversations: [
        { conversationId: "a", title: "Bill Meridian 12 hours", lastAt: now, messageCount: 2 },
        { conversationId: "b", title: "What's overdue?", lastAt: now - 1, messageCount: 1 },
      ],
      activeId: "b",
      onSelect: () => {},
    }),
  );
  expect(html).toContain("Bill Meridian 12 hours");
  expect(html).toContain("What&#x27;s overdue?");
  expect(html.match(/chat-convo-item--active/g)).toHaveLength(1);
  expect(html).toContain('aria-current="true"');
});

test("an empty account gets a pointer, not a blank rail", () => {
  const html = renderToStaticMarkup(
    createElement(ChatConversationList, { conversations: [], activeId: null, onSelect: () => {} }),
  );
  expect(html).toContain("Nothing yet");
});

test("conversation history has a collapsed mobile toggle without hiding the desktop rail", () => {
  const html = renderToStaticMarkup(
    createElement(ChatConversationList, { conversations: [], activeId: null, onSelect: () => {} }),
  );
  expect(html).toContain('<div class="chat-convo-shell">');
  expect(html).toContain('class="chat-convo-toggle" aria-expanded="false"');
  expect(html).toContain('aria-label="Conversations"');
});

test("a failed history request offers a retry instead of pretending history is empty", () => {
  const html = renderToStaticMarkup(
    createElement(ChatConversationList, {
      conversations: [],
      activeId: null,
      onSelect: () => {},
      error: "Could not load conversations.",
      onRetry: () => {},
    }),
  );
  expect(html).toContain("Could not load conversations.");
  expect(html).toContain(">Retry<");
  expect(html).not.toContain("Nothing yet");
});
