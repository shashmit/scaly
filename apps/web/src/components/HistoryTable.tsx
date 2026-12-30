import type { ClientGroup, GroupLoadState } from "../lib/invoiceGroups";
import { EMPTY_GROUP, formatCents, unloadedCount } from "../lib/invoiceGroups";
import { clientCells, clientColumns, ledgerCells, ledgerColumns, type LedgerCell } from "../lib/invoiceLedger";

/** The client rollup nests invoices under its totals, so both are this wide. */
export const HISTORY_COLUMNS = ledgerColumns.length;

/** `cell-<key>` lets a phone lay a row out as two lines instead of scrolling. */
const cellClass = (cell: LedgerCell) => [
  `cell-${cell.key}`,
  cell.numeric ? "td-num" : "",
  cell.key === "total" ? "td-end" : "",
  cell.strong ? "is-strong" : "",
  cell.muted ? "is-muted" : "",
].filter(Boolean).join(" ");

function InvoiceRow({ invoice, selectedInvoiceId, onSelect, nested = false }: {
  invoice: any;
  selectedInvoiceId: string | null;
  onSelect: (id: string) => void;
  nested?: boolean;
}) {
  const selected = invoice._id === selectedInvoiceId;
  const classes = ["history-row"];
  if (selected) classes.push("history-row--selected");
  if (nested) classes.push("history-row--nested");
  return (
    <tr className={classes.join(" ")} onClick={() => onSelect(invoice._id)} aria-current={selected ? "true" : undefined}>
      {ledgerCells(invoice, formatCents).map(cell => (
        <td key={cell.key} className={cellClass(cell)}>
          {cell.key === "invoiceNumber"
            // A real button, so the row can be opened from the keyboard.
            ? <button type="button" className="row-link" onClick={(event) => { event.stopPropagation(); onSelect(invoice._id); }}>{cell.text}</button>
            // The group header above a nested row already names the client.
            : cell.key === "party" && nested ? ""
            : cell.kind === "status" ? <span className={`status-pill ${cell.statusClass}`}>{cell.text}</span>
            : cell.text}
          {cell.note && <span className="cell-note">{cell.note}</span>}
        </td>
      ))}
    </tr>
  );
}

/** Every invoice, newest first. */
export function HistoryTable({ invoices, selectedInvoiceId, onSelect, empty }: {
  invoices: any[];
  selectedInvoiceId: string | null;
  onSelect: (id: string) => void;
  empty: React.ReactNode;
}) {
  if (invoices.length === 0) return <>{empty}</>;
  return (
    <table className="table ledger-table">
      <thead>
        <tr>
          {ledgerColumns.map(column => (
            <th key={column.key} className={column.key === "total" ? "td-end" : undefined}>{column.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {invoices.map(invoice => (
          <InvoiceRow key={invoice._id} invoice={invoice} selectedInvoiceId={selectedInvoiceId} onSelect={onSelect} />
        ))}
      </tbody>
    </table>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? "group-chevron group-chevron--open" : "group-chevron"}
      width="14" height="14" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function ClientRows({ group, state, expanded, currency, selectedInvoiceId, onToggle, onSelect, onLoadMore }: {
  group: ClientGroup;
  state: GroupLoadState;
  expanded: boolean;
  currency: string;
  selectedInvoiceId: string | null;
  onToggle: (group: ClientGroup) => void;
  onSelect: (id: string) => void;
  onLoadMore: (group: ClientGroup) => void;
}) {
  const remaining = unloadedCount(group, state);
  return (
    <>
      <tr className="client-group-row" onClick={() => onToggle(group)} aria-expanded={expanded}>
        {clientCells(group, currency, formatCents).map(cell => (
          <td key={cell.key} className={cellClass(cell)}>
            {/* A real button so the row is reachable and toggleable by keyboard;
                its click bubbles to the row handler. */}
            {cell.key === "name" ? (
              <button type="button" className="group-toggle">
                <Chevron open={expanded} />
                <span>{cell.text}</span>
              </button>
            ) : cell.text}
          </td>
        ))}
      </tr>

      {expanded && state.invoices.map(invoice => (
        <InvoiceRow key={invoice._id} invoice={invoice} selectedInvoiceId={selectedInvoiceId} onSelect={onSelect} nested />
      ))}

      {expanded && state.loading && (
        <tr className="group-status-row">
          <td colSpan={HISTORY_COLUMNS}>Loading invoices…</td>
        </tr>
      )}

      {expanded && state.error && (
        <tr className="group-status-row">
          <td colSpan={HISTORY_COLUMNS}>
            <span className="text-error">{state.error}</span>{" "}
            <button type="button" className="ghostButton" onClick={() => onLoadMore(group)}>Retry</button>
          </td>
        </tr>
      )}

      {expanded && !state.loading && !state.error && !state.isDone && state.invoices.length > 0 && (
        <tr className="group-status-row">
          <td colSpan={HISTORY_COLUMNS}>
            <button type="button" className="ghostButton" onClick={() => onLoadMore(group)}>
              Show {remaining > 0 ? `${remaining} more` : "more"}
            </button>
          </td>
        </tr>
      )}
    </>
  );
}

/** One expandable row per client, each carrying that client's billed total. */
export function ClientGroupTable({ groups, states, expanded, currency, selectedInvoiceId, onToggle, onSelect, onLoadMore, empty }: {
  groups: ClientGroup[];
  states: Record<string, GroupLoadState>;
  expanded: Record<string, boolean>;
  currency: string;
  selectedInvoiceId: string | null;
  onToggle: (group: ClientGroup) => void;
  onSelect: (id: string) => void;
  onLoadMore: (group: ClientGroup) => void;
  empty: React.ReactNode;
}) {
  if (groups.length === 0) return <>{empty}</>;
  return (
    <table className="table ledger-table client-group-table">
      <thead>
        <tr>
          {clientColumns.map(column => (
            <th key={column.key} className={column.key === "total" ? "td-end" : undefined}>{column.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map(group => (
          <ClientRows
            key={group.customerId}
            group={group}
            state={states[group.customerId] ?? EMPTY_GROUP}
            expanded={Boolean(expanded[group.customerId])}
            currency={currency}
            selectedInvoiceId={selectedInvoiceId}
            onToggle={onToggle}
            onSelect={onSelect}
            onLoadMore={onLoadMore}
          />
        ))}
      </tbody>
    </table>
  );
}
