import { useState, useEffect } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { customersApi, invoicesApi, usersApi, recurringApi } from "./lib/api";
import { CURRENCIES, currencySymbol } from "./lib/constants";
import { AddCustomerModal } from "./AddCustomerModal";
import { BusinessModal } from "./BusinessModal";
import { loadBusinesses, invalidateBusinesses, type Business } from "./lib/business";
import { generateInvoicePDF } from "./lib/pdf";
import { InvoicePreview } from "./InvoicePreview";
import { TemplatePicker } from "./components/TemplatePicker";
import { INVOICE_TEMPLATE_IDS, DEFAULT_TEMPLATE_ID, resolveTemplateId } from "./templates";
import { Loader } from "./components/Loader";
import { useFeedback } from "./components/Feedback";
import { Download, MoreHorizontal, Sparkles, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

const invoiceSchema = z.object({
  customerId: z.string().min(1, "Customer is required"),
  // Which business the invoice is FROM. Required: an invoice with no sender is
  // not a valid document, and the server would otherwise silently pick a default.
  businessId: z.string().min(1, "Business is required"),
  // Optional when creating: assigned server-side. Required when editing, where
  // the field is populated from the existing invoice.
  invoiceNumber: z.string(),
  issueDate: z.string().optional(),
  dueDate: z.string().optional(),
  currency: z.string().min(1, "Currency is required"),
  lineItems: z.array(z.object({
    description: z.string().min(1, "Description is required"),
    quantity: z.number().min(1, "Quantity must be at least 1"),
    unitPrice: z.number().min(0, "Price cannot be negative"),
  })).min(1, "At least one line item is required"),
  note: z.string().optional(),
  template: z.enum(INVOICE_TEMPLATE_IDS),
});

type InvoiceFormValues = z.infer<typeof invoiceSchema>;

/** A chat proposal, already resolved to ids, dropped into the form. */
export interface InvoicePrefill {
  businessId?: string;
  customerId?: string;
  currency?: string;
  issueDate?: string;
  dueDate?: string;
  note?: string;
  lineItems?: Array<{ description: string; quantity: number; unitPriceCents: number }>;
  template?: string;
}

interface CreateInvoiceProps {
  invoiceId?: string;
  /** Set when the assistant drafted this invoice from a chat message. */
  prefill?: InvoicePrefill;
  onCancel: () => void;
  onSuccess: () => void;
  onView: (id: string) => void;
  onDeleteSuccess?: () => void;
  onOpenAssistant?: () => void;
}

const getLocalDateStr = (date: Date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export function CreateInvoice({ invoiceId, prefill, onCancel, onSuccess, onView, onDeleteSuccess, onOpenAssistant }: CreateInvoiceProps) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(!!invoiceId);
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [businesses, setBusinesses] = useState<(Business & { _id: string })[]>([]);
  const [showBusinessModal, setShowBusinessModal] = useState(false);
  // Which side of the invoice the parties card is showing.
  const [partyTab, setPartyTab] = useState<"from" | "to">("from");
  const [createdInvoiceId, setCreatedInvoiceId] = useState<string | null>(null);
  const [createdInvoiceData, setCreatedInvoiceData] = useState<any>(null);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringInterval, setRecurringInterval] = useState("monthly");
  // Template is frozen once an invoice is issued; the picker locks then.
  const [editingStatus, setEditingStatus] = useState<string>("draft");
  const templateLocked = Boolean(invoiceId) && editingStatus !== "draft";
  const { showConfirm, showLoading, updateToast, showAlert, showToast } = useFeedback();

  const { register, control, handleSubmit, watch, formState: { errors }, setValue, reset } = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      issueDate: getLocalDateStr(),
      dueDate: getLocalDateStr(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
      currency: "USD",
      lineItems: [{ description: "", quantity: 1, unitPrice: 0 }],
      // Left blank for new invoices: the server assigns the next number in the
      // sequence on save. Was `INV-${Math.random()*10000}`, which had roughly a
      // 50% chance of colliding by the 118th invoice.
      invoiceNumber: "",
      template: DEFAULT_TEMPLATE_ID,
    }
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "lineItems",
  });

  const lineItems = watch("lineItems");
  const selectedCustomerId = watch("customerId");
  const selectedCurrency = watch("currency");
  const selectedCustomer = customers.find(c => c._id === selectedCustomerId);
  const selectedBusinessId = watch("businessId");
  const selectedBusiness = businesses.find(b => b._id === selectedBusinessId) ?? null;
  const symbol = currencySymbol(selectedCurrency);

  const totalAmount = lineItems.reduce((sum, item) => {
    return sum + (item.quantity || 0) * (item.unitPrice || 0);
  }, 0);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [customersRes, userRes, businessRes] = await Promise.all([
        customersApi.list(),
        usersApi.getMe(),
        loadBusinesses(),
      ]);
      setCustomers(customersRes.customers || []);

      const usable = (businessRes.businesses || []) as (Business & { _id: string })[];
      setBusinesses(usable);
      
      if (invoiceId) {
        const invoiceRes = await invoicesApi.get(invoiceId);
        const inv = invoiceRes.invoice;
        if (inv) {
          setEditingStatus(inv.status ?? "draft");
          reset({
            customerId: inv.customerId,
            // The invoice's own sender, not the current default — editing must not
            // silently reassign who it came from.
            businessId: inv.businessId ?? "",
            invoiceNumber: inv.invoiceNumber,
            issueDate: inv.issueDate,
            dueDate: inv.dueDate,
            currency: inv.currency,
            note: inv.note,
            template: resolveTemplateId(inv.template),
            lineItems: inv.lineItems.map((item: any) => ({
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPriceCents / 100,
            })),
          });
        }
      } else {
        const preferred =
          usable.find((b) => b._id === businessRes.defaultBusinessId) ?? usable[0];
        if (preferred) setValue("businessId", preferred._id);

        // The account default pre-selects the picker. Classic when unset.
        setValue("template", resolveTemplateId(userRes.user?.defaultInvoiceTemplate));

        // A chat draft overrides the defaults — every field the assistant
        // extracted lands in its own input, so nothing has to be retyped.
        if (prefill) {
          if (prefill.businessId) setValue("businessId", prefill.businessId);
          if (prefill.customerId) setValue("customerId", prefill.customerId);
          if (prefill.currency) setValue("currency", prefill.currency);
          if (prefill.issueDate) setValue("issueDate", prefill.issueDate);
          if (prefill.dueDate) setValue("dueDate", prefill.dueDate);
          if (prefill.note) setValue("note", prefill.note);
          if (prefill.template) setValue("template", resolveTemplateId(prefill.template));
          if (prefill.lineItems?.length) {
            // Minor units on the wire, major units in the form.
            setValue(
              "lineItems",
              prefill.lineItems.map((item) => ({
                description: item.description,
                quantity: item.quantity,
                unitPrice: item.unitPriceCents / 100,
              }))
            );
          }
          // Land on the side most likely to need a look: a customer the
          // assistant could not match is the one thing left to pick.
          setPartyTab(prefill.customerId ? "from" : "to");
        }

        // Set default currency if not already modified
        const defaultCurrency = userRes.user?.defaultCurrency || "USD";
        if (watch("currency") === "USD" && defaultCurrency !== "USD") {
          setValue("currency", defaultCurrency);
        }
      }
    } catch (err) {
      console.error("Failed to load data", err);
    } finally {
      setInitialLoading(false);
    }
  };

  // Update currency when customer changes (only for new invoices)
  useEffect(() => {
    if (!invoiceId && selectedCustomer?.currency) {
      setValue("currency", selectedCustomer.currency);
    }
  }, [selectedCustomerId, invoiceId]);

  const handleDownloadPDF = async () => {
    const data = allValues;
    const subtotalCents = Math.round(totalAmount * 100);
    const taxCents = 0;
    const discountCents = 0;
    const totalCents = subtotalCents + taxCents - discountCents;

    const pdfData = {
      ...data,
      customerName: selectedCustomer?.name,
      customerEmail: selectedCustomer?.email,
      customerPhone: selectedCustomer?.phone,
      customerAddress: selectedCustomer?.billingAddress,
      shippingAddress: selectedCustomer?.shippingAddress,
      customerGst: selectedCustomer?.gstNumber,
      showBillingAddress: selectedCustomer?.showBillingAddress ?? true,
      showShippingAddress: selectedCustomer?.showShippingAddress ?? true,
      customerMessage: selectedCustomer?.message,
      subtotalCents,
      taxCents,
      discountCents,
      totalCents,
      status: "draft",
      lineItems: data.lineItems.map((item: any) => ({
          description: item.description,
          quantity: item.quantity,
          unitPriceCents: Math.round(item.unitPrice * 100),
          amountCents: Math.round(item.quantity * item.unitPrice * 100),
      })),
    };

    try {
      await generateInvoicePDF(pdfData, selectedBusiness);
    } catch (err) {
      console.error("Failed to generate PDF", err);
      showToast({
        variant: "error",
        title: "PDF generation failed",
        message: "Unable to generate the PDF. Please try again.",
        duration: 4500,
      });
    }
  };

  const handleDownloadCreatedPDF = async () => {
    try {
      await generateInvoicePDF(createdInvoiceData);
    } catch (err) {
      console.error("Failed to generate PDF", err);
      showToast({
        variant: "error",
        title: "PDF generation failed",
        message: "Unable to generate the PDF. Please try again.",
        duration: 4500,
      });
    }
  };

  const handleDelete = async () => {
    if (!invoiceId) return;
    
    const confirmed = await showConfirm({
      title: "Delete invoice?",
      message: "This action cannot be undone.",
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
        onCancel();
      }
      updateToast(toastId, {
        variant: "success",
        title: "Invoice deleted",
        message: "The invoice has been removed.",
        duration: 3000,
        persist: false,
      });
    } catch (err) {
      console.error("Failed to delete invoice", err);
      updateToast(toastId, {
        variant: "error",
        title: "Delete failed",
        message: "Unable to delete the invoice.",
        duration: 4000,
        persist: false,
      });
      await showAlert({
        title: "Delete failed",
        message: "Unable to delete the invoice.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (data: InvoiceFormValues) => {
    const toastId = showLoading({
      title: invoiceId ? "Updating invoice" : "Saving invoice",
      message: "Finalizing invoice details...",
    });
    try {
      setLoading(true);
      
      const subtotalCents = Math.round(totalAmount * 100);
      const taxCents = 0;
      const discountCents = 0;
      const totalCents = subtotalCents + taxCents - discountCents;

      const lineItemsFormatted = data.lineItems.map(item => ({
        description: item.description,
        quantity: item.quantity,
        unitPriceCents: Math.round(item.unitPrice * 100),
        amountCents: Math.round(item.quantity * item.unitPrice * 100),
      }));

      if (isRecurring && !invoiceId) {
        const recurringPayload = {
            customerId: data.customerId,
            currency: data.currency,
            lineItems: lineItemsFormatted,
            note: data.note,
            template: data.template,
            interval: recurringInterval,
            generateFirstImmediately: true,
        };

        const res: any = await recurringApi.create(recurringPayload);
        const recurringId = res.recurringId;
        const generatedInvoiceId = res.invoiceId;
        
        const customer = customers.find(c => c._id === data.customerId);
        setCreatedInvoiceData({
            invoiceNumber: "RECURRING", 
            isRecurring: true,
            recurringInterval,
            customerName: customer?.name,
            _id: recurringId,
            generatedInvoiceId,
        });
        setCreatedInvoiceId(recurringId);
        onSuccess();
        updateToast(toastId, {
          variant: "success",
          title: "Recurring schedule set",
          message: "Recurring invoices are scheduled.",
          duration: 3000,
          persist: false,
        });
        return;
      }

      const payload = {
        customerId: data.customerId,
        // Blank means "let the server assign the next number in the sequence".
        invoiceNumber: data.invoiceNumber.trim() || undefined,
        issueDate: data.issueDate || undefined,
        dueDate: data.dueDate || undefined,
        currency: data.currency,
        subtotalCents,
        taxCents,
        discountCents,
        totalCents,
        status: "draft",
        note: data.note,
        template: data.template,
        lineItems: lineItemsFormatted,
      };

      let resultId = invoiceId;

      if (invoiceId) {
        await invoicesApi.update(invoiceId, payload);
        setCreatedInvoiceData({ ...payload, _id: invoiceId, status: "draft" }); 
      } else {
        const res: any = await invoicesApi.create(payload);
        resultId = res.invoiceId;
        const customer = customers.find(c => c._id === data.customerId);
        setCreatedInvoiceData({ 
            ...payload, 
            _id: resultId, 
            customerName: customer?.name,
            customerEmail: customer?.email,
            customerPhone: customer?.phone,
            customerAddress: customer?.billingAddress,
            shippingAddress: customer?.shippingAddress,
            showBillingAddress: customer?.showBillingAddress ?? true,
            showShippingAddress: customer?.showShippingAddress ?? true,
            customerMessage: customer?.message,
            status: "draft"
        });
      }

      setCreatedInvoiceId(resultId || null);
      onSuccess();
      updateToast(toastId, {
        variant: "success",
        title: invoiceId ? "Invoice updated" : "Invoice saved",
        message: "Your invoice is ready.",
        duration: 3000,
        persist: false,
      });
      
    } catch (err) {
      console.error("Failed to save invoice", err);
      updateToast(toastId, {
        variant: "error",
        title: "Save failed",
        message: "Unable to save the invoice.",
        duration: 4000,
        persist: false,
      });
      await showAlert({
        title: "Save failed",
        message: "Unable to save the invoice. Please try again.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const allValues = watch();

  if (initialLoading) {
    return <Loader label="Loading..." />;
  }

  if (createdInvoiceId && createdInvoiceData) {
    return (
      <div className="page">
        <div className="card" style={{ maxWidth: '600px', margin: 'clamp(1.5rem, 6vw, 4rem) auto', textAlign: 'center', padding: 'clamp(1.25rem, 6vw, 3rem)' }}>
          <div className="empty-state-art" style={{ margin: '0 auto 1rem', background: 'var(--bg-success)', color: 'var(--text-success)' }}>
            <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="20" cy="20" r="13" /><path d="M14 20.5l4 4 8-9" /></svg>
          </div>
          <h2 style={{ fontSize: '1.6rem', marginBottom: '1rem' }}>
            {createdInvoiceData?.isRecurring ? 'Schedule set' : (invoiceId ? 'Invoice updated' : 'Invoice created')}
          </h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
            {createdInvoiceData?.isRecurring 
              ? (
                <>
                  <span>The recurring invoice will run <strong>{createdInvoiceData.recurringInterval}</strong> starting from <strong>Today</strong>.</span>
                  {createdInvoiceData.generatedInvoiceId && (
                    <div style={{ marginTop: '0.5rem', color: 'var(--text-success)' }}>
                      ✨ First invoice has been generated immediately!
                    </div>
                  )}
                </>
              )
              : <span>Invoice <strong>{createdInvoiceData.invoiceNumber}</strong> has been saved.</span>
            }
          </p>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '300px', margin: '0 auto' }}>
             {(!createdInvoiceData?.isRecurring || createdInvoiceData?.generatedInvoiceId) && (
             <button 
              className="primaryButton"
              onClick={() => onView(createdInvoiceData?.generatedInvoiceId || createdInvoiceId)}
            >
              View Invoice
            </button>
            )}
            
            {!createdInvoiceData?.isRecurring && (
            <button 
              className="secondaryButton"
              onClick={() => void handleDownloadCreatedPDF()}
            >
              Download PDF
            </button>
            )}

            <button 
              className="ghostButton"
              onClick={onCancel}
            >
              Back to List
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
      <div className="page page-padded page-content-wide invoice-page-shell" style={{ display: 'block' }}>
      {showBusinessModal && (
        <BusinessModal
          onClose={() => setShowBusinessModal(false)}
          onSuccess={async (created: any) => {
            setShowBusinessModal(false);
            invalidateBusinesses();
            const fresh = await loadBusinesses();
            setBusinesses((fresh.businesses || []) as (Business & { _id: string })[]);
            if (created?._id) setValue("businessId", created._id);
          }}
        />
      )}

      {showAddCustomerModal && (
        <AddCustomerModal 
          onClose={() => setShowAddCustomerModal(false)}
          onSuccess={(newCustomer) => {
            setCustomers([...customers, newCustomer]);
            setValue("customerId", newCustomer._id);
            setShowAddCustomerModal(false);
          }}
        />
      )}
      
      <header className="header invoice-editor-header">
        <div className="invoice-page-title">
          <button type="button" onClick={onCancel} className="icon-button" aria-label="Back">
            ←
          </button>
          <div>
            <p className="header-subtitle" style={{ marginBottom: '0.25rem' }}>{invoiceId ? 'Editing' : 'Drafting'}</p>
            <h1 className="header-title" style={{ fontSize: '1.75rem' }}>{invoiceId ? 'Edit invoice' : 'New invoice'}</h1>
          </div>
        </div>
        <div className="invoice-editor-actions" aria-label="Invoice actions">
          <button 
            onClick={handleSubmit(onSubmit)} 
            className="primaryButton invoice-primary-action"
            disabled={loading}
          >
            {loading ? "Saving..." : (invoiceId ? "Save changes" : "Create invoice")}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="invoice-more-trigger" aria-label="More invoice actions">
                <MoreHorizontal aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
              {onOpenAssistant && (
                <DropdownMenuItem className="invoice-action-menu-item" onSelect={onOpenAssistant}>
                  <Sparkles aria-hidden="true" />
                  Ask Scaly
                </DropdownMenuItem>
              )}
              <DropdownMenuItem className="invoice-action-menu-item" onSelect={() => void handleDownloadPDF()}>
                <Download aria-hidden="true" />
                Download PDF
              </DropdownMenuItem>
              {invoiceId && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="invoice-action-menu-item invoice-action-menu-danger" onSelect={() => void handleDelete()}>
                    <Trash2 aria-hidden="true" />
                    Delete invoice
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="editor-grid">
        {/* LEFT COLUMN: EDITOR FORM */}
        <div className="form-section">
          <form onSubmit={handleSubmit(onSubmit)} id="invoice-form">
            
            {/* Each block keeps its own card — the sections are genuinely separate
                concerns from the From/To pair. The saving is in the rhythm: tighter
                padding and a 1rem gap instead of 2rem, not in merging them. */}
              {/* Parties — From / Bill To as tabs, since an invoice has exactly
                  two sides and stacking them doubled the height. */}
              <div className="card editor-card">
                <div className="party-editor-head">
                  <div className="party-tabs" role="tablist" aria-label="Invoice parties">
                    <button
                      type="button"
                      role="tab"
                      id="party-tab-from"
                      aria-controls="party-panel-from"
                      aria-selected={partyTab === "from"}
                      className="party-tab"
                      data-state={partyTab === "from" ? "active" : "inactive"}
                      onClick={() => setPartyTab("from")}
                    >
                      <span className="party-tab-label">From</span>
                      <span className="party-tab-value" title={selectedBusiness?.name}>
                        {selectedBusiness?.name || "Choose sender"}
                      </span>
                      {errors.businessId && <span className="party-tab-error" aria-label="Sender required">•</span>}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      id="party-tab-to"
                      aria-controls="party-panel-to"
                      aria-selected={partyTab === "to"}
                      className="party-tab"
                      data-state={partyTab === "to" ? "active" : "inactive"}
                      onClick={() => setPartyTab("to")}
                    >
                      <span className="party-tab-label">Bill to</span>
                      <span className="party-tab-value" title={selectedCustomer?.name}>
                        {selectedCustomer?.name || "Choose customer"}
                      </span>
                      {errors.customerId && <span className="party-tab-error" aria-label="Customer required">•</span>}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="editor-link party-add-action"
                    onClick={() => partyTab === "from" ? setShowBusinessModal(true) : setShowAddCustomerModal(true)}
                  >
                    {partyTab === "from" ? "+ New business" : "+ New customer"}
                  </button>
                </div>

                {/* Both panels stay mounted (hidden, not unmounted) so the
                    registered selects keep their values and validation state. */}
                <div
                  id="party-panel-from"
                  role="tabpanel"
                  aria-labelledby="party-tab-from"
                  className="party-panel"
                  hidden={partyTab !== "from"}
                >
                  <select {...register("businessId")} className="field-input">
                    <option value="">Select a business...</option>
                    {businesses.map(b => (
                      <option key={b._id} value={b._id}>{b.name}</option>
                    ))}
                  </select>
                  {errors.businessId && <span className="field-error">{errors.businessId.message}</span>}
                  {businesses.length === 0 && (
                    <span className="field-error" style={{ color: 'var(--text-secondary)' }}>
                      No business yet — add one to invoice as.
                    </span>
                  )}
                  {selectedBusiness && (selectedBusiness.address || selectedBusiness.email) && (
                    <div className="party-summary">
                      {[selectedBusiness.address, selectedBusiness.email].filter(Boolean).join("\n")}
                    </div>
                  )}
                </div>

                <div
                  id="party-panel-to"
                  role="tabpanel"
                  aria-labelledby="party-tab-to"
                  className="party-panel"
                  hidden={partyTab !== "to"}
                >
                  <select {...register("customerId")} className="field-input">
                    <option value="">Select a customer...</option>
                    {customers.map(c => (
                      <option key={c._id} value={c._id}>{c.name}</option>
                    ))}
                  </select>
                  {errors.customerId && <span className="field-error">{errors.customerId.message}</span>}
                  {selectedCustomer && (selectedCustomer.billingAddress || selectedCustomer.email) && (
                    <div className="party-summary">
                      {[selectedCustomer.billingAddress, selectedCustomer.email].filter(Boolean).join("\n")}
                    </div>
                  )}
                </div>
              </div>

              {/* Invoice meta — four fields in one row instead of a 2x2 grid in
                  its own card. */}
              <div className="card editor-card">
                <div className="field-row-4">
                  <div>
                    <label className="field-label">Invoice No.</label>
                    <input {...register("invoiceNumber")} className="field-input" placeholder={invoiceId ? "" : "On save"} />
                    {errors.invoiceNumber && <span className="field-error">{errors.invoiceNumber.message}</span>}
                  </div>
                  <div>
                    <label className="field-label">Currency</label>
                    <select {...register("currency")} className="field-input">
                      {CURRENCIES.map(c => (
                        <option key={c.code} value={c.code}>{c.code}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Issue Date</label>
                    <input type="date" {...register("issueDate")} className="field-input" />
                    {errors.issueDate && <span className="field-error">{errors.issueDate.message}</span>}
                  </div>
                  <div>
                    <label className="field-label">Due Date</label>
                    <input type="date" {...register("dueDate")} className="field-input" />
                    {errors.dueDate && <span className="field-error">{errors.dueDate.message}</span>}
                  </div>
                </div>
              </div>

              {/* Line items as a table: one header row, not a label trio per line. */}
              <div className="card editor-card">
                <div className="editor-section-head">
                  <h3 className="editor-section-title">Items</h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                    {symbol} {totalAmount.toFixed(2)}
                  </span>
                </div>

                <div className="items-head">
                  <span>Description</span>
                  <span style={{ textAlign: 'right' }}>Qty</span>
                  <span style={{ textAlign: 'right' }}>Price</span>
                  <span />
                </div>

                {fields.map((field, index) => (
                  <div key={field.id} className="item-row">
                    <div className="item-description-field">
                      <label className="item-field-label" htmlFor={`line-item-${field.id}-description`}>Description</label>
                      <input
                        id={`line-item-${field.id}-description`}
                        {...register(`lineItems.${index}.description`)}
                        placeholder="Item name"
                        className="field-input"
                      />
                      {errors.lineItems?.[index]?.description && <span className="field-error">Required</span>}
                    </div>
                    <div className="item-field">
                      <label className="item-field-label" htmlFor={`line-item-${field.id}-quantity`}>Quantity</label>
                      <input
                        id={`line-item-${field.id}-quantity`}
                        type="number"
                        {...register(`lineItems.${index}.quantity`, { valueAsNumber: true })}
                        className="field-input"
                        style={{ textAlign: 'right' }}
                      />
                    </div>
                    <div className="item-field">
                      <label className="item-field-label" htmlFor={`line-item-${field.id}-price`}>Price</label>
                      <input
                        id={`line-item-${field.id}-price`}
                        type="number"
                        step="0.01"
                        {...register(`lineItems.${index}.unitPrice`, { valueAsNumber: true })}
                        className="field-input"
                        style={{ textAlign: 'right' }}
                      />
                    </div>
                    <button
                      type="button"
                      className="item-remove"
                      aria-label="Remove item"
                      onClick={() => remove(index)}
                      disabled={fields.length === 1}
                      style={{ opacity: fields.length === 1 ? 0.35 : 1 }}
                    >
                      ×
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  className="add-item-btn"
                  onClick={() => append({ description: "", quantity: 1, unitPrice: 0 })}
                >
                  + Add item
                </button>
              </div>

              {/* Recurring: an inline toggle row, not a card of its own. */}
              {!invoiceId && (
                <div className="card editor-card">
                  <div className="editor-toggle">
                    <h3 className="editor-section-title">Recurring schedule</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="checkbox"
                        id="isRecurring"
                        checked={isRecurring}
                        onChange={(e) => setIsRecurring(e.target.checked)}
                        style={{ width: '1rem', height: '1rem' }}
                      />
                      <label htmlFor="isRecurring">Repeat this invoice</label>
                    </div>
                  </div>

                  {isRecurring && (
                    <div style={{ marginTop: '0.875rem' }}>
                      <label className="field-label">Interval</label>
                      <select
                        value={recurringInterval}
                        onChange={(e) => setRecurringInterval(e.target.value)}
                        className="field-input"
                      >
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                        <option value="quarterly">Every 3 months</option>
                        <option value="biannually">Every 6 months</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="card editor-card">
                <label className="field-label">Notes / Terms <span className="field-optional">(optional)</span></label>
                <textarea
                  {...register("note")}
                  rows={3}
                  placeholder="Payment terms, thank you message..."
                  className="field-input"
                  style={{ resize: 'vertical' }}
                />
              </div>

          </form>
        </div>

        {/* RIGHT COLUMN: PREVIEW */}
        <div className="preview-section preview-panel">
           <TemplatePicker
              value={watch("template")}
              onChange={(id) => setValue("template", id, { shouldDirty: true })}
              disabled={templateLocked}
              disabledHint="Template is locked once an invoice is issued"
           />
           <InvoicePreview
              data={allValues}
              customer={selectedCustomer}
              business={selectedBusiness}
              currencySymbol={symbol}
              template={allValues.template}
           />
        </div>
      </div>
    </div>
  );
}
