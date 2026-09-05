import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";
import { INVOICE_TEMPLATE_IDS } from "../../../../convex/lib/invoiceTemplate";

const router = Router();

router.post("/:id/revise", async (req: UserRequest, res, next) => {
  try { res.json(await req.convex!.mutation(api.invoices.revise, { invoiceId: req.params.id as any })); }
  catch (error) { next(error); }
});

/**
 * Presentation for every status the schema allows — explicitly, with no
 * fallthrough.
 *
 * Both of these functions used to end in a bare `return "Due"`, and `draft` fell
 * into it. That put a "Due" pill on every draft invoice in the UI while the KPI
 * queries excluded drafts from `outstandingStatuses`, so the same invoices were
 * shown as due and reported as zero outstanding at the same time.
 */
const STATUS_PRESENTATION: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "draft" },
  sent: { label: "Sent", className: "sent" },
  overdue: { label: "Overdue", className: "overdue" },
  paid: { label: "Paid", className: "paid" },
  void: { label: "Void", className: "cancelled" },
  // Legacy values, retained only so historical rows render sensibly if any
  // survive. migrations.ts:collapseInvoiceStatuses remaps them to `sent`.
  due: { label: "Sent", className: "sent" },
  unpaid: { label: "Sent", className: "sent" },
};

// An unrecognised status is a bug, not a due invoice — surface it rather than
// disguising it.
const UNKNOWN_STATUS = { label: "Unknown", className: "draft" };

const getStatusLabel = (status?: string) =>
  (status ? STATUS_PRESENTATION[status] : undefined)?.label ?? UNKNOWN_STATUS.label;

const getStatusClass = (status?: string) =>
  (status ? STATUS_PRESENTATION[status] : undefined)?.className ??
  UNKNOWN_STATUS.className;

const withStatusMeta = (invoice: any) => ({
  ...invoice,
  statusLabel: getStatusLabel(invoice.status),
  statusClass: getStatusClass(invoice.status),
});

const createInvoiceSchema = z.object({
  customerId: z.string(),
  // Which of the user's businesses the invoice is FROM. Omitted falls back to
  // the account default, resolved server-side in convex/businesses.ts.
  businessId: z.string().optional(),
  // Omit to have the server allocate the next number in the user's sequence.
  invoiceNumber: z.string().min(1).optional(),
  issueDate: z.string().optional(),
  dueDate: z.string().optional(),
  currency: z.string().default("USD"),
  lineItems: z.array(z.object({
    description: z.string(),
    quantity: z.number().positive(),
    unitPriceCents: z.number().int().nonnegative(),
  })),
  taxCents: z.number().int().nonnegative().optional(),
  discountCents: z.number().int().nonnegative().optional(),
  note: z.string().optional(),
  template: z.enum(INVOICE_TEMPLATE_IDS).optional(),
});

// List invoices
router.get("/", async (req: UserRequest, res, next) => {
  try {
    const { status, customerId } = req.query;
    
    const invoices = await req.convex!.query(api.invoices.list, {
      status: status as any,
      customerId: customerId as any,
    });
    
    res.json({ invoices: invoices.map(withStatusMeta) });
  } catch (error) {
    next(error);
  }
});

router.get("/history", async (req: UserRequest, res, next) => {
  try {
    const { status, customerId, cursor, limit } = req.query;
    const parsedLimit = limit ? Number(limit) : undefined;
    const rawCursor = typeof cursor === "string" ? cursor : undefined;
    const sanitizedCursor = rawCursor && rawCursor !== "undefined" && rawCursor !== "null" ? rawCursor : undefined;

    const result = await req.convex!.query(api.invoices.listPaged, {
      status: status as any,
      customerId: customerId as any,
      cursor: sanitizedCursor,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });

    res.json({
      ...result,
      invoices: (result.invoices || []).map(withStatusMeta),
    });
  } catch (error) {
    next(error);
  }
});

