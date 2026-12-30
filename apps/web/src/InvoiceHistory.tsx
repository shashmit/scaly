import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Plus } from "lucide-react";
import { Notice } from "./components/Notice";
import { INVOICE_STATUS_FILTERS, parseStatusFilter, type InvoiceStatusFilter } from "./lib/dashboardNavigation";
import { invoicesApi, paymentsApi } from "./lib/api";
import { createOperationIdentity } from "./lib/paymentForm";
import { Loader } from "./components/Loader";
import { ViewInvoice } from "./ViewInvoice";
import { EmptyState } from "./components/EmptyState";
import { ListPager } from "./components/ListPager";
import { ClientGroupTable, HistoryTable, SENT_TAB } from "./components/HistoryTable";
import { GroupingToggle, LedgerToggle } from "./components/InvoiceLedger";
import { PendingPaymentReports, type PendingPaymentReport } from "./components/PendingPaymentReports";
import {
  firstPage,
  pagerBack,
  pagerCursor,
  pagerForward,
  pagerHasPages,
  pagerLoaded,
  groupingModeFor,
  STATUS_FILTER_LABELS,
  type LedgerTab,
  type PagerState,
} from "./lib/invoiceLedger";
import {
  EMPTY_GROUP,
  appendPage,
  beginLoad,
  failLoad,
  type ClientGroup,
  type GroupLoadState,
} from "./lib/invoiceGroups";
import { PAGE_SIZE } from "./lib/listPaging";

type ViewMode = "flat" | "clients";

/** Invoices pulled per request when a client row is expanded. */
const GROUP_PAGE_SIZE = 50;

/**
 * Both sides of the ledger: invoices this business raised, and invoices other
 * connected businesses raised on it. They are separately paginated endpoints,
 * so the slider swaps which side is on screen rather than merging the two.
 * Client grouping and "New invoice" belong to the raised side only — there is
 * no server-side aggregate of what you owe each sender, and you do not raise
 * the invoices that land in the received side.
 */
