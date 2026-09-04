/**
 * State transitions for the assistant transcript. Progress and failures live in
 * the transcript itself (a thinking bubble, a note under a message) rather
 * than in toasts, so the feedback sits where the user is looking.
 */
export type ChatNoticeVariant = "info" | "success" | "error";

export interface ChatNotice {
  variant: ChatNoticeVariant;
  text: string;
}

export interface ChatMessageBase {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** True while the assistant is still working on this reply. */
  pending?: boolean;
  /** Status shown under the bubble: the outcome of an action on this message. */
  notice?: ChatNotice;
}

export const createMessageId = () =>
  `${Date.now()}-${Math.random().toString(16).slice(2)}`;

/** Adds the placeholder the thinking indicator renders into. */
export function appendThinking<T extends ChatMessageBase>(
  messages: T[],
  id: string,
): T[] {
  return [...messages, { id, role: "assistant", content: "", pending: true } as T];
}

/** Fills the placeholder with the real reply, keeping its position and id. */
export function replacePending<T extends ChatMessageBase>(
  messages: T[],
  id: string,
  reply: Omit<T, "id" | "pending">,
): T[] {
  return messages.map((message) =>
    message.id === id ? ({ ...reply, id } as T) : message,
  );
}

/** Replaces the placeholder with an inline error so nothing is lost silently. */
export function failPending<T extends ChatMessageBase>(
  messages: T[],
  id: string,
  errorText: string,
): T[] {
  return messages.map((message) =>
    message.id === id
      ? ({
          id,
          role: "assistant",
          content: "",
          notice: { variant: "error", text: errorText },
        } as T)
      : message,
  );
}

export function setNotice<T extends ChatMessageBase>(
  messages: T[],
  id: string,
  notice: ChatNotice | undefined,
): T[] {
  return messages.map((message) => {
    if (message.id !== id) return message;
    if (!notice) {
      const { notice: _omit, ...rest } = message;
      return rest as T;
    }
    return { ...message, notice };
  });
}
