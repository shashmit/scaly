import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { dashboardPath } from "./lib/dashboardNavigation";
import { invoicesApi } from "./lib/api";
import { generateInvoicePDF } from "./lib/pdf";
import { InvoicePreview } from "./InvoicePreview";
import { Loader } from "./components/Loader";
import { EmptyState } from "./components/EmptyState";
import { useFeedback } from "./components/Feedback";
import { currencySymbol } from "./lib/constants";
import { InvoicePayments } from "./components/InvoicePayments";
import { allowedInvoiceTransitions } from "./lib/paymentForm";
import { Ban, ChevronRight, Clock, Download, FilePen, MoreHorizontal, Pencil, Send, Trash2, X } from "lucide-react";
import { Notice } from "./components/Notice";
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
  /** Where the "Invoices" breadcrumb leads. Defaults to `onBack`. */
  onOpenList?: () => void;
}

export function ViewInvoice({ invoiceId, onBack, onOpenList, onEdit, onDeleteSuccess, onStatusChange }: ViewInvoiceProps) {
  const [invoice, setInvoice] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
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
      setInvoice((await invoicesApi.get(invoiceId)).invoice);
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
    const issued = invoice.status !== "draft";
    const confirmed = await showConfirm({
      title: `Delete ${invoice.invoiceNumber}?`,
      message: issued
        ? `This ${invoice.status} invoice will be permanently removed with its payments and activity. Revenue reports will no longer count it. This cannot be undone.`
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
  const isDraft = invoice.status === "draft";
  // Issuing a draft is the header's primary button, so the menu does not repeat it.
  const menuTransitions = allowedInvoiceTransitions(invoice.status).filter(status => !(status === "sent" && isDraft));
  const canRevise = Boolean(onEdit) && ["sent", "overdue"].includes(invoice.status);

  const uiStatus = mapStatusToUi(invoice.status);

  return (
    <div className="inv-page">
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
          {invoice.customerName && <span className="inv-title-note">To {invoice.customerName}</span>}
        </div>
        <div className="inv-header-actions" aria-label="Invoice actions">
          {isDraft && onEdit && (
            <button type="button" className="inv-quiet-button" onClick={() => onEdit(invoiceId)}>
              <Pencil aria-hidden="true" size={16} />
              Edit
            </button>
          )}
          {/* Download stays visible in every state: the PDF is how the
              invoice reaches the customer. */}
          <button type="button" className="inv-quiet-button" onClick={() => void handleDownload()}>
            <Download aria-hidden="true" size={16} />
            Download PDF
          </button>
          {isDraft && (
            <button type="button" className="inv-cta inv-cta--inline" disabled={sending} onClick={() => void handleStatus("sent")}>
              <Send aria-hidden="true" size={16} />
              Issue invoice
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="inv-quiet-button inv-quiet-button--icon" aria-label="More invoice actions">
                <MoreHorizontal aria-hidden="true" size={16} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
              {canRevise && (
                <DropdownMenuItem disabled={sending} className="invoice-action-menu-item" onSelect={() => void handleRevise()}>
                  <FilePen aria-hidden="true" />
                  Revise invoice
                </DropdownMenuItem>
              )}
              {menuTransitions.map(status => (
                <DropdownMenuItem key={status} disabled={sending} className="invoice-action-menu-item" onSelect={() => void handleStatus(status)}>
                  {status === "void" ? <Ban aria-hidden="true" /> : <Clock aria-hidden="true" />}
                  {status === "sent" ? "Issue invoice" : status === "void" ? "Void invoice" : "Mark overdue"}
                </DropdownMenuItem>
              ))}
              {(canRevise || menuTransitions.length > 0) && <DropdownMenuSeparator />}
              <DropdownMenuItem className="invoice-action-menu-item invoice-action-menu-danger" onSelect={() => void handleDelete()}>
                <Trash2 aria-hidden="true" />
                Delete invoice
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" onClick={onBack} className="inv-quiet-button inv-quiet-button--icon" aria-label="Close invoice">
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      </header>

      {(invoice.revisedFromId || invoice.revisedToId) && (
        <Notice>
          {invoice.revisedFromId && <>This is a revision of <Link to={dashboardPath("view", invoice.revisedFromId)}>the original invoice</Link>. </>}
          {invoice.revisedToId && <>It was replaced by <Link to={dashboardPath("view", invoice.revisedToId)}>a revised invoice</Link>.</>}
        </Notice>
      )}
      <div className="invoice-detail-columns">
        <div className="invoice-preview-scroll invoice-print-root">
          <InvoicePreview data={preparedInvoice} customer={customerData} currencySymbol={symbol} template={invoice.template} />
        </div>
        <aside className="invoice-detail-aside">
          <InvoicePayments key={invoiceId} invoice={invoice} onChanged={paymentsChanged} />
        </aside>
      </div>
    </div>
  );
}
