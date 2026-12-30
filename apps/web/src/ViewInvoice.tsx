import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { dashboardPath } from "./lib/dashboardNavigation";
import { invoicesApi, connectionsApi } from "./lib/api";
import { generateInvoicePDF } from "./lib/pdf";
import { InvoicePreview } from "./InvoicePreview";
import { Loader } from "./components/Loader";
import { EmptyState } from "./components/EmptyState";
import { useFeedback } from "./components/Feedback";
import { currencySymbol } from "./lib/constants";
import { InvoicePayments } from "./components/InvoicePayments";
import { allowedInvoiceTransitions } from "./lib/paymentForm";
import { ArrowLeft, Ban, ChevronRight, Clock, Download, FilePen, MoreHorizontal, MoreVertical, Pencil, Send, Trash2, X } from "lucide-react";
import { Notice } from "./components/Notice";
import { formatDate } from "./lib/format";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

interface ViewInvoiceProps {
  invoiceId: string;
  onBack: () => void;
  onEdit?: (invoiceId: string) => void;
  onDeleteSuccess?: () => void;
  onStatusChange?: (status: string) => void;
  isSidePanel?: boolean;
  /** Where the "Invoices" breadcrumb leads. Defaults to `onBack`. */
  onOpenList?: () => void;
  readOnly?: boolean;
  /** "received": recipient via a connection, with payment reporting. */
  mode?: "owner" | "received";
  /**
   * Place "Payments and activity" beside the preview instead of under it.
   * Used by the Inbox detail view, which has the whole workspace to itself.
   */
  paymentsAside?: boolean;
}

export const invoiceActionPlacement = (
  isSidePanel: boolean,
  _readOnly: boolean,
  _mode: "owner" | "received",
) => isSidePanel ? "header" : "toolbar";

