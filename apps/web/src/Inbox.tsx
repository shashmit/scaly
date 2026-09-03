import { useEffect, useState } from "react";
import { invoicesApi } from "./lib/api";
import { Loader } from "./components/Loader";
import { ViewInvoice } from "./ViewInvoice";
import { EmptyState } from "./components/EmptyState";

/** Invoices other connected businesses have sent to me. */
export function Inbox({ onChanged }: { onChanged?: () => void }) {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageCursors, setPageCursors] = useState<Array<string | null>>([null]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [isDone, setIsDone] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const pageSize = 20;

  useEffect(() => { loadPage(null); }, []);

  const loadPage = async (cursor: string | null) => {
    try {
      setLoading(true);
      const res = await invoicesApi.inbox({ cursor: cursor ?? undefined, limit: pageSize });
      setInvoices(res.invoices || []);
      setNextCursor(res.cursor);
      setIsDone(res.isDone);
    } catch (err: any) {
      setError(err.message || "Failed to load your inbox");
    } finally {
      setLoading(false);
    }
  };

  const fmtCurrency = (cents: number, currency: string) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

  const unpaid = invoices.filter((i) => i.status === "sent" || i.status === "overdue").length;

  if (loading) return <Loader label="Loading inbox..." />;
  if (error) return <div style={{ padding: "2rem", color: "var(--text-error)" }}>Error: {error}</div>;

  const table = (
    <table className="table">
      <thead>
        <tr>
          <th>From</th>
          <th>Invoice</th>
          <th>Issued</th>
          <th>Due</th>
          <th>Amount</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {invoices.map((invoice) => (
          <tr key={invoice._id} onClick={() => setSelectedId(invoice._id)} style={{ cursor: "pointer" }}>
            <td style={{ fontWeight: 500 }}>{invoice.fromName || "Unknown"}</td>
            <td className="td-num">{invoice.invoiceNumber}</td>
            <td className="td-num" style={{ color: "var(--text-secondary)" }}>{invoice.issueDate || "-"}</td>
            <td className="td-num" style={{ color: "var(--text-secondary)" }}>{invoice.dueDate || "-"}</td>
            <td className="td-num" style={{ fontWeight: 500 }}>{fmtCurrency(invoice.totalCents, invoice.currency)}</td>
            <td><span className={`status-pill ${invoice.statusClass}`}>{invoice.statusLabel}</span></td>
          </tr>
        ))}
        {invoices.length === 0 && (
          <tr>
            <td colSpan={6} style={{ padding: 0 }}>
              <EmptyState
                icon="ticket"
                title="Nothing received yet"
                body="Share your business's connect code. Invoices other Scaly businesses send you will land here."
              />
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  return (
    <div className="page page-padded page-content inbox-page">
      <header className="header inbox-header">
        <div>
          <p className="header-subtitle">Received · {unpaid} unpaid</p>
          <h1 className="header-title">Inbox</h1>
          <p className="header-lede">Invoices other businesses have sent you.</p>
        </div>
        <div className="header-actions">
          <button
            className="secondaryButton"
            onClick={() => { const i = currentIndex - 1; setCurrentIndex(i); loadPage(pageCursors[i] ?? null); }}
            disabled={currentIndex === 0}
          >
            Prev
          </button>
          <span className="text-muted text-sm mono">Page {currentIndex + 1}</span>
          <button
            className="secondaryButton"
            onClick={() => { if (!nextCursor) return; setPageCursors((p) => [...p, nextCursor]); setCurrentIndex(currentIndex + 1); loadPage(nextCursor); }}
            disabled={isDone || !nextCursor}
          >
            Next
          </button>
        </div>
      </header>

      {selectedId ? (
        <div className="split-view inbox-split-view">
          <div className="split-panel" style={{ width: "450px" }}>
            <div className="card inbox-list-card">
              <div className="table-container inbox-table-scroll">{table}</div>
            </div>
          </div>
          <div className="split-panel" style={{ flex: 1 }}>
            <ViewInvoice
              invoiceId={selectedId}
              mode="received"
              isSidePanel
              readOnly
              onBack={() => setSelectedId(null)}
              onStatusChange={() => { loadPage(pageCursors[currentIndex] ?? null); onChanged?.(); }}
            />
          </div>
        </div>
      ) : (
        <div className="card inbox-list-card">
          <div className="table-container inbox-table-scroll">{table}</div>
        </div>
      )}
    </div>
  );
}
