/**
 * One JSON object per line, so the host's log search can filter on fields
 * (`level:error source:web`) instead of grepping free text. This is the
 * project's error tracking until a hosted tracker is connected; forwarding to
 * one means adding a call inside `logError` and nowhere else.
 */
type Fields = Record<string, unknown>;

const clip = (value: unknown, max: number) => {
  if (value === undefined || value === null) return undefined;
  const text = typeof value === "string" ? value : String(value);
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

export function describeError(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: clip(error.message, 2000), stack: clip(error.stack, 6000) };
  }
  return { name: "NonError", message: clip(error, 2000) };
}

export function logError(event: string, fields: Fields = {}) {
  console.error(JSON.stringify({ level: "error", event, at: new Date().toISOString(), ...fields }));
}

export { clip };