// One row per client for the grouped history view, totalled over every invoice
// rather than the page on screen. Registered before /:id on purpose.
router.get("/history/customers", async (req: UserRequest, res, next) => {
  try {
    res.json(await req.convex!.query(api.invoices.listCustomerTotals, {}));
  } catch (error) {
    next(error);
  }
});

// Inbox: invoices other businesses sent to me. Registered before /:id on purpose.
router.get("/inbox", async (req: UserRequest, res, next) => {
  try {
    const { cursor, limit } = req.query;
    const parsedLimit = limit ? Number(limit) : undefined;
    const rawCursor = typeof cursor === "string" ? cursor : undefined;
    const sanitizedCursor = rawCursor && rawCursor !== "undefined" && rawCursor !== "null" ? rawCursor : undefined;
    const result = await req.convex!.query(api.invoices.listReceived, {
      cursor: sanitizedCursor,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });
    res.json({ ...result, invoices: (result.invoices || []).map(withStatusMeta) });
  } catch (error) {
    next(error);
  }
});

router.get("/inbox/count", async (req: UserRequest, res, next) => {
  try {
    res.json(await req.convex!.query(api.invoices.receivedUnpaidCount, {}));
  } catch (error) {
    next(error);
  }
});

router.get("/inbox/:id", async (req: UserRequest, res, next) => {
  try {
    const invoice = await req.convex!.query(api.invoices.getReceived, { invoiceId: req.params.id as any });
    if (!invoice) throw new ApiError(404, "Invoice not found");
    res.json({ invoice: withStatusMeta(invoice) });
  } catch (error) {
    next(error);
  }
});

router.post("/inbox/:id/paid", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.invoices.markPaidByRecipient, { invoiceId: req.params.id as any });
    res.json({ message: "Invoice marked paid" });
  } catch (error) {
    next(error);
  }
});

// Get invoice by ID
router.get("/:id", async (req: UserRequest, res, next) => {
  try {
    const invoice = await req.convex!.query(api.invoices.get, {
      invoiceId: req.params.id as any,
    });
    
    if (!invoice) {
      throw new ApiError(404, "Invoice not found");
    }
    
    res.json({ invoice: withStatusMeta(invoice) });
  } catch (error) {
    next(error);
  }
});

// Create invoice
router.post("/", async (req: UserRequest, res, next) => {
  try {
    const data = createInvoiceSchema.parse(req.body);
    
    const invoiceId = await req.convex!.mutation(api.invoices.create, {
      ...data,
      customerId: data.customerId as any,
      businessId: data.businessId as any,
    });
    
    res.status(201).json({ invoiceId, message: "Invoice created successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

// Update invoice
router.put("/:id", async (req: UserRequest, res, next) => {
  try {
    // An existing invoice always has a number, and editing must not blank it.
    const data = createInvoiceSchema
      .extend({ invoiceNumber: z.string().min(1) })
      .parse(req.body);
    
    await req.convex!.mutation(api.invoices.update, {
      invoiceId: req.params.id as any,
      ...data,
      customerId: data.customerId as any,
      businessId: data.businessId as any,
    });
    
    res.json({ message: "Invoice updated successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

// Update invoice status
router.patch("/:id/status", async (req: UserRequest, res, next) => {
  try {
    const { status } = z.object({
      status: z.enum(["draft", "sent", "overdue", "paid", "void"])
    }).parse(req.body);
    
    await req.convex!.mutation(api.invoices.updateStatus, {
      invoiceId: req.params.id as any,
      status,
    });
    
    res.json({ message: "Invoice status updated successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

// Deliver to the connected business behind this invoice's customer.
router.post("/:id/send", async (req: UserRequest, res, next) => {
  try {
    const result = await req.convex!.mutation(api.invoices.send, { invoiceId: req.params.id as any });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

// Delete invoice
router.delete("/:id", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.invoices.remove, {
      invoiceId: req.params.id as any,
    });
    
    res.json({ message: "Invoice deleted successfully" });
  } catch (error) {
    next(error);
  }
});

export { router as invoicesRouter };
