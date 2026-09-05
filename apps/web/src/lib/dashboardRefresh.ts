/** Serialize snapshot requests. A write during a read schedules one fresh read. */
export function createDashboardRefresh(read: () => Promise<void>) {
  let pending: Promise<void> | null = null;
  let dirty = false;
  let active = true;
  return {
    refresh(invalidate = true): Promise<void> {
      if (!active) return Promise.resolve();
      if (pending) {
        dirty ||= invalidate;
        return pending;
      }
      pending = (async () => {
        do {
          dirty = false;
          await read();
        } while (active && dirty);
      })().finally(() => { pending = null; });
      return pending;
    },
    dispose() { active = false; dirty = false; },
  };
}

export function affectsDashboard(path: unknown): boolean {
  if (typeof path !== "string") return false;
  return /^\/api\/(invoices|payments|customers|businesses|users|recurring|connections)(\/|$)/.test(path)
    || path === "/api/ai/invoice/confirm";
}
