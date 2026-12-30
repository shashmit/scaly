import { Fragment, useState, useEffect, useRef, type FormEvent } from "react";
import { recurringApi, customersApi } from "./lib/api";
import { Loader } from "./components/Loader";
import { useFeedback } from "./components/Feedback";
import { EmptyState } from "./components/EmptyState";
import { calculateInvoice, type LineInput } from "../../../convex/lib/finance";
import { Eye, MoreHorizontal, Pause, Pencil, Play, Plus, Square, Trash2, X, Zap } from "lucide-react";
import { CURRENCIES } from "./lib/constants";
import { useBusinesses } from "./lib/business";
import { formatDate, formatMoney } from "./lib/format";
import { Notice } from "./components/Notice";
import { addDays } from "./lib/invoiceForm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

export type RecurringActionId = "open" | "edit" | "generate" | "pause" | "resume" | "restart" | "stop" | "delete";

export const recurringActionIds = (status: string): RecurringActionId[] => {
  if (status === "paused") return ["open", "edit", "generate", "resume", "stop", "delete"];
  if (status === "cancelled") return ["open", "edit", "restart", "delete"];
  return ["open", "edit", "generate", "pause", "stop", "delete"];
};

const ACTION_LABELS: Record<RecurringActionId, string> = {
  open: "View schedule", edit: "Edit schedule", generate: "Generate invoice now",
  pause: "Pause schedule", resume: "Resume schedule", restart: "Restart schedule",
  stop: "Stop schedule", delete: "Delete schedule",
};

const ACTION_ICONS: Record<RecurringActionId, typeof Eye> = {
  open: Eye, edit: Pencil, generate: Zap, pause: Pause, resume: Play, restart: Play, stop: Square, delete: Trash2,
};

const INTERVAL_LABELS: Record<string, string> = {
  weekly: "Weekly", monthly: "Monthly", quarterly: "Every 3 months", biannually: "Every 6 months", yearly: "Yearly",
};

/** The editor works in major units as typed; the API takes integer cents. */
export type ScheduleForm = {
  customerId: string; businessId: string; currency: string; interval: string; nextRunDate: string; note: string;
  tax: string; discount: string; lineItems: { description: string; quantity: string; unitPrice: string }[];
};

const toMajor = (cents?: number) => cents ? String(cents / 100) : "";
const toCents = (value: string) => Math.round((Number(value) || 0) * 100);

export function scheduleToForm(item: any): ScheduleForm {
  return {
    customerId: item.customerId, businessId: item.businessId ?? "", currency: item.currency,
    interval: item.interval, nextRunDate: item.nextRunDate, note: item.note ?? "",
    tax: toMajor(item.taxCents), discount: toMajor(item.discountCents),
    lineItems: item.lineItems.map((li: any) => ({ description: li.description, quantity: String(li.quantity), unitPrice: String(li.unitPriceCents / 100) })),
  };
}

export function scheduleFormToPayload(form: ScheduleForm) {
  return {
    customerId: form.customerId, ...(form.businessId ? { businessId: form.businessId } : {}),
    currency: form.currency, interval: form.interval, nextRunDate: form.nextRunDate, note: form.note,
    taxCents: toCents(form.tax), discountCents: toCents(form.discount),
    lineItems: form.lineItems.map(li => ({ description: li.description.trim(), quantity: Number(li.quantity), unitPriceCents: toCents(li.unitPrice) })),
  };
}

const RECURRING_PAGE_CLASS = "page page-padded page-content-wide recurring-page";

export function formatRecurringAmount(item: { currency: string; lineItems: LineInput[]; taxCents?: number; discountCents?: number }) {
  try {
    return formatMoney(calculateInvoice(item).totalCents, item.currency);
  } catch {
    return "Needs review";
  }
}

