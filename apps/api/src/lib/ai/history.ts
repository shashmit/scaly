export interface StoredChatRun {
  input: string;
  output?: string | null;
}

export interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

/** How many prior runs are replayed to the model for the next response. */
const MODEL_CONTEXT_RUNS = 10;

const expandRuns = (runs: StoredChatRun[]): ChatHistoryMessage[] => {
  const messages: ChatHistoryMessage[] = [];
  runs.forEach((run) => {
    if (run.input) messages.push({ role: "user", content: run.input });
    if (run.output) messages.push({ role: "assistant", content: run.output });
  });
  return messages;
};

/** Bounded context for the next model call. */
export const buildModelContextMessages = (runs: StoredChatRun[]) =>
  expandRuns(runs.slice(-MODEL_CONTEXT_RUNS));

/** Complete saved transcript for the conversation UI. */
export const buildTranscriptMessages = (runs: StoredChatRun[]) =>
  expandRuns(runs);
