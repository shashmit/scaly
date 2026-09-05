/**
 * Paging for lists that arrive whole and are sliced in the browser, which is
 * how customers load. Invoices page against a cursor instead — see PagerState
 * in invoiceLedger.ts — but both surfaces share PAGE_SIZE so "one page" means
 * the same number of rows wherever you are.
 */

export const PAGE_SIZE = 15;

/** Whether the list is long enough to be worth a pager at all. */
export function hasPages(total: number, size: number = PAGE_SIZE): boolean {
  return total > size;
}

export function pageCount(total: number, size: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size));
}

export function pageSlice<T>(items: T[], page: number, size: number = PAGE_SIZE): T[] {
  const start = page * size;
  return items.slice(start, start + size);
}

/**
 * Keeps the current page inside the list. Deleting the only customer on the
 * last page would otherwise leave the table empty with no way back.
 */
export function clampPage(page: number, total: number, size: number = PAGE_SIZE): number {
  return Math.min(Math.max(0, page), pageCount(total, size) - 1);
}