export function RecurringScheduleStatus({ status, lastError }: { status: string; lastError?: string }) {
  return <>
    <span className={`status-pill ${status}`}>{status}</span>
    {status === "paused" && lastError && <p role="alert" style={{ margin: "0.5rem 0 0", maxWidth: "26rem", color: "var(--text-error)", whiteSpace: "normal" }}>{lastError}</p>}
  </>;
}

export function RecurringInvoices({ onBack, onCreate, onOpenInvoice }: { onBack?: () => void; onCreate?: () => void; onOpenInvoice?: (id: string) => void }) {
  const [recurring, setRecurring] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const { showConfirm, showLoading, updateToast, dismissToast } = useFeedback();
  const businesses = useBusinesses()?.businesses ?? [];

  // The schedule open in the modal, and whether it is being edited.
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const openItem = recurring.find(item => item._id === openId) ?? null;

  useEffect(() => {
    loadData();
    const refresh = () => { if (document.visibilityState !== "hidden") void loadData(true); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      requestVersion.current++;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const loadData = async (background = false) => {
    const version = ++requestVersion.current;
    try {
      if (!background) setLoading(true);
      const [recurringRes, customersRes] = await Promise.all([
        recurringApi.list(),
        customersApi.list(),
      ]);
      if (version !== requestVersion.current) return;
      setRecurring(recurringRes.recurring || []);
      setCustomers(customersRes.customers || []);
      setError(null);
    } catch (err: any) {
      if (version === requestVersion.current) setError(err.message || "Failed to load recurring invoices");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };

  const openSchedule = (id: string, edit = false) => {
    setOpenId(id);
    setEditing(edit);
  };

  const closeSchedule = () => {
    setOpenId(null);
    setEditing(false);
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    const statusLabel = newStatus.charAt(0).toUpperCase() + newStatus.slice(1);
    const toastId = showLoading({
      title: "Updating schedule",
      message: `Setting status to ${statusLabel.toLowerCase()}...`,
    });
    try {
      await recurringApi.update(id, { status: newStatus });
      requestVersion.current++;
      setRecurring(prev => prev.map(item =>
        item._id === id ? { ...item, status: newStatus, ...(newStatus === "active" ? { lastError: undefined } : {}) } : item
      ));
      updateToast(toastId, {
        variant: "success",
        title: "Schedule updated",
        message: `Status set to ${statusLabel}.`,
        duration: 3000,
        persist: false,
      });
    } catch (err: any) {
      updateToast(toastId, {
        variant: "error",
        title: "Update failed",
        message: err?.message || "Unable to update status.",
        duration: 4000,
        persist: false,
      });
    }
  };

  const saveSchedule = async (id: string, form: ScheduleForm) => {
    const toastId = showLoading({
      title: "Saving schedule",
      message: "Applying changes...",
    });
    try {
      await recurringApi.update(id, scheduleFormToPayload(form));
      await loadData(true);
      setEditing(false);
      updateToast(toastId, {
        variant: "success",
        title: "Schedule saved",
        message: "Future invoices will use these details.",
        duration: 3000,
        persist: false,
      });
    } catch (err: any) {
      updateToast(toastId, {
        variant: "error",
        title: "Save failed",
        message: err?.message || "Unable to update schedule.",
        duration: 5000,
        persist: false,
      });
    }
  };

  const generateNow = async (item: any) => {
    if (generatingId) return;
    setGeneratingId(item._id);
    const toastId = showLoading({
      title: "Generating invoice",
      message: `Creating a draft for ${getCustomerName(item.customerId)}...`,
    });
    try {
      const { invoiceId, issueDate } = await recurringApi.generate(item._id);
      await loadData(true);
      dismissToast(toastId);
      const view = await showConfirm({
        title: "Invoice generated",
        message: `A draft dated ${formatDate(issueDate)} is ready for review. This schedule's next invoice moved forward one period.`,
        confirmLabel: "View invoice",
        cancelLabel: "Stay here",
        variant: "success",
      });
      if (view && onOpenInvoice) onOpenInvoice(invoiceId);
    } catch (err: any) {
      updateToast(toastId, {
        variant: "error",
        title: "Could not generate invoice",
        message: err?.message || "Check the schedule's customer, sender and amounts.",
        duration: 5000,
        persist: false,
      });
    } finally {
      setGeneratingId(null);
    }
  };

  const deleteRecurring = async (id: string) => {
    const confirmed = await showConfirm({
      title: "Delete this schedule?",
      message: "No more invoices will be generated. Invoices it already created are kept. This cannot be undone.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      variant: "error",
    });
    if (!confirmed) return;
    const toastId = showLoading({
      title: "Deleting schedule",
      message: "Removing recurring invoice...",
    });
    try {
      await recurringApi.delete(id);
      requestVersion.current++;
      setRecurring(prev => prev.filter(item => item._id !== id));
      if (openId === id) closeSchedule();
      updateToast(toastId, {
        variant: "success",
        title: "Schedule deleted",
        message: "Recurring invoice removed.",
        duration: 3000,
        persist: false,
      });
    } catch (err: any) {
      updateToast(toastId, {
        variant: "error",
        title: "Delete failed",
        message: err?.message || "Unable to delete schedule.",
        duration: 4000,
        persist: false,
      });
    }
  };

  const handleStop = async (id: string) => {
    const confirmed = await showConfirm({
      title: "Stop recurring invoice?",
      message: "This will cancel the schedule and stop future invoices.",
      confirmLabel: "Stop",
      cancelLabel: "Keep",
      variant: "warning",
    });
    if (!confirmed) return;
    await handleStatusChange(id, "cancelled");
  };

  const runAction = (actionId: RecurringActionId, item: any) => {
    if (actionId === "open") openSchedule(item._id);
    else if (actionId === "edit") openSchedule(item._id, true);
    else if (actionId === "generate") void generateNow(item);
    else if (actionId === "pause") void handleStatusChange(item._id, "paused");
    else if (actionId === "resume" || actionId === "restart") void handleStatusChange(item._id, "active");
    else if (actionId === "stop") void handleStop(item._id);
    else void deleteRecurring(item._id);
  };

  const getCustomerName = (id: string) => {
    return customers.find(c => c._id === id)?.name || "Unknown Customer";
  };

  if (loading) {
    return (
      <div className={RECURRING_PAGE_CLASS}>
        <Loader label="Loading schedules..." />
      </div>
    );
  }
  if (error && !recurring.length) {
    return (
      <div className={RECURRING_PAGE_CLASS}>
        <Notice tone="error" title="Schedules could not be loaded" action={<button type="button" className="secondaryButton" onClick={() => void loadData()}>Retry</button>}>
          {error}
        </Notice>
      </div>
    );
  }

  return (
    <div className={RECURRING_PAGE_CLASS}>
      <header className="header">
        <div>
          <h1 className="header-title">Recurring</h1>
          <p className="header-lede">Draft invoices created on a schedule, ready for your review.</p>
        </div>
        {onCreate && (
          <div className="header-actions">
            <button className="primaryButton" onClick={onCreate}>
              <Plus aria-hidden="true" size={16} />
              New recurring invoice
            </button>
          </div>
        )}
      </header>
      {error && <Notice tone="error" title="Schedules could not be refreshed">{error}</Notice>}

      {recurring.length === 0 ? (
        <div className="card" style={{ padding: 0 }}>
          <EmptyState
            icon="clock"
            title="Nothing repeats yet"
            body='Set up a schedule and Scaly will prepare a draft for each occurrence.'
            action={onCreate && <button className="primaryButton" onClick={onCreate}>New recurring invoice</button>}
          />
        </div>
      ) : (
        <div className="card recurring-table-card">
          <div className="table-container recurring-table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Repeats</th>
                  <th>Next invoice</th>
                  <th>Status</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {recurring.map(item => (
                  <tr
                    key={item._id}
                    className="recurring-row"
                    onClick={() => openSchedule(item._id)}
                  >
                    <td>
                      <div style={{ fontWeight: 500 }}>{getCustomerName(item.customerId)}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{item.lineItems.length} {item.lineItems.length === 1 ? "item" : "items"}</div>
                    </td>
                    <td className="td-num" style={{ fontWeight: 500 }}>
                      {formatRecurringAmount(item)}
                    </td>
                    <td>{INTERVAL_LABELS[item.interval] ?? item.interval}</td>
                    <td className="td-num">{item.status === "cancelled" ? "—" : formatDate(item.nextRunDate)}</td>
                    <td>
                      <RecurringScheduleStatus status={item.status} lastError={item.lastError} />
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
                        {item.status !== "cancelled" && (
                          <button
                            type="button"
                            className="invoice-more-trigger"
                            title="Generate invoice now"
                            aria-label={`Generate invoice now for ${getCustomerName(item.customerId)}`}
                            disabled={generatingId === item._id}
                            onClick={() => void generateNow(item)}
                          >
                            <Zap aria-hidden="true" />
                          </button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="invoice-more-trigger"
                              aria-label={`More actions for ${getCustomerName(item.customerId)}`}
                            >
                              <MoreHorizontal aria-hidden="true" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
                            {recurringActionIds(item.status).map((actionId) => {
                              const Icon = ACTION_ICONS[actionId];
                              const danger = actionId === "stop" || actionId === "delete";
                              return (
                                <Fragment key={actionId}>
                                  {(actionId === "stop" || (actionId === "delete" && item.status === "cancelled")) && <DropdownMenuSeparator />}
                                  <DropdownMenuItem
                                    className={`invoice-action-menu-item ${danger ? "invoice-action-menu-danger" : ""}`}
                                    onSelect={() => runAction(actionId, item)}
                                  >
                                    <Icon aria-hidden="true" />
                                    {ACTION_LABELS[actionId]}
                                  </DropdownMenuItem>
                                </Fragment>
                              );
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {recurring.length > 0 && (
        <p className="page-footnote">Schedule dates use UTC. A schedule that falls behind catches up one invoice per daily run.</p>
      )}

      {openItem && (
        <RecurringScheduleModal
          key={openItem._id}
          item={openItem}
          customers={customers}
          businesses={businesses}
          editing={editing}
          generating={generatingId === openItem._id}
          onEdit={() => setEditing(true)}
          onCancelEdit={() => setEditing(false)}
          onClose={closeSchedule}
          onSave={form => saveSchedule(openItem._id, form)}
          onGenerate={() => void generateNow(openItem)}
          onDelete={() => void deleteRecurring(openItem._id)}
        />
      )}
    </div>
  );
}

function RecurringScheduleModal({ item, customers, businesses, editing, generating, onEdit, onCancelEdit, onClose, onSave, onGenerate, onDelete }: {
  item: any; customers: any[]; businesses: any[]; editing: boolean; generating: boolean;
  onEdit: () => void; onCancelEdit: () => void; onClose: () => void;
  onSave: (form: ScheduleForm) => Promise<void>; onGenerate: () => void; onDelete: () => void;
}) {
  const [form, setForm] = useState<ScheduleForm>(() => scheduleToForm(item));
  const [saving, setSaving] = useState(false);
  // Re-seed from the saved row whenever an edit starts, so a cancelled edit leaves nothing behind.
  useEffect(() => { if (editing) setForm(scheduleToForm(item)); }, [editing]);

  const customerName = customers.find(c => c._id === (editing ? form.customerId : item.customerId))?.name || "Unknown Customer";
  const businessName = businesses.find(b => b._id === item.businessId)?.name || (item.businessId ? "Archived business" : "Default sender");
  const shown = editing ? scheduleFormToPayload(form) : item;
  let totals: ReturnType<typeof calculateInvoice> | null = null;
  try { totals = calculateInvoice(shown); } catch { totals = null; }

  const setLine = (index: number, patch: Partial<ScheduleForm["lineItems"][number]>) =>
    setForm(prev => ({ ...prev, lineItems: prev.lineItems.map((li, i) => i === index ? { ...li, ...patch } : li) }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try { await onSave(form); } finally { setSaving(false); }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="recurring-modal-title" onClick={editing ? undefined : onClose}>
      <form className="card modal-card recurring-modal" onClick={e => e.stopPropagation()} onSubmit={submit}>
        <div className="recurring-modal-head">
          <div>
            <span className="eyebrow">{editing ? "Editing schedule for" : "Recurring invoice for"}</span>
            <h2 id="recurring-modal-title">{customerName}</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span className={`status-pill ${item.status}`}>{item.status}</span>
            <button type="button" className="invoice-more-trigger" aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button>
          </div>
        </div>
        {item.status === "paused" && item.lastError && <p role="alert" style={{ margin: "0 0 1rem", color: "var(--text-error)" }}>{item.lastError}</p>}

        {editing ? (
          <div className="recurring-modal-fields">
            <div className="field-row-2">
              <div>
                <label className="field-label" htmlFor="rec-customer">Bill to</label>
                <select id="rec-customer" className="field-input" value={form.customerId} onChange={e => setForm({ ...form, customerId: e.target.value })}>
                  {customers.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="rec-business">From</label>
                <select id="rec-business" className="field-input" value={form.businessId} onChange={e => setForm({ ...form, businessId: e.target.value })}>
                  {!form.businessId && <option value="">Default sender</option>}
                  {form.businessId && !businesses.some(b => b._id === form.businessId) && <option value={form.businessId}>Archived business</option>}
                  {businesses.filter(b => !b.archived || b._id === form.businessId).map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
                </select>
              </div>
            </div>
            <div className="field-row-2">
              <div>
                <label className="field-label" htmlFor="rec-interval">Repeats</label>
                <select id="rec-interval" className="field-input" value={form.interval} onChange={e => setForm({ ...form, interval: e.target.value })}>
                  {Object.entries(INTERVAL_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="rec-next">Next invoice</label>
                <input id="rec-next" type="date" className="field-input" value={form.nextRunDate} required min={item.lastRunDate ? addDays(item.lastRunDate, 1) : undefined} onChange={e => setForm({ ...form, nextRunDate: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="rec-currency">Currency</label>
              <select id="rec-currency" className="field-input" value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })}>
                {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.code}</option>)}
              </select>
            </div>

            <div>
              <span className="field-label">Line items</span>
              <div className="recurring-line-editor">
                {form.lineItems.map((li, index) => (
                  <div key={index} className="recurring-line-row">
                    <input className="field-input" aria-label={`Item ${index + 1} description`} placeholder="Description" value={li.description} onChange={e => setLine(index, { description: e.target.value })} />
                    <input className="field-input" aria-label={`Item ${index + 1} quantity`} type="number" min="0" step="any" value={li.quantity} onChange={e => setLine(index, { quantity: e.target.value })} />
                    <input className="field-input" aria-label={`Item ${index + 1} unit price`} type="number" min="0" step="0.01" value={li.unitPrice} onChange={e => setLine(index, { unitPrice: e.target.value })} />
                    <button type="button" className="invoice-more-trigger" aria-label={`Remove item ${index + 1}`} disabled={form.lineItems.length === 1}
                      onClick={() => setForm(prev => ({ ...prev, lineItems: prev.lineItems.filter((_, i) => i !== index) }))}>
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
              <button type="button" className="ghostButton" style={{ marginTop: "0.5rem" }}
                onClick={() => setForm(prev => ({ ...prev, lineItems: [...prev.lineItems, { description: "", quantity: "1", unitPrice: "" }] }))}>
                <Plus aria-hidden="true" size={16} /> Add item
              </button>
            </div>

            <div className="field-row-2">
              <div>
                <label className="field-label" htmlFor="rec-tax">Tax <span className="field-optional">(amount)</span></label>
                <input id="rec-tax" type="number" min="0" step="0.01" className="field-input" value={form.tax} onChange={e => setForm({ ...form, tax: e.target.value })} />
              </div>
              <div>
                <label className="field-label" htmlFor="rec-discount">Discount <span className="field-optional">(amount)</span></label>
                <input id="rec-discount" type="number" min="0" step="0.01" className="field-input" value={form.discount} onChange={e => setForm({ ...form, discount: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="rec-note">Note</label>
              <textarea id="rec-note" className="field-input" rows={2} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
            </div>
          </div>
        ) : (
          <>
            <dl className="recurring-modal-details">
              <div><dt>From</dt><dd>{businessName}</dd></div>
              <div><dt>Repeats</dt><dd>{INTERVAL_LABELS[item.interval] ?? item.interval}</dd></div>
              <div><dt>Next invoice</dt><dd className="mono">{item.status === "cancelled" ? "Stopped" : formatDate(item.nextRunDate)}</dd></div>
              <div><dt>Last generated</dt><dd className="mono">{item.lastRunDate ? formatDate(item.lastRunDate) : "Not yet"}</dd></div>
            </dl>
            <table className="table recurring-modal-lines">
              <thead><tr><th>Item</th><th className="td-num">Qty</th><th className="td-num">Price</th><th className="td-num">Amount</th></tr></thead>
              <tbody>
                {(totals?.lineItems ?? item.lineItems).map((li: any, index: number) => (
                  <tr key={index}>
                    <td>{li.description}</td>
                    <td className="td-num">{li.quantity}</td>
                    <td className="td-num">{formatMoney(li.unitPriceCents, item.currency)}</td>
                    <td className="td-num">{li.amountCents !== undefined ? formatMoney(li.amountCents, item.currency) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {item.note && <p className="text-muted text-sm" style={{ whiteSpace: "pre-wrap" }}>{item.note}</p>}
          </>
        )}

        <div className="recurring-modal-totals">
          {totals ? (
            <>
              {(totals.taxCents > 0 || totals.discountCents > 0) && <span className="text-muted text-sm">Subtotal {formatMoney(totals.subtotalCents, shown.currency)}{totals.taxCents > 0 && ` · Tax ${formatMoney(totals.taxCents, shown.currency)}`}{totals.discountCents > 0 && ` · Discount −${formatMoney(totals.discountCents, shown.currency)}`}</span>}
              <strong>Each invoice {formatMoney(totals.totalCents, shown.currency)}</strong>
            </>
          ) : <span style={{ color: "var(--text-error)" }}>Check the line items and amounts.</span>}
        </div>

        <div className="recurring-modal-actions">
          {editing ? (
            <>
              <button type="button" className="ghostButton invoice-danger-action" onClick={onDelete}>Delete</button>
              <span style={{ flex: 1 }} />
              <button type="button" className="ghostButton" onClick={onCancelEdit}>Cancel</button>
              <button type="submit" className="primaryButton" disabled={saving || !totals || !form.customerId}>{saving ? "Saving..." : "Save changes"}</button>
            </>
          ) : (
            <>
              <button type="button" className="ghostButton invoice-danger-action" onClick={onDelete}>Delete</button>
              <span style={{ flex: 1 }} />
              {item.status !== "cancelled" && (
                <button type="button" className="secondaryButton" onClick={onGenerate} disabled={generating}>
                  <Zap aria-hidden="true" size={16} /> {generating ? "Generating..." : "Generate invoice now"}
                </button>
              )}
              <button type="button" className="primaryButton" onClick={onEdit}>
                <Pencil aria-hidden="true" size={16} /> Edit
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
