import type { ClientGroup, GroupLoadState } from "../lib/invoiceGroups";
import { EMPTY_GROUP, formatCents, unloadedCount } from "../lib/invoiceGroups";
import { clientCells, clientColumns, ledgerCells, ledgerTabFor, type LedgerTab } from "../lib/invoiceLedger";

/** Client grouping only exists for invoices you raised, so it is always 5 wide. */
export const SENT_TAB = ledgerTabFor("history");
export const HISTORY_COLUMNS = SENT_TAB.columns.length;

/**
 * Which columns a row has comes from the ledger tab, so the raised and received
 * sides render through one table. Nested rows blank the party column because
 * the group header above them already names it.
 */
function InvoiceCells({ invoice, tab, showParty }: { invoice: any; tab: LedgerTab; showParty: boolean }) {
  return (
    <>
      {ledgerCells(tab, invoice, formatCents).map(cell => (
        <td
          key={cell.key}
          className={[cell.numeric ? "td-num" : "", cell.key === "total" ? "td-end" : ""].filter(Boolean).join(" ") || undefined}
          style={{
            fontWeight: cell.strong ? 500 : undefined,
            color: cell.muted ? "var(--text-secondary)" : undefined,
          }}
        >
          {cell.key === "party" && !showParty
            ? ""
            : cell.kind === "status"
              ? <span className={`status-pill ${cell.statusClass}`}>{cell.text}</span>
              : cell.text}
        </td>
      ))}
    </>
  );
}

function InvoiceRow({ invoice, tab, selectedInvoiceId, onSelect, nested = false }: {
  invoice: any;
  tab: LedgerTab;
  selectedInvoiceId: string | null;
  onSelect: (id: string) => void;
  nested?: boolean;
}) {
  const selected = invoice._id === selectedInvoiceId;
  const classes = ["history-row"];
  if (selected) classes.push("history-row--selected");
  if (nested) classes.push("history-row--nested");
  return (
    <tr
      className={classes.join(" ")}
      onClick={() => onSelect(invoice._id)}
      aria-current={selected ? "true" : undefined}
    >
      <InvoiceCells invoice={invoice} tab={tab} showParty={!nested} />
    </tr>
  );
}

/** The flat, chronological archive for one side of the ledger. */
export function HistoryTable({ tab, invoices, selectedInvoiceId, onSelect, empty }: {
  tab: LedgerTab;
  invoices: any[];
  selectedInvoiceId: string | null;
  onSelect: (id: string) => void;
  empty: React.ReactNode;
}) {
  return (
    <table className="table">
      <thead>
        <tr>
          {tab.columns.map(column => (
            <th key={column.key} className={column.key === "total" ? "td-end" : undefined}>{column.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {invoices.map(invoice => (
          <InvoiceRow key={invoice._id} invoice={invoice} tab={tab} selectedInvoiceId={selectedInvoiceId} onSelect={onSelect} />
        ))}
        {invoices.length === 0 && (
          <tr>
            <td colSpan={tab.columns.length} style={{ padding: 0 }}>{empty}</td>
          </tr>
        )}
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
          <td
            key={cell.key}
            className={[cell.numeric ? "td-num" : "", cell.key === "total" ? "group-total td-end" : ""].filter(Boolean).join(" ") || undefined}
            style={{
              fontWeight: cell.strong ? 600 : undefined,
              color: cell.muted ? "var(--text-secondary)" : undefined,
            }}
          >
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
        <InvoiceRow key={invoice._id} invoice={invoice} tab={SENT_TAB} selectedInvoiceId={selectedInvoiceId} onSelect={onSelect} nested />
      ))}

      {expanded && state.loading && (
        <tr className="group-status-row">
          <td colSpan={HISTORY_COLUMNS}>Loading invoices…</td>
        </tr>
      )}

      {expanded && state.error && (
        <tr className="group-status-row">
          <td colSpan={HISTORY_COLUMNS}>
            <span style={{ color: "var(--text-error)" }}>{state.error}</span>{" "}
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
  return (
    <table className="table client-group-table">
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
        {groups.length === 0 && (
          <tr>
            <td colSpan={HISTORY_COLUMNS} style={{ padding: 0 }}>{empty}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
