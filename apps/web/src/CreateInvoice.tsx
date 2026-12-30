import { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./components/ui/dialog";
import { useController, useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { customersApi, invoicesApi, usersApi, recurringApi } from "./lib/api";
import { calculateInvoiceForm, ADJUSTMENTS_HINT, DUE_TERMS, addDays, currencyForCustomer, draftTotals, inferTaxRate, prefillTerm, taxFromRate, termFor, termLabel } from "./lib/invoiceForm";
import { formatAmount, formatDate, formatMoney, splitMoney } from "./lib/format";
import { EmptyState } from "./components/EmptyState";
import { Notice } from "./components/Notice";
import { CURRENCIES, DEFAULT_CURRENCY, currencySymbol } from "./lib/constants";
import { AddCustomerModal } from "./AddCustomerModal";
import { BusinessModal } from "./BusinessModal";
import { loadBusinesses, invalidateBusinesses, type Business } from "./lib/business";
import { generateInvoicePDF } from "./lib/pdf";
import { InvoicePreview } from "./InvoicePreview";
import { TemplatePicker } from "./components/TemplatePicker";
import { InvoicePartySelect } from "./components/InvoicePartySelect";
import { INVOICE_TEMPLATE_IDS, DEFAULT_TEMPLATE_ID, resolveTemplate, resolveTemplateId } from "./templates";
import { Loader } from "./components/Loader";
import { useFeedback } from "./components/Feedback";
import { Building2, ChevronDown, ChevronRight, Download, Eye, MoreVertical, Plus, Sparkles, Trash2 } from "lucide-react";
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
    quantity: z.number({ error: "Enter a quantity" }).positive("Quantity must be greater than zero"),
    unitPrice: z.number({ error: "Enter a price" }).min(0, "Price cannot be negative"),
  })).min(1, "At least one line item is required"),
  note: z.string().optional(),
  // Both sit behind the "Add tax or discount" toggle; absent means zero.
  tax: z.number().min(0, "Tax cannot be negative").optional(),
  discount: z.number().min(0, "Discount cannot be negative").optional(),
  template: z.enum(INVOICE_TEMPLATE_IDS),
}).refine(data => !data.issueDate || !data.dueDate || data.dueDate >= data.issueDate, {
  // The server rejects this too; saying so beside the field beats a failed save.
  path: ["dueDate"],
  message: "Due date cannot be before the issue date",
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
  taxCents?: number;
  discountCents?: number;
  lineItems?: Array<{ description: string; quantity: number; unitPriceCents: number }>;
  template?: string;
  /** Opens the form with "Repeat this invoice" already ticked. */
  recurring?: boolean;
}

interface CreateInvoiceProps {
  invoiceId?: string;
  /** Set when the assistant drafted this invoice from a chat message. */
  prefill?: InvoicePrefill;
  onCancel: () => void;
  /** A schedule was saved without an invoice to open. */
  onSuccess: () => void;
  /** An invoice was saved (or should be opened): go to it. */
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [businesses, setBusinesses] = useState<(Business & { _id: string })[]>([]);
  const [showBusinessModal, setShowBusinessModal] = useState(false);
  // The From / Bill to pickers sit behind a disclosure in the sheet's top bar.
  // It starts open on a blank invoice, where choosing them is the first job.
  const [partiesOpen, setPartiesOpen] = useState(!invoiceId && !prefill?.customerId);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  // Payment terms drive the due date; "custom" means the date was set by hand.
  const [term, setTerm] = useState("30");
  const [isRecurring, setIsRecurring] = useState(!invoiceId && !!prefill?.recurring);
  const [recurringInterval, setRecurringInterval] = useState("monthly");
  // Template is frozen once an invoice is issued; the picker locks then.
  const [editingStatus, setEditingStatus] = useState<string>("draft");
  // Tax is stored as an amount. It can be typed as one, or as a percentage of
  // the subtotal that is kept in step as lines change.
  const [taxMode, setTaxMode] = useState<"percent" | "amount">("percent");
  const [taxRate, setTaxRate] = useState("");
  const [showDiscount, setShowDiscount] = useState(false);
  const templateLocked = Boolean(invoiceId) && editingStatus !== "draft";
  const { showConfirm, showLoading, updateToast, showAlert, showToast } = useFeedback();

  const { register, control, handleSubmit, watch, formState: { errors, isDirty }, setValue, setError, reset } = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      businessId: "",
      customerId: "",
      issueDate: getLocalDateStr(),
      dueDate: getLocalDateStr(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
      currency: DEFAULT_CURRENCY,
      lineItems: [{ description: "", quantity: 1, unitPrice: 0 }],
      // Left blank for new invoices: the server assigns the next number in the
      // sequence on save. Was `INV-${Math.random()*10000}`, which had roughly a
      // 50% chance of colliding by the 118th invoice.
      invoiceNumber: "",
      template: DEFAULT_TEMPLATE_ID,
    }
  });

  const businessField = useController({ name: "businessId", control });
  const customerField = useController({ name: "customerId", control });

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

  let previewTotals: ReturnType<typeof calculateInvoiceForm> | undefined;
  try { previewTotals = calculateInvoiceForm({ lineItems, tax: watch("tax"), discount: watch("discount") }); } catch { /* Form may be temporarily incomplete. */ }
  // What the editor shows while typing; previewTotals above is the strict
  // version used for saving and is undefined until every line is complete.
  const totals = draftTotals({ lineItems: lineItems ?? [], tax: watch("tax"), discount: watch("discount") });
  const issueDate = watch("issueDate");
  const dueDate = watch("dueDate");

  /** Shows a saved or drafted tax amount the way it was most likely entered. */
  function restoreAdjustments(subtotalCents: number, taxCents: number, discountCents: number) {
    const rate = inferTaxRate(subtotalCents, taxCents);
    if (rate !== null) { setTaxMode("percent"); setTaxRate(String(rate)); }
    else if (taxCents > 0) { setTaxMode("amount"); setTaxRate(""); }
    setShowDiscount(discountCents > 0);
  }

  // A percentage tax follows the subtotal as lines are added or repriced.
  useEffect(() => {
    if (taxMode !== "percent") return;
    const cents = taxFromRate(totals.subtotalCents, Number(taxRate));
    if (Math.round((watch("tax") ?? 0) * 100) !== cents) setValue("tax", cents / 100);
  }, [taxMode, taxRate, totals.subtotalCents]);

  // A standard term keeps the due date in step with the invoice date.
  useEffect(() => {
    if (term === "custom" || !issueDate) return;
    const next = addDays(issueDate, Number(term));
    if (next !== dueDate) setValue("dueDate", next, { shouldValidate: Boolean(errors.dueDate) });
  }, [term, issueDate]);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoadError(null);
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
          restoreAdjustments(inv.subtotalCents ?? 0, inv.taxCents ?? 0, inv.discountCents ?? 0);
          setTerm(termFor(inv.issueDate, inv.dueDate));
          setNoteOpen(Boolean(inv.note));
          reset({
            customerId: inv.customerId,
            // The invoice's own sender, not the current default — editing must not
            // silently reassign who it came from.
            businessId: inv.businessId ?? "",
            invoiceNumber: inv.invoiceNumber,
            issueDate: inv.issueDate,
            dueDate: inv.dueDate,
            currency: inv.currency,
            tax: (inv.taxCents ?? 0) / 100,
            discount: (inv.discountCents ?? 0) / 100,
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
          if (prefill.taxCents != null) setValue("tax", prefill.taxCents / 100);
          if (prefill.discountCents != null) setValue("discount", prefill.discountCents / 100);
          const prefillSubtotal = draftTotals({ lineItems: (prefill.lineItems ?? []).map(item => ({ quantity: item.quantity, unitPrice: item.unitPriceCents / 100 })) }).subtotalCents;
          restoreAdjustments(prefillSubtotal, prefill.taxCents ?? 0, prefill.discountCents ?? 0);
          const drafted = prefillTerm(getLocalDateStr(), prefill);
          if (drafted) setTerm(drafted);
          if (prefill.note) setNoteOpen(true);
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
          // A customer the assistant could not match is the one thing left to pick.
          setPartiesOpen(!prefill.customerId);
        }

        // Set default currency if not already modified
        const defaultCurrency = userRes.user?.defaultCurrency || DEFAULT_CURRENCY;
        accountCurrency.current = defaultCurrency;
        // A draft that names a currency keeps it, whatever the account default is.
        if (!prefill?.currency && watch("currency") === DEFAULT_CURRENCY && defaultCurrency !== DEFAULT_CURRENCY) {
          setValue("currency", defaultCurrency);
        }
      }
    } catch (err) {
      console.error("Failed to load data", err);
      setLoadError(err instanceof Error ? err.message : "Check your connection and try again.");
    } finally {
      setInitialLoading(false);
    }
  };

  // Update currency when customer changes (only for new invoices). A customer
  // without one hands back the account default, but only if the currency on
  // screen came from the previous customer rather than being picked by hand.
  const accountCurrency = useRef<string>(DEFAULT_CURRENCY);
  const customerCurrency = useRef<string | null>(null);
  useEffect(() => {
    if (invoiceId || !selectedCustomer) return;
    const next = currencyForCustomer(selectedCustomer, prefill);
    if (next) setValue("currency", next);
    else if (customerCurrency.current && customerCurrency.current === watch("currency")) setValue("currency", accountCurrency.current);
    customerCurrency.current = next;
  }, [selectedCustomer?._id, invoiceId]);

  const handleDownloadPDF = async () => {
    const data = allValues;
    if (!previewTotals) { showToast({ variant: "error", title: "Check invoice amounts", message: "Enter valid quantities, tax and discount before downloading." }); return; }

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
      ...previewTotals,
      status: "draft",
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

  /** Leaving with typed or assistant-drafted content asks first. */
  const handleLeave = async () => {
    if (isDirty || (!invoiceId && Boolean(prefill?.lineItems?.length))) {
      const confirmed = await showConfirm({
        title: invoiceId ? "Discard your changes?" : "Discard this invoice?",
        message: invoiceId ? "The invoice keeps the details it was last saved with." : "Nothing has been saved yet.",
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
        variant: "warning",
      });
      if (!confirmed) return;
    }
    onCancel();
  };

  const handleDelete = async () => {
    if (!invoiceId || editingStatus !== "draft") return;
    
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
      const reason = err instanceof Error ? err.message : "Unable to delete the invoice.";
      updateToast(toastId, {
        variant: "error",
        title: "Delete failed",
        message: reason,
        duration: 4000,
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

  const onSubmit = async (data: InvoiceFormValues) => {
    if (invoiceId && editingStatus !== "draft") return;
    // Blank asks the server for a number, which only a new invoice can do.
    if (invoiceId && !data.invoiceNumber.trim()) {
      setError("invoiceNumber", { message: "Enter an invoice number" }, { shouldFocus: true });
      return;
    }
    const toastId = showLoading({
      title: invoiceId ? "Updating invoice" : "Saving invoice",
      message: "Finalizing invoice details...",
    });
    try {
      setLoading(true);
      
      const { subtotalCents, taxCents, discountCents, totalCents, lineItems: lineItemsFormatted } = calculateInvoiceForm(data);

      if (isRecurring && !invoiceId) {
        const recurringPayload = {
            customerId: data.customerId,
            businessId: data.businessId,
            taxCents,
            discountCents,
            currency: data.currency,
            lineItems: lineItemsFormatted,
            note: data.note,
            template: data.template,
            interval: recurringInterval,
            generateFirstImmediately: true,
        };

        const res: any = await recurringApi.create(recurringPayload);
        updateToast(toastId, {
          variant: "success",
          title: "Schedule created",
          message: res.invoiceId ? "The first invoice is ready as a draft." : "Drafts will be prepared on each run.",
          duration: 3500,
          persist: false,
        });
        // The first occurrence is generated straight away; open it so it can
        // be reviewed and issued. Without one, show the schedule list.
        if (res.invoiceId) onView(res.invoiceId);
        else onSuccess();
        return;
      }

      const payload = {
        customerId: data.customerId,
        businessId: data.businessId,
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
      } else {
        const res: any = await invoicesApi.create(payload);
        resultId = res.invoiceId;
      }

      updateToast(toastId, {
        variant: "success",
        title: invoiceId ? "Changes saved" : "Draft saved",
        message: "Review it, then issue it.",
        duration: 3500,
        persist: false,
      });
      // Saving lands on the invoice itself, where it can be issued, sent or
      // downloaded. It used to drop back to the dashboard with only a toast.
      if (resultId) onView(resultId);
      else onSuccess();
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Unable to save the invoice.";
      updateToast(toastId, {
        variant: "error",
        title: "Save failed",
        message: reason,
        duration: 4000,
        persist: false,
      });
      await showAlert({
        title: "Save failed",
        message: reason,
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

  // Never show a blank editor for an invoice that failed to load: saving it
  // would replace the real contents.
  if (invoiceId && loadError) {
    return (
      <div className="page page-padded page-content">
        <Notice
          tone="error"
          title="This invoice could not be opened"
          action={<button type="button" className="secondaryButton" onClick={() => { setInitialLoading(true); void loadData(); }}>Retry</button>}
        >
          {loadError}
        </Notice>
      </div>
    );
  }

  if (invoiceId && editingStatus !== "draft") {
    return (
      <div className="page page-padded page-content">
        <EmptyState
          icon="ticket"
          title="This invoice has been issued"
          body="An issued invoice cannot be edited. Open it and choose Revise to void it and start a corrected draft."
          action={<button className="primaryButton" onClick={() => onView(invoiceId)}>Open invoice</button>}
        />
      </div>
    );
  }

  const templateName = resolveTemplate(allValues.template).name;
  const [dueWhole, dueCents] = splitMoney(formatMoney(totals.totalCents, selectedCurrency));
  const money = (cents: number) => formatMoney(cents, selectedCurrency);
  const filledLines = (lineItems ?? []).map((item, index) => ({ description: (item.description ?? "").trim(), cents: totals.lineCents[index] ?? 0 })).filter(line => line.description || line.cents > 0);
  const hasErrors = Object.keys(errors).length > 0;
  const partiesUnavailable = !invoiceId && loadError;
  const title = invoiceId ? `Invoice ${allValues.invoiceNumber || ""}`.trim() : isRecurring ? "New recurring invoice" : "New invoice";

  return (
    <div className="page page-padded inv-page">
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

      <nav className="inv-breadcrumb" aria-label="Breadcrumb">
        <button type="button" onClick={() => void handleLeave()}>Invoices</button>
        <ChevronRight aria-hidden="true" size={14} />
        <span aria-current="page">{invoiceId ? allValues.invoiceNumber || "Draft" : "New"}</span>
      </nav>

      <header className="inv-header">
        <div className="inv-title-row">
          <h1 className="inv-title">{title}</h1>
          <span className="inv-chip">Draft</span>
        </div>
        <div className="inv-header-actions" aria-label="Invoice actions">
          <button type="button" className="inv-quiet-button" onClick={() => setPreviewOpen(true)}>
            <Eye aria-hidden="true" size={16} />
            Preview invoice
          </button>
          <button type="button" className="inv-quiet-button" onClick={() => void handleDownloadPDF()}>
            <Download aria-hidden="true" size={16} />
            Download PDF
          </button>
          {(onOpenAssistant || invoiceId) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="inv-quiet-button inv-quiet-button--icon" aria-label="More invoice actions">
                  <MoreVertical aria-hidden="true" size={16} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
                {onOpenAssistant && (
                  <DropdownMenuItem className="invoice-action-menu-item" onSelect={onOpenAssistant}>
                    <Sparkles aria-hidden="true" />
                    Ask Scaly
                  </DropdownMenuItem>
                )}
                {invoiceId && (
                  <>
                    {onOpenAssistant && <DropdownMenuSeparator />}
                    <DropdownMenuItem className="invoice-action-menu-item invoice-action-menu-danger" onSelect={() => void handleDelete()}>
                      <Trash2 aria-hidden="true" />
                      Delete invoice
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      {partiesUnavailable && (
        <Notice tone="error" title="Your customers and businesses could not be loaded" action={<button type="button" className="secondaryButton" onClick={() => void loadData()}>Retry</button>}>
          {loadError}
        </Notice>
      )}

      <div className="inv-layout">
        {/* The invoice itself: one sheet, read top to bottom in the order the
            document is put together. */}
        <form
          id="invoice-form"
          className="inv-sheet"
          // Validation is the schema's, shown beside each field. The browser's
          // own bubbles would otherwise block a save without saying why.
          noValidate
          onSubmit={handleSubmit(onSubmit, invalid => {
            if (invalid.businessId || invalid.customerId) setPartiesOpen(true);
          })}
        >
          <div className="inv-sheet-bar">
            <div className="inv-party">
              <Building2 aria-hidden="true" size={18} />
              <strong className={selectedCustomer ? undefined : "is-empty"}>{selectedCustomer?.name ?? "Choose who to bill"}</strong>
              {selectedCustomer?.billingAddress && <span>{selectedCustomer.billingAddress.split("\n")[0]}</span>}
              {(errors.customerId || errors.businessId) && <span className="inv-party-error">Required</span>}
            </div>
            <button
              type="button"
              className="inv-disclosure"
              aria-expanded={partiesOpen}
              aria-controls="invoice-parties"
              onClick={() => setPartiesOpen(open => !open)}
            >
              Parties and billing details
              <ChevronDown aria-hidden="true" size={16} />
            </button>
          </div>

          {/* Kept mounted while collapsed so both selects stay registered. */}
          <div id="invoice-parties" className="inv-section inv-parties" hidden={!partiesOpen}>
            <div className="inv-field">
              <div className="inv-field-head">
                <span className="inv-field-label">From</span>
                <button type="button" className="inv-link" onClick={() => setShowBusinessModal(true)}>New business</button>
              </div>
              <InvoicePartySelect {...businessField.field} onValueChange={businessField.field.onChange} label="Business" placeholder="Select a business…" options={businesses} error={errors.businessId?.message} />
              {errors.businessId && <span id="businessId-error" className="field-error">{errors.businessId.message}</span>}
              {businesses.length === 0 && <span className="inv-help">No business yet. Add one to invoice as.</span>}
              {selectedBusiness && (selectedBusiness.address || selectedBusiness.email) && (
                <p className="inv-party-detail">{[selectedBusiness.address, selectedBusiness.email].filter(Boolean).join("\n")}</p>
              )}
            </div>
            <div className="inv-field">
              <div className="inv-field-head">
                <span className="inv-field-label">Bill to</span>
                <button type="button" className="inv-link" onClick={() => setShowAddCustomerModal(true)}>New customer</button>
              </div>
              <InvoicePartySelect {...customerField.field} onValueChange={customerField.field.onChange} label="Customer" placeholder="Select a customer…" options={customers} error={errors.customerId?.message} />
              {errors.customerId && <span id="customerId-error" className="field-error">{errors.customerId.message}</span>}
              {selectedCustomer && (selectedCustomer.billingAddress || selectedCustomer.email) && (
                <p className="inv-party-detail">{[selectedCustomer.billingAddress, selectedCustomer.email].filter(Boolean).join("\n")}</p>
              )}
            </div>
          </div>

          <section className="inv-section" aria-labelledby="inv-items-label">
            <div className="inv-section-head">
              <h2 id="inv-items-label" className="inv-label">Line items</h2>
              <button type="button" className="inv-quiet-button inv-quiet-button--small" onClick={() => append({ description: "", quantity: 1, unitPrice: 0 })}>
                <Plus aria-hidden="true" size={15} />
                Add item
              </button>
            </div>

            <div className="inv-items-head" aria-hidden="true">
              <span>Item</span>
              <span className="is-num">Unit price</span>
              <span className="is-num">Qty</span>
              <span className="is-num">Line total</span>
              <span />
            </div>

            {fields.map((field, index) => {
              const lineError = errors.lineItems?.[index];
              const message = lineError?.description?.message || lineError?.quantity?.message || lineError?.unitPrice?.message;
              return (
                <div key={field.id} className="inv-item-row">
                  <div className="inv-item-cell inv-item-cell--description">
                    <label className="inv-item-label" htmlFor={`line-item-${field.id}-description`}>Item</label>
                    <input
                      id={`line-item-${field.id}-description`}
                      {...register(`lineItems.${index}.description`)}
                      placeholder="What you are billing for"
                      className="inv-input"
                      aria-invalid={lineError?.description ? true : undefined}
                    />
                  </div>
                  <div className="inv-item-cell">
                    <label className="inv-item-label" htmlFor={`line-item-${field.id}-price`}>Unit price</label>
                    <input
                      id={`line-item-${field.id}-price`}
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      {...register(`lineItems.${index}.unitPrice`, { valueAsNumber: true })}
                      className="inv-input is-num"
                      aria-invalid={lineError?.unitPrice ? true : undefined}
                    />
                  </div>
                  <div className="inv-item-cell">
                    <label className="inv-item-label" htmlFor={`line-item-${field.id}-quantity`}>Qty</label>
                    <input
                      id={`line-item-${field.id}-quantity`}
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      {...register(`lineItems.${index}.quantity`, { valueAsNumber: true })}
                      className="inv-input is-num"
                      aria-invalid={lineError?.quantity ? true : undefined}
                    />
                  </div>
                  <div className="inv-item-cell inv-item-total">
                    <span className="inv-item-label">Line total</span>
                    <output>{symbol}{formatAmount(totals.lineCents[index] ?? 0)}</output>
                  </div>
                  <button
                    type="button"
                    className="inv-link inv-item-remove"
                    aria-label={`Remove item ${index + 1}`}
                    onClick={() => remove(index)}
                    disabled={fields.length === 1}
                  >
                    Remove
                  </button>
                  {message && <span className="field-error inv-item-error">{message}</span>}
                </div>
              );
            })}
          </section>

          <section className="inv-section" aria-labelledby="inv-settings-label">
            <h2 id="inv-settings-label" className="inv-label">Invoice settings</h2>
            <div className="inv-settings">
              {!isRecurring && (
                <>
                  <div className="inv-field">
                    <label className="inv-field-label" htmlFor="invoice-issue-date">Invoice date</label>
                    <input id="invoice-issue-date" type="date" {...register("issueDate")} className="inv-input" />
                    {errors.issueDate && <span className="field-error">{errors.issueDate.message}</span>}
                  </div>
                  <div className="inv-field">
                    <label className="inv-field-label" htmlFor="invoice-terms">Payment terms</label>
                    <select id="invoice-terms" className="inv-input" value={term} onChange={event => setTerm(event.target.value)}>
                      {DUE_TERMS.map(option => <option key={option.days} value={String(option.days)}>{option.label}</option>)}
                      <option value="custom">Custom date</option>
                    </select>
                  </div>
                </>
              )}
              <div className="inv-field">
                <label className="inv-field-label" htmlFor={taxMode === "percent" ? "invoice-tax-rate" : "invoice-tax"}>Tax</label>
                <div className="inv-input-group">
                  {taxMode === "percent" ? (
                    <input key="tax-rate" id="invoice-tax-rate" className="inv-input is-num" type="number" min="0" max="100" step="any" inputMode="decimal" placeholder="0" value={taxRate} onChange={event => setTaxRate(event.target.value)} />
                  ) : (
                    <input key="tax-amount" id="invoice-tax" className="inv-input is-num" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" {...register("tax", { setValueAs: value => (value === "" || value == null ? 0 : Number(value)) })} />
                  )}
                  <select
                    className="inv-input-unit"
                    aria-label="Tax entered as"
                    value={taxMode}
                    onChange={event => {
                      const next = event.target.value as "percent" | "amount";
                      // Carry the figure across: the same tax, shown the other way.
                      if (next === "percent") setTaxRate(String(inferTaxRate(totals.subtotalCents, totals.taxCents) ?? ""));
                      setTaxMode(next);
                    }}
                  >
                    <option value="percent">%</option>
                    <option value="amount">{selectedCurrency}</option>
                  </select>
                </div>
                {errors.tax && <span className="field-error">{errors.tax.message}</span>}
              </div>
              <div className="inv-field">
                <label className="inv-field-label" htmlFor="invoice-discount">Discount</label>
                {showDiscount ? (
                  <div className="inv-input-group">
                    <input id="invoice-discount" className="inv-input is-num" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" {...register("discount", { setValueAs: value => (value === "" || value == null ? 0 : Number(value)) })} />
                    <button type="button" className="inv-input-unit inv-input-unit--button" onClick={() => { setValue("discount", 0, { shouldDirty: true }); setShowDiscount(false); }}>Remove</button>
                  </div>
                ) : (
                  <button type="button" className="inv-quiet-button" onClick={() => setShowDiscount(true)}>
                    <Plus aria-hidden="true" size={15} />
                    Add discount
                  </button>
                )}
                {errors.discount && <span className="field-error">{errors.discount.message}</span>}
              </div>
            </div>

            {!isRecurring && (
              <p className="inv-due-line">
                <span>Due date</span>
                {term === "custom" ? (
                  <input type="date" {...register("dueDate")} className="inv-input inv-input--inline" aria-label="Due date" aria-invalid={errors.dueDate ? true : undefined} />
                ) : (
                  <>
                    <strong>{formatDate(dueDate) || "Not set"}</strong>
                    <button type="button" className="inv-link" onClick={() => setTerm("custom")}>Edit</button>
                  </>
                )}
                {errors.dueDate && <span className="field-error">{errors.dueDate.message}</span>}
              </p>
            )}
            {totals.totalCents < 0 && <p className="field-error" role="status">{ADJUSTMENTS_HINT}</p>}

            <div className="inv-settings inv-settings--secondary">
              {!isRecurring && (
                <div className="inv-field">
                  <label className="inv-field-label" htmlFor="invoice-number">Invoice number</label>
                  <input id="invoice-number" {...register("invoiceNumber")} className="inv-input" placeholder={invoiceId ? "" : "Assigned on save"} />
                  {errors.invoiceNumber && <span className="field-error">{errors.invoiceNumber.message}</span>}
                </div>
              )}
              <div className="inv-field">
                <label className="inv-field-label" htmlFor="invoice-currency">Currency</label>
                <select id="invoice-currency" {...register("currency")} className="inv-input">
                  {CURRENCIES.map(c => (
                    <option key={c.code} value={c.code}>{c.code}, {c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {!invoiceId && (
            <section className="inv-section" aria-labelledby="inv-schedule-label">
              <h2 id="inv-schedule-label" className="inv-label">Schedule</h2>
              <div className="inv-option-row">
                <label className="inv-check" htmlFor="isRecurring">
                  <input type="checkbox" id="isRecurring" checked={isRecurring} onChange={(e) => {
                    setIsRecurring(e.target.checked);
                    // The date fields are hidden while repeating, so an invalid
                    // hand-set due date could block saving with nothing to fix.
                    if (e.target.checked && dueDate && issueDate && dueDate < issueDate) setTerm("30");
                  }} />
                  Repeat this invoice
                </label>
                {isRecurring ? (
                  <select aria-label="Repeats" value={recurringInterval} onChange={(e) => setRecurringInterval(e.target.value)} className="inv-input inv-input--inline">
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Every 3 months</option>
                    <option value="biannually">Every 6 months</option>
                    <option value="yearly">Yearly</option>
                  </select>
                ) : (
                  <span className="inv-help">One-off invoice</span>
                )}
              </div>
              {isRecurring && <p className="inv-help">The first invoice is created today as a draft, then one each period. Each gets its own number and dates.</p>}
            </section>
          )}

          <section className="inv-section" aria-labelledby="inv-message-label">
            <h2 id="inv-message-label" className="inv-label">Message and options</h2>
            <div className="inv-option">
              <button type="button" className="inv-option-toggle" aria-expanded={noteOpen} aria-controls="invoice-note-panel" onClick={() => setNoteOpen(open => !open)}>
                <span className="inv-option-title">Note to customer</span>
                {!noteOpen && <span className="inv-option-preview">{(allValues.note ?? "").trim() || "None added"}</span>}
                <ChevronDown aria-hidden="true" size={16} />
              </button>
              {noteOpen && (
                <div id="invoice-note-panel">
                  <textarea
                    id="invoice-note"
                    aria-label="Note to customer"
                    {...register("note")}
                    rows={3}
                    placeholder="Payment terms, bank details, a thank-you…"
                    className="inv-input"
                  />
                </div>
              )}
            </div>
            <div className="inv-option inv-option--row">
              <span className="inv-option-title">Template</span>
              <span className="inv-option-preview">{templateName}</span>
              <button type="button" className="inv-link" onClick={() => setPreviewOpen(true)}>{templateLocked ? "View" : "Change"}</button>
            </div>
          </section>
        </form>

        {/* The running total and the one action, always beside the sheet. */}
        <aside className="inv-rail" aria-label="Invoice summary">
          <div className="inv-rail-head">
            <h2 className="inv-label">Invoice summary</h2>
            <span>Amounts in {selectedCurrency}</span>
          </div>

          <dl className="inv-rows">
            {filledLines.length === 0 && <div><dt className="is-empty">No items yet</dt><dd>{money(0)}</dd></div>}
            {filledLines.slice(0, 4).map((line, index) => (
              <div key={index}><dt>{line.description || "Untitled item"}</dt><dd>{money(line.cents)}</dd></div>
            ))}
            {filledLines.length > 4 && (
              <div><dt>{filledLines.length - 4} more {filledLines.length - 4 === 1 ? "item" : "items"}</dt><dd>{money(filledLines.slice(4).reduce((sum, line) => sum + line.cents, 0))}</dd></div>
            )}
          </dl>
          <dl className="inv-rows">
            <div><dt>Subtotal</dt><dd>{money(totals.subtotalCents)}</dd></div>
            {totals.taxCents > 0 && (
              <div>
                <dt>
                  Tax{taxMode === "percent" && Number(taxRate) > 0 ? ` (${Number(taxRate)}%)` : ""}
                  {taxMode === "percent" && <small>Applied to {money(totals.subtotalCents)}</small>}
                </dt>
                <dd>{money(totals.taxCents)}</dd>
              </div>
            )}
            {totals.discountCents > 0 && <div><dt>Discount</dt><dd>−{money(totals.discountCents)}</dd></div>}
          </dl>

          <div className="inv-due">
            <span className="inv-due-label">{isRecurring ? "Each invoice" : "Amount due"}</span>
            <div className="inv-due-figure">{dueWhole}<span>{dueCents}</span></div>
            <span className="inv-due-note">{invoiceId ? "Draft, not issued yet" : "Not saved yet"}</span>
          </div>

          <dl className="inv-rows">
            {isRecurring ? (
              <>
                <div><dt>Repeats</dt><dd>{({ weekly: "Weekly", monthly: "Monthly", quarterly: "Every 3 months", biannually: "Every 6 months", yearly: "Yearly" } as Record<string, string>)[recurringInterval]}</dd></div>
                <div><dt>First invoice</dt><dd>Today</dd></div>
              </>
            ) : (
              <>
                <div><dt>Invoice date</dt><dd>{formatDate(issueDate) || "Not set"}</dd></div>
                <div><dt>Due date</dt><dd>{formatDate(dueDate) || "Not set"}</dd></div>
                <div><dt>Payment terms</dt><dd>{termLabel(issueDate, dueDate)}</dd></div>
              </>
            )}
          </dl>

          <div className="inv-billto">
            <h2 className="inv-label">Bill to</h2>
            {selectedCustomer ? (
              <>
                <strong>{selectedCustomer.name}</strong>
                {selectedCustomer.email && <span>{selectedCustomer.email}</span>}
              </>
            ) : (
              <button type="button" className="inv-link" onClick={() => setPartiesOpen(true)}>Choose a customer</button>
            )}
            {selectedBusiness?.name && <span className="inv-billto-from">From {selectedBusiness.name}</span>}
          </div>

          <button type="submit" form="invoice-form" className="inv-cta" disabled={loading}>
            {loading ? "Saving…" : invoiceId ? "Save changes" : isRecurring ? "Create schedule" : "Save draft"}
          </button>
          <p className="inv-cta-note" role={hasErrors ? "alert" : undefined}>
            {hasErrors ? "Some details need attention before this can be saved." : "Saving opens the invoice, where you can issue or download it."}
          </p>
        </aside>
      </div>

      {/* The customer's copy, in the chosen template. Picking a different
          template here changes the invoice. */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="inv-preview-dialog">
          <DialogTitle className="inv-preview-title">Preview invoice</DialogTitle>
          <DialogDescription className="inv-help">This is what your customer receives. Choose the template it is printed in.</DialogDescription>
          <TemplatePicker
            value={allValues.template}
            onChange={(id) => setValue("template", id, { shouldDirty: true })}
            disabled={templateLocked}
            disabledHint="Template is locked once an invoice is issued"
          />
          <div className="inv-preview-frame">
            <InvoicePreview
              data={{ ...allValues, ...previewTotals }}
              customer={selectedCustomer}
              business={selectedBusiness}
              currencySymbol={symbol}
              template={allValues.template}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
