import { groupingModes, ledgerTabs, type GroupingId, type LedgerTab } from "../lib/invoiceLedger";

/** Slides the ledger between the invoices you raised and the ones raised on you. */
export function LedgerToggle({ active, onSelect, unpaidCount = 0 }: {
  active: LedgerTab;
  onSelect: (tab: LedgerTab) => void;
  unpaidCount?: number;
}) {
  return (
    <div className="ledger-toggle" role="tablist" aria-label="Invoice direction">
      {ledgerTabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          className={tab.id === active.id ? "ledger-toggle-option is-active" : "ledger-toggle-option"}
          aria-selected={tab.id === active.id}
          onClick={() => onSelect(tab)}
        >
          {tab.label}
          {tab.id === "received" && unpaidCount > 0 && (
            <span className="ledger-toggle-count" aria-label={`${unpaidCount} unpaid`}>{unpaidCount}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Rearranges the raised side without changing which side you are on. It sits a
 * level below LedgerToggle in the page's hierarchy, so it is a compact inset
 * segment rather than a second row of underlined tabs competing with the first.
 */
export function GroupingToggle({ active, onSelect }: {
  active: GroupingId;
  onSelect: (id: GroupingId) => void;
}) {
  return (
    <div className="grouping-toggle" role="tablist" aria-label="Arrange invoices">
      {groupingModes.map((mode) => (
        <button
          key={mode.id}
          type="button"
          role="tab"
          className={mode.id === active ? "grouping-toggle-option is-active" : "grouping-toggle-option"}
          aria-selected={mode.id === active}
          onClick={() => onSelect(mode.id)}
        >
          {mode.label}
        </button>
      ))}
    </div>
  );
}