export function ViewInvoice({ invoiceId, onBack, onOpenList, onEdit, onDeleteSuccess, onStatusChange, isSidePanel, readOnly = false, mode = "owner", paymentsAside = false }: ViewInvoiceProps) {
  const [invoice, setInvoice] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connection, setConnection] = useState<{ connectionId: string; otherBusinessName: string; status: string } | null>(null);
  const [sending, setSending] = useState(false);
  const { showConfirm, showLoading, updateToast, showAlert, showToast } = useFeedback();
  // Every status the invoice can actually hold. `draft` and `void` were missing,
  // so a draft invoice displayed as "Due" and there was no way to void one or
  // return one to draft.
  type InvoiceStatus = "draft" | "sent" | "overdue" | "paid" | "void";

  const STATUS_CLASS: Record<InvoiceStatus, string> = {
    draft: "draft",
    sent: "sent",
    overdue: "overdue",
    paid: "paid",
    void: "cancelled",
  };

  const statusValues: InvoiceStatus[] = ["draft", "sent", "overdue", "paid", "void"];

  const mapStatusToUi = (status?: string): InvoiceStatus => {
    // Legacy values, in case a row predates the status collapse.
    if (status === "due" || status === "unpaid") return "sent";
    const known = statusValues.includes(status as InvoiceStatus);
    return known ? (status as InvoiceStatus) : "draft";
  };

  useEffect(() => {
    loadInvoice();
  }, [invoiceId]);

  /** Reloading behind an open invoice keeps it on screen instead of flashing the loader. */
  const loadInvoice = async (background = false) => {
    try {
      if (!background) setLoading(true);
      setLoadError(null);
      const res = mode === "received"
        ? await invoicesApi.getReceived(invoiceId)
        : await invoicesApi.get(invoiceId);
      setInvoice(res.invoice);
      if (mode === "owner" && res.invoice?.customerId) {
        const conn = await connectionsApi.list();
        const match = conn.connections.find((c) => c.myCustomerId === res.invoice.customerId) || null;
        setConnection(match ? { connectionId: match.connectionId, otherBusinessName: match.otherBusinessName, status: match.status } : null);
      }
    } catch (err) {
      console.error("Failed to load invoice", err);
      const reason = err instanceof Error ? err.message : "";
      if (reason !== "Invoice not found") setLoadError(reason || "Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  /** A payment can settle the invoice, so lists behind this view must hear about it. */
  const paymentsChanged = async () => {
    await loadInvoice(true);
    onStatusChange?.(invoice?.status ?? "");
  };

  const handleDownload = async () => {
    if (invoice) {
      try {
        // The invoice from the API already carries cents and customer fields in the
        // shape generateInvoicePDF reads, so it goes straight through.
        await generateInvoicePDF(invoice);
      } catch (err) {
        console.error("Failed to generate PDF", err);
        showToast({
          variant: "error",
          title: "PDF generation failed",
          message: "Unable to generate the PDF. Please try again.",
          duration: 4500,
        });
      }
    }
  };

  const handleDelete = async () => {
    if (!invoice) return;
    const issued = invoice.status !== "draft" || invoice.sentAt;
    const confirmed = await showConfirm({
      title: `Delete ${invoice.invoiceNumber}?`,
      message: issued
        ? `This ${invoice.status} invoice will be permanently removed with its payments and activity${invoice.sentAt ? ", including the copy the recipient received" : ""}. Revenue reports will no longer count it. This cannot be undone.`
        : "This action cannot be undone.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      variant: "error",
    });
    if (!confirmed) return;
    const toastId = showLoading({
      title: "Deleting invoice",
      message: "Removing invoice data...",
    });
    try {
      setLoading(true);
      await invoicesApi.delete(invoiceId);
      if (onDeleteSuccess) {
        onDeleteSuccess();
      } else {
        onBack();
      }
      updateToast(toastId, {
        variant: "success",
        title: "Invoice deleted",
        message: "The invoice has been removed.",
        duration: 3000,
        persist: false,
      });
    } catch (err: any) {
      console.error("Failed to delete invoice", err);
      // The server refuses to delete an invoice that has payments and explains
      // to void it instead. That reason has to reach the user.
      const reason = err?.message || "Unable to delete the invoice.";
      updateToast(toastId, {
        variant: "error",
        title: "Delete failed",
        message: reason,
        duration: 6000,
        persist: false,
      });
      await showAlert({
        title: "Delete failed",
        message: reason,
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!connection) return;
    const toastId = showLoading({ title: "Sending", message: `Delivering to ${connection.otherBusinessName}...` });
    try {
      setSending(true);
      const result = await invoicesApi.send(invoiceId);
      setInvoice((prev: any) => prev ? { ...prev, sentAt: result.sentAt, status: prev.status === "draft" ? "sent" : prev.status } : prev);
      onStatusChange?.("sent");
      updateToast(toastId, { variant: "success", title: "Sent", message: `${connection.otherBusinessName} will see it in their Inbox.`, duration: 3500, persist: false });
    } catch (err: any) {
      updateToast(toastId, { variant: "error", title: "Couldn't send", message: err?.message || "Try again.", duration: 5000, persist: false });
    } finally {
      setSending(false);
    }
  };

  const handleStatus = async (status: string) => {
    if (!allowedInvoiceTransitions(invoice.status).includes(status)) return;
    if (status === "sent" || status === "void") {
      const confirmed = await showConfirm(status === "sent"
        ? { title: `Issue ${invoice.invoiceNumber}?`, message: "An issued invoice counts as outstanding and can no longer be edited. To change it later you revise it, which voids this one and starts a new draft.", confirmLabel: "Issue invoice", cancelLabel: "Not yet" }
        : { title: `Void ${invoice.invoiceNumber}?`, message: "A void invoice stays in your records but no longer counts as owed. This cannot be undone.", confirmLabel: "Void invoice", cancelLabel: "Keep", variant: "warning" });
      if (!confirmed) return;
    }
    try {
      setSending(true);
      await invoicesApi.updateStatus(invoiceId, status);
      await loadInvoice(true); onStatusChange?.(status);
      if (status === "sent") showToast({ variant: "success", title: "Invoice issued", message: `${invoice.invoiceNumber} now counts as outstanding.`, duration: 3500 });
    } catch (err: any) {
      showToast({ variant: "error", title: "Status update failed", message: err.message });
    } finally { setSending(false); }
  };

  const handleRevise = async () => {
    const confirmed = await showConfirm({ title: "Revise invoice?", message: "This voids the issued invoice and creates a new draft. Invoices with settlements cannot be revised.", confirmLabel: "Create revision" });
    if (!confirmed) return;
    try {
      setSending(true);
      const result = await invoicesApi.revise(invoiceId);
      await loadInvoice(true); onStatusChange?.("void"); onEdit?.(result.invoiceId);
    } catch (err: any) {
      showToast({ variant: "error", title: "Revision failed", message: err.message });
    } finally { setSending(false); }
  };

  if (loading) {
    return <Loader label="Loading invoice..." />;
  }

  if (!invoice && loadError) {
    return (
      <Notice tone="error" title="This invoice could not be loaded" action={<button type="button" className="secondaryButton" onClick={() => void loadInvoice()}>Retry</button>}>
        {loadError}
      </Notice>
    );
  }

  if (!invoice) {
    return (
      <EmptyState
        icon="ticket"
        title="This invoice could not be found"
        body="It may have been deleted, or the link belongs to another account."
        action={<button onClick={onBack} className="secondaryButton">Back to invoices</button>}
      />
    );
  }

  const symbol = currencySymbol(invoice.currency);

  // Map flat invoice fields to customer object for Preview
  const customerData = {
    name: invoice.customerName,
    email: invoice.customerEmail,
    billingAddress: invoice.customerAddress,
    phone: invoice.customerPhone,
    shippingAddress: invoice.shippingAddress,
    gstNumber: invoice.customerGst || invoice.gstNumber,
    // Snapshotted on the invoice; absent on invoices issued before the toggles.
    showBillingAddress: invoice.showBillingAddress ?? true,
    showShippingAddress: invoice.showShippingAddress ?? true,
    message: invoice.customerMessage,
  };

  // preparedInvoice keeps the invoice's from* snapshot, so InvoicePreview and the
  // PDF both render the sender this invoice was issued with.
  // Ensure lineItems have unitPrice (backend might send unitPriceCents)
  const preparedInvoice = {
    ...invoice,
    lineItems: invoice.lineItems.map((item: any) => ({
      ...item,
      unitPrice: item.unitPriceCents / 100 
    }))
  };
  const actionPlacement = invoiceActionPlacement(Boolean(isSidePanel), readOnly, mode);
  const isOwner = mode === "owner" && !readOnly;
  const isOwnDraft = isOwner && invoice.status === "draft";
  // Sending delivers the invoice to a connected business, and issues a draft on the way.
  const canSend = isOwner && connection?.status === "active" && ["draft", "sent", "overdue"].includes(invoice.status);
  // Delete is always available to the owner, so the menu is never empty for them.
  const hasOwnerActions = mode === "owner" && !readOnly;
  // "Issue invoice" is the header's primary button for a draft that is not
  // being sent to a connection, so the menu only repeats it when it is not.
  const menuTransitions = allowedInvoiceTransitions(invoice.status)
    .filter(status => !(status === "sent" && actionPlacement === "header" && isOwnDraft && !canSend));
  const renderOwnerMenu = (includeDownload: boolean) => (includeDownload || hasOwnerActions) && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {actionPlacement === "header" ? (
          <button type="button" className="inv-quiet-button inv-quiet-button--icon" aria-label="More invoice actions">
            <MoreVertical aria-hidden="true" size={16} />
          </button>
        ) : (
          <button type="button" className="invoice-more-trigger" aria-label="More invoice actions">
            <MoreHorizontal aria-hidden="true" />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
        {isOwnDraft && onEdit && actionPlacement !== "header" && (
          <DropdownMenuItem className="invoice-action-menu-item" onSelect={() => onEdit(invoiceId)}>
            <Pencil aria-hidden="true" />
            Edit invoice
          </DropdownMenuItem>
        )}
        {mode === "owner" && !readOnly && onEdit && ["sent", "overdue"].includes(invoice.status) && (
          <DropdownMenuItem disabled={sending} className="invoice-action-menu-item" onSelect={() => void handleRevise()}>
            <FilePen aria-hidden="true" />
            Revise invoice
          </DropdownMenuItem>
        )}
        {mode === "owner" && !readOnly && menuTransitions.map(status => (
          <DropdownMenuItem key={status} disabled={sending} className="invoice-action-menu-item" onSelect={() => void handleStatus(status)}>
            {status === "sent" ? <Send aria-hidden="true" /> : status === "void" ? <Ban aria-hidden="true" /> : <Clock aria-hidden="true" />}
            {status === "sent" ? "Issue invoice" : status === "void" ? "Void invoice" : "Mark overdue"}
          </DropdownMenuItem>
        ))}
        {includeDownload && (
          <DropdownMenuItem className="invoice-action-menu-item" onSelect={() => void handleDownload()}>
            <Download aria-hidden="true" />
            Download PDF
          </DropdownMenuItem>
        )}
        {mode === "owner" && !readOnly && (
          <>
            {(includeDownload || menuTransitions.length > 0 || ["sent", "overdue"].includes(invoice.status)) && <DropdownMenuSeparator />}
            <DropdownMenuItem className="invoice-action-menu-item invoice-action-menu-danger" onSelect={() => void handleDelete()}>
              <Trash2 aria-hidden="true" />
              Delete invoice
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const uiStatus = mapStatusToUi(invoice.status);

  return (
    <div className={`${isSidePanel ? "invoice-page-shell--panel inv-page" : "page page-padded page-content-narrow"} invoice-page-shell`}>
      {isSidePanel ? (
        <>
          {/* Same header as the editor: where you are, what this is, what you can do. */}
          <nav className="inv-breadcrumb" aria-label="Breadcrumb">
            <button type="button" onClick={onOpenList ?? onBack}>Invoices</button>
            <ChevronRight aria-hidden="true" size={14} />
            <span aria-current="page">{invoice.invoiceNumber}</span>
          </nav>
          <header className="inv-header">
            <div className="inv-title-row">
              <h1 className="inv-title">Invoice {invoice.invoiceNumber}</h1>
              <span className={`inv-chip ${STATUS_CLASS[uiStatus]}`}>{uiStatus}</span>
              <span className="inv-title-note">
                {mode === "received" ? `From ${invoice.fromName || "a connected business"}` : invoice.customerName ? `To ${invoice.customerName}` : ""}
                {canSend && invoice.sentAt ? ` · sent ${formatDate(invoice.sentAt)}` : ""}
              </span>
            </div>
            <div className="inv-header-actions" aria-label="Invoice actions">
              {isOwnDraft && onEdit && (
                <button type="button" className="inv-quiet-button" onClick={() => onEdit(invoiceId)}>
                  <Pencil aria-hidden="true" size={16} />
                  Edit
                </button>
              )}
              {/* Download stays visible in every state: for a customer outside
                  Scaly the PDF is how the invoice is delivered. */}
              <button type="button" className="inv-quiet-button" onClick={() => void handleDownload()}>
                <Download aria-hidden="true" size={16} />
                Download PDF
              </button>
              {canSend && !invoice.sentAt && (
                <button type="button" onClick={handleSend} className="inv-cta inv-cta--inline" disabled={sending}>
                  <Send aria-hidden="true" size={16} />
                  {sending ? "Sending…" : `Send to ${connection!.otherBusinessName}`}
                </button>
              )}
              {isOwnDraft && !canSend && (
                <button type="button" className="inv-cta inv-cta--inline" disabled={sending} onClick={() => void handleStatus("sent")}>
                  <Send aria-hidden="true" size={16} />
                  Issue invoice
                </button>
              )}
              {mode === "owner" && !readOnly && renderOwnerMenu(false)}
              <button type="button" onClick={onBack} className="inv-quiet-button inv-quiet-button--icon" aria-label="Close invoice">
                <X aria-hidden="true" size={16} />
              </button>
            </div>
          </header>
        </>
      ) : (
        <div className="invoice-view-heading">
          <button type="button" onClick={onBack} className="ghostButton">
            <ArrowLeft aria-hidden="true" size={16} />
            Back
          </button>
        </div>
      )}

      {actionPlacement === "toolbar" && (
      <div className="invoice-view-toolbar" aria-label="Invoice actions">
        <div className="invoice-view-primary-actions">
          <span className={`status-pill ${STATUS_CLASS[mapStatusToUi(invoice.status)]}`}>{mapStatusToUi(invoice.status)}</span>
          {mode === "owner" && !readOnly && connection?.status === "active" && ["draft", "sent", "overdue"].includes(invoice.status) && (
            invoice.sentAt ? (
              <span className="sent-line">
                Sent to {connection.otherBusinessName} · {formatDate(invoice.sentAt)}
              </span>
            ) : (
              <button type="button" onClick={handleSend} className="primaryButton" disabled={sending}>
                {sending ? "Sending..." : `Send to ${connection.otherBusinessName}`}
              </button>
            )
          )}
        </div>

        <div className="invoice-view-utility-actions">
          {renderOwnerMenu(true)}
        </div>
      </div>
      )}

      {mode === "owner" && (invoice.revisedFromId || invoice.revisedToId) && (
        <Notice>
          {invoice.revisedFromId && <>This is a revision of <Link to={dashboardPath("view", invoice.revisedFromId)}>the original invoice</Link>. </>}
          {invoice.revisedToId && <>It was replaced by <Link to={dashboardPath("view", invoice.revisedToId)}>a revised invoice</Link>.</>}
        </Notice>
      )}
      <div className={paymentsAside ? "invoice-detail-columns" : undefined}>
        <div className="invoice-preview-scroll invoice-print-root">
           <InvoicePreview
             data={preparedInvoice}
             customer={customerData}
             currencySymbol={symbol}
             template={invoice.template}
           />
        </div>
        {paymentsAside ? (
          <aside className="invoice-detail-aside">
            <InvoicePayments key={invoiceId} invoice={invoice} mode={mode} readOnly={readOnly} counterparty={connection?.otherBusinessName} onChanged={paymentsChanged} />
          </aside>
        ) : (
          <InvoicePayments key={invoiceId} invoice={invoice} mode={mode} readOnly={readOnly} counterparty={connection?.otherBusinessName} onChanged={paymentsChanged} />
        )}
      </div>
    </div>
  );
}
