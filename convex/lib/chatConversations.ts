export interface ConversationSummary {
  conversationId: string;
  title: string;
  lastAt: number;
  messageCount: number;
}

interface ChatRunSummary {
  conversationId?: string;
  kind: string;
  input: string;
  _creationTime: number;
}

/** Merges persisted conversations with older chats that only exist as runs. */
export function mergeConversationHistory(
  conversations: ConversationSummary[],
  runsNewestFirst: ChatRunSummary[],
): ConversationSummary[] {
  const byConversation = new Map(
    conversations.map((conversation) => [conversation.conversationId, { ...conversation }]),
  );
  const persistedIds = new Set(byConversation.keys());

  for (const run of runsNewestFirst) {
    if (run.kind !== "chat" || !run.conversationId || persistedIds.has(run.conversationId)) continue;
    const existing = byConversation.get(run.conversationId);
    if (existing) {
      existing.messageCount += 1;
      if (run.input.trim()) existing.title = run.input;
    } else {
      byConversation.set(run.conversationId, {
        conversationId: run.conversationId,
        title: run.input.trim() || "New conversation",
        lastAt: run._creationTime,
        messageCount: 1,
      });
    }
  }

  return Array.from(byConversation.values()).sort((a, b) => b.lastAt - a.lastAt);
}
