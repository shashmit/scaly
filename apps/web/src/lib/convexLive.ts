import { useEffect, useState } from "react";
import { useConvex, useConvexAuth, useMutation } from "convex/react";
import { getFunctionName, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { isDeletedAccountError } from "../../../../convex/lib/account";

/**
 * Live reads straight from Convex.
 *
 * The workspace used to fetch everything through the Express API and then
 * re-fetch on window focus and after each mutation. A subscription instead
 * stays current by itself: when an invoice is created, paid or deleted, by
 * this tab or any other, every screen reading it updates.
 *
 * Writes still go through the API, which owns validation and the AI routes.
 */
export type Live<T> = {
  data: T | undefined;
  error: Error | null;
  /** True until the first result (or error) arrives. */
  loading: boolean;
};

const IDLE = { data: undefined, error: null, loading: true };

/**
 * Subscribes to a query. Unlike `useQuery`, a failing query is returned as
 * `error` instead of thrown during render, so a screen can show a retryable
 * message. Pass "skip" until the session is ready.
 */
export function useLiveQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query> | "skip",
): Live<FunctionReturnType<Query>> {
  const convex = useConvex();
  const [state, setState] = useState<Live<FunctionReturnType<Query>>>(IDLE);
  const name = getFunctionName(query);
  const key = args === "skip" ? "skip" : JSON.stringify(args);

  useEffect(() => {
    if (args === "skip") { setState(IDLE); return; }
    const watch = convex.watchQuery(query, args);
    const read = () => {
      try {
        const data = watch.localQueryResult();
        setState({ data, error: null, loading: data === undefined });
      } catch (cause) {
        setState({ data: undefined, error: cause instanceof Error ? cause : new Error(String(cause)), loading: false });
      }
    };
    read();
    return watch.onUpdate(read);
    // `name` and `key` stand in for the query reference and its arguments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convex, name, key]);

  return state;
}

/**
 * Whether live queries may run yet. Convex has to hold the session token, and
 * the account row has to exist: a first sign-in has no row until `ensure`
 * creates it, and every query would fail without one. This is also where
 * provisioning now happens once per session rather than once per request.
 */
export function useWorkspaceSession(): { ready: boolean; error: Error | null } {
  const { isAuthenticated } = useConvexAuth();
  const ensure = useMutation(api.users.ensure);
  const [state, setState] = useState<{ ready: boolean; error: Error | null }>({ ready: false, error: null });

  useEffect(() => {
    if (!isAuthenticated) { setState({ ready: false, error: null }); return; }
    let active = true;
    ensure({})
      .then(() => { if (active) setState({ ready: true, error: null }); })
      .catch((cause) => {
        if (!active) return;
        reportDeletedAccount(cause);
        setState({ ready: false, error: cause instanceof Error ? cause : new Error(String(cause)) });
      });
    return () => { active = false; };
  }, [isAuthenticated, ensure]);

  return state;
}

/** The API signals a deleted account with this event; live reads do the same. */
export function reportDeletedAccount(error: unknown) {
  if (isDeletedAccountError(error) && typeof window !== "undefined") {
    window.dispatchEvent(new Event("scaly:account-deleted"));
  }
}

/** A person-readable message from a Convex error, without the request id and stack. */
export function liveErrorMessage(error: Error): string {
  // A refusal carries its sentence as data; production redacts everything else
  // to "Server Error", which tells the reader nothing.
  const data = (error as Error & { data?: unknown }).data;
  if (typeof data === "string" && data.trim()) return data.trim();
  const rule = /Uncaught (?:Convex)?Error: ([^\n]+)/.exec(error.message);
  if (!rule && /Server Error\s*$/.test(error.message.trim())) return "Something went wrong while loading.";
  return (rule ? rule[1] : error.message).trim() || "Something went wrong while loading.";
}
