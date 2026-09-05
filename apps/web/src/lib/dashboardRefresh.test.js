import { expect, test } from "bun:test";
import { affectsDashboard, createDashboardRefresh } from "./dashboardRefresh";

const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};

test("focus refreshes reuse an in-flight snapshot", async () => {
  const request = deferred();
  let reads = 0;
  const queue = createDashboardRefresh(async () => { reads++; await request.promise; });
  const first = queue.refresh(false);
  expect(queue.refresh(false)).toBe(first);
  expect(queue.refresh(false)).toBe(first);
  request.resolve();
  await first;
  expect(reads).toBe(1);
});

test("writes during a request are followed by a fresh snapshot, coalescing repeated writes", async () => {
  const request = deferred();
  let reads = 0;
  const queue = createDashboardRefresh(async () => { reads++; if (reads === 1) await request.promise; });
  const first = queue.refresh(false);
  queue.refresh();
  queue.refresh();
  request.resolve();
  await first;
  expect(reads).toBe(2);
});

test("disposing a user's queue prevents queued and subsequent requests", async () => {
  const request = deferred();
  let reads = 0;
  const queue = createDashboardRefresh(async () => { reads++; await request.promise; });
  const first = queue.refresh();
  queue.refresh();
  queue.dispose();
  request.resolve();
  await first;
  await queue.refresh();
  expect(reads).toBe(1);
});

test("mutations affecting finances refresh the dashboard; chat conversations do not", () => {
  for (const path of ["/api/invoices/i/payments", "/api/payments/p", "/api/users/me/settings", "/api/customers/c", "/api/businesses/b", "/api/recurring/r", "/api/ai/invoice/confirm"]) expect(affectsDashboard(path)).toBe(true);
  for (const path of [undefined, "/api/ai/chat", "/api/ai/chats", "/api/ai/chat/c", "/api/invoices-other"]) expect(affectsDashboard(path)).toBe(false);
});
