import { DEFAULT_CURRENCY } from "./lib/constants";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Notice } from "./components/Notice";
import { INVOICE_STATUS_FILTERS, parseStatusFilter, type InvoiceStatusFilter } from "./lib/dashboardNavigation";
import { invoicesApi } from "./lib/api";
import { Loader } from "./components/Loader";
import { ViewInvoice } from "./ViewInvoice";
import { EmptyState } from "./components/EmptyState";
import { ListPager } from "./components/ListPager";
import { ClientGroupTable, HistoryTable } from "./components/HistoryTable";
import {
  firstPage,
  pagerBack,
  pagerCursor,
  pagerForward,
  pagerHasPages,
  pagerLoaded,
  STATUS_FILTER_LABELS,
  type GroupingId,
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

/** Invoices pulled per request when a client row is expanded. */
const GROUP_PAGE_SIZE = 50;

/**
 * Every invoice you have raised, newest first, narrowed by status or rolled up
 * by client. Opening one replaces the list with the invoice itself.
 */
export function InvoiceHistory({ selectedInvoiceId = null, onSelect: setSelectedInvoiceId, onSelectStatus, onNewInvoice, onEdit, onChanged }: {
  selectedInvoiceId?: string | null;
  onSelect: (id: string | null) => void;
  /** Narrows the list to one status; the choice lives in the URL. */
  onSelectStatus: (status: InvoiceStatusFilter | null) => void;
  onNewInvoice: () => void;
  /** Takes a draft into the editor. */
  onEdit: (id: string) => void;
  onChanged?: () => void;
}) {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pager, setPager] = useState<PagerState>(firstPage);
  const pageSize = PAGE_SIZE;

  // ?status= narrows the list. An open invoice has its own URL without
  // the query, so the last list filter is held while one is open and the list
  // is not refetched twice on the way back.
  const { search } = useLocation();
  const urlStatus = parseStatusFilter(search);
  const heldStatus = useRef(urlStatus);
  if (!selectedInvoiceId) heldStatus.current = urlStatus;
  const status = heldStatus.current;

  const [viewMode, setViewMode] = useState<GroupingId>("flat");
  const [clients, setClients] = useState<ClientGroup[] | null>(null);
  const [clientsCurrency, setClientsCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [clientWarnings, setClientWarnings] = useState<string[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [groupStates, setGroupStates] = useState<Record<string, GroupLoadState>>({});

  useEffect(() => {
    setPager(firstPage);
    loadPage(firstPage);
  }, [status]);

  // Filters and pages can change faster than the API answers. Only the
  // newest request may fill the table.
  const pageRequest = useRef(0);
  const loadPage = async (state: PagerState) => {
    const request = ++pageRequest.current;
    try {
      setLoading(true);
      setError(null);
      const cursor = pagerCursor(state);
      const res = await invoicesApi.listHistory({ cursor: cursor ?? undefined, limit: pageSize, status: status ?? undefined });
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

  const emptyState = status
    ? <EmptyState
        icon="ticket"
        title={`No ${STATUS_FILTER_LABELS[status].toLowerCase()} invoices`}
        body="Nothing is in this state right now."
        action={<button type="button" className="secondaryButton" onClick={() => onSelectStatus(null)}>Show all invoices</button>}
      />
    : <EmptyState
        icon="tram"
        title="No invoices yet"
        body="Create your first invoice and it will appear here."
        action={<button type="button" className="primaryButton" onClick={onNewInvoice}>Create your first invoice</button>}
      />;
  const clientsEmptyState = <EmptyState icon="tram" title="No clients yet" body="Invoice a client and they will appear here with their running total." />;

  const renderBody = () => {
    if (viewMode === "flat" && loading) return <Loader label="Loading invoices..." />;
    if (viewMode === "flat" && error) {
      return (
        <div className="table-state">
          <Notice tone="error" title="Invoices could not be loaded" action={<button type="button" className="secondaryButton" onClick={() => loadPage(pager)}>Retry</button>}>
            {error}
          </Notice>
        </div>
      );
    }
    if (viewMode === "flat") {
      return (
        <HistoryTable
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

  // An open invoice takes the whole workspace; the list comes back on close.
  if (selectedInvoiceId) {
    const refresh = () => {
      loadPage(pager);
      // Client totals and the invoices already listed under them are now stale.
      setExpanded({});
      setGroupStates({});
      if (viewMode === "clients") loadClients(); else setClients(null);
      onChanged?.();
    };
    return (
      <div className="page page-padded page-content">
        <ViewInvoice
          key={selectedInvoiceId}
          invoiceId={selectedInvoiceId}
          onBack={() => setSelectedInvoiceId(null)}
          onEdit={onEdit}
          onDeleteSuccess={() => { setSelectedInvoiceId(null); refresh(); }}
          onStatusChange={refresh}
        />
      </div>
    );
  }

  const filters: Array<[InvoiceStatusFilter | null, string]> = [
    [null, "All"],
    ...INVOICE_STATUS_FILTERS.map(option => [option, STATUS_FILTER_LABELS[option]] as [InvoiceStatusFilter, string]),
  ];
  const byClient = viewMode === "clients";

  return (
    <div className="page page-padded page-content history-page">
      <header className="header">
        <h1 className="header-title">Invoices</h1>
      </header>

      {/* One row decides what the list shows. A status narrows the plain list
          only: the client rollup is a server-side total over every invoice. */}
      <div className="list-bar">
        <div className="list-filters" role="group" aria-label="Filter by status">
          {filters.map(([value, label]) => {
            const active = !byClient && status === value;
            return (
              <button key={label} type="button" className={`list-filter${active ? " is-active" : ""}`} aria-pressed={active}
                onClick={() => { setViewMode("flat"); if (status !== value) onSelectStatus(value); }}>
                {label}
              </button>
            );
          })}
        </div>
        <button type="button" className={`list-filter list-filter--group${byClient ? " is-active" : ""}`} aria-pressed={byClient}
          onClick={() => (byClient ? setViewMode("flat") : showClients())}>
          By client
        </button>
      </div>

      {byClient && clientWarnings.map(warning => (
        <p key={warning} className="history-warning">{warning}</p>
      ))}

      <div className="table-container">{renderBody()}</div>

      {!byClient && pagerHasPages(pager) && (
        <ListPager
          page={pager.index + 1}
          canPrev={pager.index > 0}
          canNext={!pager.isDone && Boolean(pager.nextCursor)}
          onPrev={() => step(pagerBack(pager))}
          onNext={() => step(pagerForward(pager))}
          label="Invoices"
        />
      )}
    </div>
  );
}
