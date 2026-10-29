import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { dashboardPath } from "./lib/dashboardNavigation";
import { invoicesApi, connectionsApi } from "./lib/api";
import { generateInvoicePDF } from "./lib/pdf";
import { InvoicePreview } from "./InvoicePreview";
import { Loader } from "./components/Loader";
import { useFeedback } from "./components/Feedback";
import { currencySymbol } from "./lib/constants";
import { InvoicePayments } from "./components/InvoicePayments";
import { allowedInvoiceTransitions } from "./lib/paymentForm";
import { Download, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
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

export function ViewInvoice({ invoiceId, onBack, onEdit, onDeleteSuccess, onStatusChange, isSidePanel, readOnly = false, mode = "owner", paymentsAside = false }: ViewInvoiceProps) {
  const [invoice, setInvoice] = useState<any>(null);
  const [loading, setLoading] = useState(true);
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

  const loadInvoice = async () => {
    try {
      setLoading(true);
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
    } finally {
      setLoading(false);
    }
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
    try {
      setSending(true);
      await invoicesApi.updateStatus(invoiceId, status);
      await loadInvoice(); onStatusChange?.(status);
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
      await loadInvoice(); onStatusChange?.("void"); onEdit?.(result.invoiceId);
    } catch (err: any) {
      showToast({ variant: "error", title: "Revision failed", message: err.message });
    } finally { setSending(false); }
  };

  if (loading) {
    return <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-secondary)" }}>Loading invoice...</div>;
  }

  if (!invoice) {
    return (
      <div style={{ padding: "2rem", textAlign: "center" }}>
        <p>Invoice not found.</p>
        <button onClick={onBack} className="secondaryButton">Close</button>
      </div>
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
  // Delete is always available to the owner, so the menu is never empty for them.
  const hasOwnerActions = mode === "owner" && !readOnly;
  const renderOwnerMenu = (includeDownload: boolean) => (includeDownload || hasOwnerActions) && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="invoice-more-trigger" aria-label="More invoice actions">
          <MoreHorizontal aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
        {mode === "owner" && !readOnly && invoice.status === "draft" && onEdit && (
          <DropdownMenuItem className="invoice-action-menu-item" onSelect={() => onEdit(invoiceId)}>
            <Pencil aria-hidden="true" />
            Edit invoice
          </DropdownMenuItem>
        )}
        {mode === "owner" && !readOnly && onEdit && ["sent", "overdue"].includes(invoice.status) && (
          <DropdownMenuItem disabled={sending} className="invoice-action-menu-item" onSelect={() => void handleRevise()}>Revise invoice</DropdownMenuItem>
        )}
        {mode === "owner" && !readOnly && allowedInvoiceTransitions(invoice.status).map(status => (
          <DropdownMenuItem key={status} disabled={sending} className="invoice-action-menu-item" onSelect={() => void handleStatus(status)}>{status === "sent" ? "Issue invoice" : status === "void" ? "Void invoice" : "Mark overdue"}</DropdownMenuItem>
        ))}
        {includeDownload && (
          <DropdownMenuItem className="invoice-action-menu-item" onSelect={() => void handleDownload()}>
            <Download aria-hidden="true" />
            Download PDF
          </DropdownMenuItem>
        )}
        {mode === "owner" && !readOnly && (
          <>
            {(includeDownload || allowedInvoiceTransitions(invoice.status).length > 0) && <DropdownMenuSeparator />}
            <DropdownMenuItem className="invoice-action-menu-item invoice-action-menu-danger" onSelect={() => void handleDelete()}>
              <Trash2 aria-hidden="true" />
              Delete invoice
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className={`${isSidePanel ? "invoice-page-shell--panel" : "page page-padded page-content-narrow"} invoice-page-shell`}>
      <div className={`invoice-view-heading${isSidePanel ? " invoice-view-heading--panel" : ""}`}>
        {isSidePanel ? (
           <div>
             <span className="eyebrow">{mode === "received" ? `From ${invoice.fromName || "a connected business"}` : "Invoice"}</span>
             <div className="invoice-view-title-row">
               <h2 className="invoice-view-number mono">{invoice.invoiceNumber}</h2>
               <span className={`status-pill ${STATUS_CLASS[mapStatusToUi(invoice.status)]}`}>
                 {mapStatusToUi(invoice.status)}
               </span>
             </div>
           </div>
        ) : (
          <button type="button" onClick={onBack} className="ghostButton">
            ← Back
          </button>
        )}

        {isSidePanel && (
          <div className="invoice-view-heading-actions">
            {actionPlacement === "header" && (
              <>
                {mode === "owner" && !readOnly && connection?.status === "active" && ["draft", "sent", "overdue"].includes(invoice.status) && (
                  invoice.sentAt ? (
                    <span className="sent-line mono">
                      Sent to {connection.otherBusinessName} · {new Date(invoice.sentAt).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  ) : (
                    <button type="button" onClick={handleSend} className="primaryButton invoice-header-primary" disabled={sending}>
                      {sending ? "Sending..." : `Send to ${connection.otherBusinessName}`}
                    </button>
                  )
                )}
                <button type="button" className="secondaryButton invoice-header-download" onClick={() => void handleDownload()}>
                  <Download aria-hidden="true" />
                  Download PDF
                </button>
                {mode === "owner" && !readOnly && renderOwnerMenu(false)}
              </>
            )}
            <button type="button" onClick={onBack} className="icon-button" aria-label="Close invoice">
              ✕
            </button>
          </div>
        )}
      </div>

      {actionPlacement === "toolbar" && (
      <div className="invoice-view-toolbar" aria-label="Invoice actions">
        <div className="invoice-view-primary-actions">
          <span className={`status-pill ${STATUS_CLASS[mapStatusToUi(invoice.status)]}`}>{mapStatusToUi(invoice.status)}</span>
          {mode === "owner" && !readOnly && connection?.status === "active" && ["draft", "sent", "overdue"].includes(invoice.status) && (
            invoice.sentAt ? (
              <span className="sent-line mono">
                Sent to {connection.otherBusinessName} · {new Date(invoice.sentAt).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}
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

      {mode === "owner" && (invoice.revisedFromId || invoice.revisedToId) && <p role="note">
        {invoice.revisedFromId && <>Revision of <Link to={dashboardPath("view", invoice.revisedFromId)}>the original invoice</Link>. </>}
        {invoice.revisedToId && <>Replaced by <Link to={dashboardPath("view", invoice.revisedToId)}>a linked invoice</Link>.</>}
      </p>}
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
            <InvoicePayments key={invoiceId} invoice={invoice} mode={mode} readOnly={readOnly} counterparty={connection?.otherBusinessName} onChanged={loadInvoice} />
          </aside>
        ) : (
          <InvoicePayments key={invoiceId} invoice={invoice} mode={mode} readOnly={readOnly} counterparty={connection?.otherBusinessName} onChanged={loadInvoice} />
        )}
      </div>
    </div>
  );
}
