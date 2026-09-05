import { Fragment, useState, useEffect, useRef } from "react";
import { recurringApi, customersApi } from "./lib/api";
import { Loader } from "./components/Loader";
import { useFeedback } from "./components/Feedback";
import { EmptyState } from "./components/EmptyState";
import { calculateInvoice, type LineInput } from "../../../convex/lib/finance";
import { MoreHorizontal, Pause, Pencil, Play, Save, Square, Trash2, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

export type RecurringActionId = "edit" | "pause" | "resume" | "restart" | "stop" | "save" | "cancel" | "delete";

export const recurringActionIds = (status: string, editing: boolean): RecurringActionId[] => {
  if (editing) return ["save", "cancel", "delete"];
  if (status === "paused") return ["edit", "resume", "stop"];
  if (status === "cancelled") return ["edit", "restart"];
  return ["edit", "pause", "stop"];
};

const RECURRING_PAGE_CLASS = "page page-padded page-content-wide recurring-page";

export function formatRecurringAmount(item: { currency: string; lineItems: LineInput[]; taxCents?: number; discountCents?: number }) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: item.currency }).format(calculateInvoice(item).totalCents / 100);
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

export function RecurringInvoices({ onBack }: { onBack?: () => void }) {
  const [recurring, setRecurring] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const { showConfirm, showLoading, updateToast } = useFeedback();
  
  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>({});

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
    } catch (err) {
      updateToast(toastId, {
        variant: "error",
        title: "Update failed",
        message: "Unable to update status.",
        duration: 4000,
        persist: false,
      });
    }
  };

  const startEditing = (item: any) => {
    setEditingId(item._id);
    setEditForm({
      interval: item.interval,
      nextRunDate: item.nextRunDate,
      note: item.note || "",
    });
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const toastId = showLoading({
      title: "Saving schedule",
      message: "Applying changes...",
    });
    try {
      await recurringApi.update(editingId, editForm);
      requestVersion.current++;
      setRecurring(prev => prev.map(item => 
        item._id === editingId ? { ...item, ...editForm } : item
      ));
      setEditingId(null);
      updateToast(toastId, {
        variant: "success",
        title: "Schedule saved",
        message: "Recurring invoice updated.",
        duration: 3000,
        persist: false,
      });
    } catch (err) {
      updateToast(toastId, {
        variant: "error",
        title: "Save failed",
        message: "Unable to update schedule.",
        duration: 4000,
        persist: false,
      });
    }
  };

  const deleteRecurring = async (id: string) => {
    const confirmed = await showConfirm({
      title: "Delete recurring invoice?",
      message: "This action cannot be undone.",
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
      if (editingId === id) setEditingId(null);
      updateToast(toastId, {
        variant: "success",
        title: "Schedule deleted",
        message: "Recurring invoice removed.",
        duration: 3000,
        persist: false,
      });
    } catch (err) {
      updateToast(toastId, {
        variant: "error",
        title: "Delete failed",
        message: "Unable to delete schedule.",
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
        <div style={{ padding: '2rem', color: 'var(--text-error)' }}>Error: {error}</div>
      </div>
    );
  }

  return (
    <div className={RECURRING_PAGE_CLASS}>
      <header className="header">
        <div>
          <p className="header-subtitle">Schedules · {recurring.length} {recurring.length === 1 ? "retainer" : "retainers"}</p>
          <h1 className="header-title">Recurring</h1>
          <p className="header-lede">Draft invoices created on a schedule, ready for your review.</p>
          <p className="text-muted text-sm">Dates use UTC. Overdue schedules catch up one occurrence per daily run.</p>
        </div>
      </header>
      {error && <p role="alert" style={{ color: "var(--text-error)" }}>Could not refresh schedules: {error}</p>}

      {recurring.length === 0 ? (
        <div className="card" style={{ padding: 0 }}>
          <EmptyState
            icon="clock"
            title="Nothing repeats yet"
            body='Create an invoice and tick "Repeat this invoice" — Scaly will prepare a draft for each occurrence.'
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
                  <th>Interval</th>
                  <th>Next run</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {recurring.map(item => (
                  <tr key={item._id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td>
                      <div style={{ fontWeight: 500 }}>{getCustomerName(item.customerId)}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{item.lineItems.length} items</div>
                    </td>
                    <td className="td-num" style={{ fontWeight: 500 }}>
                      {formatRecurringAmount(item)}
                    </td>
                    <td>
                      {editingId === item._id ? (
                        <select
                          value={editForm.interval}
                          onChange={e => setEditForm({...editForm, interval: e.target.value})}
                          style={{ padding: '0.25rem', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                        >
                          <option value="weekly">Weekly</option>
                          <option value="monthly">Monthly</option>
                          <option value="quarterly">Quarterly</option>
                          <option value="biannually">Biannually</option>
                          <option value="yearly">Yearly</option>
                        </select>
                      ) : (
                        <span style={{ textTransform: 'capitalize' }}>{item.interval}</span>
                      )}
                    </td>
                    <td>
                      {editingId === item._id ? (
                        <input
                          type="date"
                          value={editForm.nextRunDate}
                          onChange={e => setEditForm({...editForm, nextRunDate: e.target.value})}
                          style={{ padding: '0.25rem', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                        />
                      ) : (
                        <span className="mono">{item.nextRunDate}</span>
                      )}
                    </td>
                    <td>
                      <RecurringScheduleStatus status={item.status} lastError={item.lastError} />
                    </td>
                    <td style={{ textAlign: 'right' }}>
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
                          {recurringActionIds(item.status, editingId === item._id).map((actionId) => (
                            <Fragment key={actionId}>
                              {(actionId === "stop" || actionId === "delete") && <DropdownMenuSeparator />}
                              <DropdownMenuItem
                                className={`invoice-action-menu-item ${actionId === "stop" || actionId === "delete" ? "invoice-action-menu-danger" : ""}`}
                                onSelect={() => {
                                  if (actionId === "edit") startEditing(item);
                                  else if (actionId === "pause") void handleStatusChange(item._id, "paused");
                                  else if (actionId === "resume" || actionId === "restart") void handleStatusChange(item._id, "active");
                                  else if (actionId === "stop") void handleStop(item._id);
                                  else if (actionId === "save") void saveEdit();
                                  else if (actionId === "cancel") setEditingId(null);
                                  else void deleteRecurring(item._id);
                                }}
                              >
                                {actionId === "edit" && <Pencil aria-hidden="true" />}
                                {actionId === "pause" && <Pause aria-hidden="true" />}
                                {(actionId === "resume" || actionId === "restart") && <Play aria-hidden="true" />}
                                {actionId === "stop" && <Square aria-hidden="true" />}
                                {actionId === "save" && <Save aria-hidden="true" />}
                                {actionId === "cancel" && <X aria-hidden="true" />}
                                {actionId === "delete" && <Trash2 aria-hidden="true" />}
                                {actionId === "edit" ? "Edit schedule" :
                                  actionId === "pause" ? "Pause schedule" :
                                  actionId === "resume" ? "Resume schedule" :
                                  actionId === "restart" ? "Restart schedule" :
                                  actionId === "stop" ? "Stop schedule" :
                                  actionId === "save" ? "Save changes" :
                                  actionId === "cancel" ? "Cancel editing" : "Delete schedule"}
                              </DropdownMenuItem>
                            </Fragment>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
