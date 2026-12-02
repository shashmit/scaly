/**
 * Sends uncaught browser errors to the API, which writes them to the server
 * log as structured lines (see apps/api/src/lib/log.ts). Before this, a crash
 * in someone's browser left no trace anywhere.
 *
 * Deliberately small: no dependency, a hard cap per page load, and it never
 * throws. Only signed-in sessions report, because the endpoint requires the
 * same bearer token as the rest of the API.
 */
type TokenGetter = () => Promise<string | null>;

const API_URL = import.meta.env?.DEV ? "" : import.meta.env?.VITE_API_URL ?? "";
const MAX_REPORTS_PER_PAGE = 10;

let getToken: TokenGetter = async () => null;
let sent = 0;
const seen = new Set<string>();

export function configureErrorReporting(tokenGetter: TokenGetter) {
  getToken = tokenGetter;
}

export function describeClientError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) return { message: `${error.name}: ${error.message}`, stack: error.stack };
  if (typeof error === "string") return { message: error };
  try { return { message: JSON.stringify(error) ?? String(error) }; } catch { return { message: String(error) }; }
}

/** True when this error should be sent: not a repeat, and under the page's cap. */
export function shouldReport(key: string, alreadySeen: Set<string>, count: number, max = MAX_REPORTS_PER_PAGE) {
  return !alreadySeen.has(key) && count < max;
}

export function reportError(error: unknown, kind: "render" | "window" | "promise" = "window") {
  try {
    const { message, stack } = describeClientError(error);
    const key = `${message}|${(stack ?? "").slice(0, 200)}`;
    if (!shouldReport(key, seen, sent)) return;
    seen.add(key);
    sent += 1;
    void getToken()
      .then((token) => {
        if (!token) return;
        return fetch(`${API_URL}/api/client-errors`, {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          // The path only: query strings and hashes can carry things a log should not.
          body: JSON.stringify({ kind, message: message.slice(0, 1000), stack: stack?.slice(0, 4000), path: window.location.pathname }),
        });
      })
      .catch(() => { /* Reporting must never become its own error. */ });
  } catch { /* Same. */ }
}

export function installGlobalErrorReporting() {
  window.addEventListener("error", (event) => reportError(event.error ?? event.message, "window"));
  window.addEventListener("unhandledrejection", (event) => reportError(event.reason, "promise"));
}
