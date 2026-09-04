import { expect, test } from "bun:test";

test("old conversation transcripts keep runs outside the model context window", async () => {
  const history = await import("./history").catch(() => null);
  expect(history?.buildTranscriptMessages).toBeFunction();
  if (!history) return;

  const runs = Array.from({ length: 12 }, (_, index) => ({
    input: `Question ${index + 1}`,
    output: `Answer ${index + 1}`,
  }));

  expect(history.buildTranscriptMessages(runs)).toHaveLength(24);
  expect(history.buildTranscriptMessages(runs)[0]).toEqual({
    role: "user",
    content: "Question 1",
  });
  expect(history.buildModelContextMessages(runs)).toHaveLength(20);
  expect(history.buildModelContextMessages(runs)[0]).toEqual({
    role: "user",
    content: "Question 3",
  });
});
