import { useState } from "react";
import type { ChatConversationSummary } from "../lib/api";

/** "Today", "Yesterday", or a short date, for the conversation rail. */
export function formatConversationDate(lastAt: number, now: number = Date.now()): string {
  const day = 24 * 60 * 60 * 1000;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const start = startOfToday.getTime();
  if (lastAt >= start) return "Today";
  if (lastAt >= start - day) return "Yesterday";
  return new Date(lastAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * The rail of past conversations inside the assistant sheet. Each row is the
 * conversation's opening message, so it reads like a list of things you asked.
 */
export function ChatConversationList({
  conversations,
  activeId,
  onSelect,
  loading,
  error,
  onRetry,
  disabled,
}: {
  conversations: ChatConversationSummary[];
  activeId: string | null;
  onSelect: (conversationId: string) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  disabled?: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className={`chat-convo-shell${mobileOpen ? " chat-convo-shell--open" : ""}`}>
      <button
        className="chat-convo-toggle"
        aria-expanded={mobileOpen}
        aria-controls="chat-conversations"
        type="button"
        onClick={() => setMobileOpen((open) => !open)}
      >
        Conversations
      </button>
      <nav id="chat-conversations" className="chat-convo-list" aria-label="Conversations">
        <span className="eyebrow chat-convo-list-title">Conversations</span>
        {error ? (
          <div className="chat-convo-error" role="alert">
            <p>{error}</p>
            {onRetry && <button className="secondaryButton" type="button" onClick={onRetry}>Retry</button>}
          </div>
        ) : conversations.length === 0 ? (
          <p className="chat-convo-empty">
            {loading ? "Loading…" : "Nothing yet. Your conversations will collect here."}
          </p>
        ) : (
          <ul className="chat-convo-items">
            {conversations.map((conversation) => {
              const active = conversation.conversationId === activeId;
              return (
                <li key={conversation.conversationId}>
                  <button
                    type="button"
                    disabled={disabled}
                    className={`chat-convo-item ${active ? "chat-convo-item--active" : ""}`}
                    aria-current={active ? "true" : undefined}
                    onClick={() => {
                      onSelect(conversation.conversationId);
                      setMobileOpen(false);
                    }}
                  >
                    <span className="chat-convo-item-title">{conversation.title || "Untitled"}</span>
                    <span className="chat-convo-item-meta">{formatConversationDate(conversation.lastAt)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </div>
  );
}