export function InvoiceHistory({ tab, selectedInvoiceId = null, onSelect: setSelectedInvoiceId, onSelectTab, onSelectStatus, onNewInvoice, onOpenInvoice, onEdit, onChanged }: {
  tab: LedgerTab;
  selectedInvoiceId?: string | null;
  onSelect: (id: string | null) => void;
  onSelectTab: (tab: LedgerTab) => void;
  /** Narrows the raised side to one status; the choice lives in the URL. */
  onSelectStatus?: (status: InvoiceStatusFilter | null) => void;
  onNewInvoice?: () => void;
  /** Opens one of my own invoices (owner view), e.g. from a payment report. */
  onOpenInvoice?: (id: string) => void;
  /** Takes a draft of mine into the editor. */
  onEdit?: (id: string) => void;
  onChanged?: () => void;
}) {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pager, setPager] = useState<PagerState>(firstPage);
  const pageSize = PAGE_SIZE;

  // ?status= narrows the raised side. An open invoice has its own URL without
  // the query, so the last list filter is held while one is open and the list
  // is not refetched twice on the way back.
  const { search } = useLocation();
  const urlStatus = parseStatusFilter(search);
  const heldStatus = useRef(urlStatus);
  if (!selectedInvoiceId) heldStatus.current = urlStatus;
  const status = tab.id === "sent" ? heldStatus.current : null;

  const [reports, setReports] = useState<PendingPaymentReport[]>([]);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const reviewOperations = useRef(new Map<string, ReturnType<typeof createOperationIdentity>>());

  const [viewMode, setViewMode] = useState<ViewMode>("flat");
  const [clients, setClients] = useState<ClientGroup[] | null>(null);
  const [clientsCurrency, setClientsCurrency] = useState("USD");
  const [clientWarnings, setClientWarnings] = useState<string[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [groupStates, setGroupStates] = useState<Record<string, GroupLoadState>>({});

  // Keyed on the tab so switching sides restarts at page one rather than
  // reading the other endpoint's cursor.
  useEffect(() => {
    setPager(firstPage);
    loadPage(firstPage);
    if (tab.showPaymentReports) loadReports();
  }, [tab.id, status]);

  // Tabs, filters and pages can change faster than the API answers. Only the
  // newest request may fill the table.
  const pageRequest = useRef(0);
  const loadPage = async (state: PagerState) => {
    const request = ++pageRequest.current;
    try {
      setLoading(true);
      setError(null);
      const cursor = pagerCursor(state);
      const res = await tab.fetchPage({ cursor: cursor ?? undefined, limit: pageSize, status: status ?? undefined });
      if (request !== pageRequest.current) return;
      // Deleting the last invoice on a later page leaves that page empty.
      if (!res.invoices?.length && state.index > 0) return void loadPage(pagerBack(state));
      setInvoices(res.invoices || []);
      setPager(pagerLoaded(state, res));
    } catch (err: any) {
      if (request === pageRequest.current) setError(err.message || "Failed to load invoice history");
    } finally {
      if (request === pageRequest.current) setLoading(false);
    }
  };

  // Reports load separately so a failure here never hides received invoices.
  const loadReports = async () => {
    try {
      const res = await paymentsApi.pendingReports();
      setReports(res.reports || []);
    } catch (err: any) {
      setReviewError(err.message || "Could not load payments reported to you.");
    }
  };

  const reviewReport = async (reportId: string, action: "confirm" | "reject") => {
    if (reviewBusy) return;
    const key = `${reportId}:${action}`;
    let identity = reviewOperations.current.get(key);
    if (!identity) { identity = createOperationIdentity(); reviewOperations.current.set(key, identity); }
    setReviewBusy(true); setReviewError(null);
    try {
      await (action === "confirm" ? paymentsApi.confirmReport : paymentsApi.rejectReport)(reportId, identity.forPayload(key));
      identity.succeeded();
      await loadReports();
      onChanged?.();
    } catch (err: any) {
      setReviewError(err.message || "Unable to review this payment report. Retry.");
    } finally {
      setReviewBusy(false);
    }
  };

  const loadClients = async () => {
    try {
      setClientsLoading(true);
      setClientsError(null);
      const res = await invoicesApi.listCustomerTotals();
      setClients(res.customers || []);
      setClientsCurrency(res.currency);
      setClientWarnings(res.warnings || []);
    } catch (err: any) {
      setClientsError(err.message || "Failed to load clients");
    } finally {
      setClientsLoading(false);
    }
  };

  const showClients = () => {
    setViewMode("clients");
    if (clients === null && !clientsLoading) loadClients();
  };

  const loadGroupPage = async (group: ClientGroup, cursor: string | null) => {
    const id = group.customerId;
    setGroupStates(prev => ({ ...prev, [id]: beginLoad(prev[id]) }));
    try {
      const res = await invoicesApi.listHistory({
        customerId: id,
        cursor: cursor ?? undefined,
        limit: GROUP_PAGE_SIZE,
      });
      setGroupStates(prev => ({ ...prev, [id]: appendPage(prev[id] ?? EMPTY_GROUP, res) }));
    } catch (err: any) {
      setGroupStates(prev => ({
        ...prev,
        [id]: failLoad(prev[id] ?? EMPTY_GROUP, err.message || "Failed to load this client's invoices"),
      }));
    }
  };

  const toggleClient = (group: ClientGroup) => {
    const id = group.customerId;
    const wasOpen = Boolean(expanded[id]);
    setExpanded(prev => ({ ...prev, [id]: !wasOpen }));
    if (wasOpen) return;
    // Fetch the first page once, then keep it — re-expanding is instant.
    const state = groupStates[id];
    if (!state || (state.invoices.length === 0 && !state.isDone && !state.loading)) {
      loadGroupPage(group, null);
    }
  };

  const loadMore = (group: ClientGroup) => {
    loadGroupPage(group, groupStates[group.customerId]?.cursor ?? null);
  };

  const step = (next: PagerState) => {
    if (next === pager) return;
    setPager(next);
    loadPage(next);
  };

  // Grouping by client reads a per-customer aggregate that only exists for
  // invoices you raised, so the received side is always the flat list.
  const grouping: ViewMode = tab.id === "sent" ? viewMode : "flat";
  const mode = groupingModeFor(grouping);
  const unpaid = invoices.filter(i => i.status === "sent" || i.status === "overdue").length;
  const subtitle = tab.id === "received"
    ? [`Received · ${unpaid} unpaid`, reports.length ? `${reports.length} payment${reports.length === 1 ? "" : "s"} to confirm` : null]
        .filter(Boolean).join(" · ")
    // Page one of the full list needs no caption; a later page does.
    : grouping === "flat" && pager.index === 0 ? "" : mode.subtitle(pager.index + 1);

  const emptyState = status
    ? <EmptyState
        icon="ticket"
        title={`No ${STATUS_FILTER_LABELS[status].toLowerCase()} invoices`}
        body="Nothing you have raised is in this state right now."
        action={<button type="button" className="secondaryButton" onClick={() => onSelectStatus?.(null)}>Show all invoices</button>}
      />
    : <EmptyState
        icon={tab.empty.icon as any}
        title={tab.empty.title}
        body={tab.empty.body}
        action={tab.id === "sent" && onNewInvoice ? <button type="button" className="primaryButton" onClick={onNewInvoice}>Create your first invoice</button> : undefined}
      />;
  const clientsEmptyState = <EmptyState icon="tram" title="No clients yet" body="Invoice a client and they will appear here with their running total." />;

  const renderBody = () => {
    if (loading) return <Loader label="Loading invoices..." />;
    if (error) {
      return (
        <div className="table-state">
          <Notice tone="error" title="Invoices could not be loaded" action={<button type="button" className="secondaryButton" onClick={() => loadPage(pager)}>Retry</button>}>
            {error}
          </Notice>
        </div>
      );
    }
    if (grouping === "flat") {
      return (
        <HistoryTable
          tab={tab}
          invoices={invoices}
          selectedInvoiceId={selectedInvoiceId}
          onSelect={setSelectedInvoiceId}
          empty={emptyState}
        />
      );
    }
    if (clientsLoading && clients === null) return <Loader label="Totalling clients..." />;
    if (clientsError) {
      return (
        <div className="table-state">
          <Notice tone="error" title="Client totals could not be loaded" action={<button type="button" className="secondaryButton" onClick={loadClients}>Retry</button>}>
            {clientsError}
          </Notice>
        </div>
      );
    }
    return (
      <ClientGroupTable
        groups={clients ?? []}
        states={groupStates}
        expanded={expanded}
        currency={clientsCurrency}
        selectedInvoiceId={selectedInvoiceId}
        onToggle={toggleClient}
        onSelect={setSelectedInvoiceId}
        onLoadMore={loadMore}
        empty={clientsEmptyState}
      />
    );
  };

  const viewToggle = (
    <GroupingToggle
      active={grouping}
      onSelect={(id) => (id === "clients" ? showClients() : setViewMode("flat"))}
    />
  );

  const reportsSection = tab.showPaymentReports ? (
    <>
      {reviewError && <Notice tone="error">{reviewError}</Notice>}
      <PendingPaymentReports
        reports={reports}
        busy={reviewBusy}
        onReview={(id, action) => void reviewReport(id, action)}
        onOpen={(invoiceId) => onOpenInvoice?.(invoiceId)}
      />
    </>
  ) : null;

  // An open invoice takes the whole workspace on either side: preview in one
  // column, payments and activity in the other. The raised side is the owner's
  // working view — record payments, confirm reports, issue or void — while the
  // received side can only report what it paid. The list comes back on close.
  if (selectedInvoiceId) {
    const received = tab.detailMode === "received";
    const refresh = () => {
      loadPage(pager);
      if (tab.showPaymentReports) loadReports();
      // Client totals and the invoices already listed under them are now stale.
      setExpanded({});
      setGroupStates({});
      if (viewMode === "clients") loadClients(); else setClients(null);
      onChanged?.();
    };
    return (
      <div className="page page-padded page-content inbox-page inbox-detail-page">
        <ViewInvoice
          key={selectedInvoiceId}
          invoiceId={selectedInvoiceId}
          mode={received ? "received" : "owner"}
          isSidePanel
          readOnly={received}
          paymentsAside
          onBack={() => setSelectedInvoiceId(null)}
          onEdit={received ? undefined : onEdit}
          onDeleteSuccess={() => { setSelectedInvoiceId(null); refresh(); }}
          onStatusChange={refresh}
        />
      </div>
    );
  }

  return (
    <div className="page page-padded page-content history-page">
      <header className="header history-header">
        <div>
          {subtitle && <p className="header-subtitle">{subtitle}</p>}
          <h1 className="header-title">Invoices</h1>
          <p className="header-lede">
            {mode.lede ?? tab.lede}
          </p>
        </div>
        <div className="header-actions">
          {grouping === "flat" && pagerHasPages(pager) && (
            <ListPager
              page={pager.index + 1}
              canPrev={pager.index > 0}
              canNext={!pager.isDone && Boolean(pager.nextCursor)}
              onPrev={() => step(pagerBack(pager))}
              onNext={() => step(pagerForward(pager))}
              label="Invoices"
            />
          )}
          {tab.id === "sent" && onNewInvoice && (
            <button className="primaryButton" onClick={onNewInvoice}>
              <Plus aria-hidden="true" size={16} />
              New invoice
            </button>
          )}
        </div>
      </header>

      {/* Which side of the ledger, and — on the raised side — how it is
          arranged. Both live on one rule so the sub-control reads as belonging
          to the tab beside it rather than floating above it. */}
      <div className="history-ledger-bar">
        <LedgerToggle active={tab} onSelect={onSelectTab} unpaidCount={tab.id === "received" ? unpaid : 0} />
        {tab.id === "sent" && viewToggle}
      </div>

      {/* Status only narrows the flat list: the client rollup is a
          server-side total over every invoice. */}
      {tab.id === "sent" && grouping === "flat" && onSelectStatus && (
        <div className="filter-chips" role="group" aria-label="Filter by status">
          <button type="button" className={`term-chip${status === null ? " is-active" : ""}`} aria-pressed={status === null} onClick={() => onSelectStatus(null)}>All</button>
          {INVOICE_STATUS_FILTERS.map(option => (
            <button key={option} type="button" className={`term-chip${status === option ? " is-active" : ""}`} aria-pressed={status === option} onClick={() => onSelectStatus(option)}>
              {STATUS_FILTER_LABELS[option]}
            </button>
          ))}
        </div>
      )}

      {grouping === "clients" && clientWarnings.map(warning => (
        <p key={warning} className="history-warning">{warning}</p>
      ))}

      {reportsSection}
      <div className="card history-list-card">
        <div className="table-container">{renderBody()}</div>
      </div>
    </div>
  );
}
