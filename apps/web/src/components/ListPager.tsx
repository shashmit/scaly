/**
 * The Prev / Page N / Next cluster, shared by every paged list. Invoices page
 * against a cursor and cannot know how many pages there are, so `totalPages`
 * is optional; customers slice a list they already hold and can say "of 4".
 *
 * Deciding whether to render this at all belongs to the caller: `hasPages` for
 * a counted list, `pagerHasPages` for a cursor.
 */
export function ListPager({ page, totalPages, canPrev, canNext, onPrev, onNext, label }: {
  /** One-based, because it is shown to the reader. */
  page: number;
  totalPages?: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** Names the control when a page carries more than one list. */
  label?: string;
}) {
  return (
    <nav className="list-pager" aria-label={`${label ? `${label} ` : ""}pagination`}>
      <button type="button" className="secondaryButton" onClick={onPrev} disabled={!canPrev}>
        Prev
      </button>
      <span className="text-muted text-sm mono">
        {totalPages === undefined ? `Page ${page}` : `Page ${page} of ${totalPages}`}
      </span>
      <button type="button" className="secondaryButton" onClick={onNext} disabled={!canNext}>
        Next
      </button>
    </nav>
  );
}
