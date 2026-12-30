import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { invoiceTemplateValidator } from "./lib/invoiceTemplate";

export default defineSchema({
  users: defineTable({
    name: v.string(),
    email: v.string(),
    clerkUserId: v.string(),
    deletedAt: v.optional(v.string()),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    profileUpdatedAt: v.optional(v.number()),
    defaultCurrency: v.optional(v.string()),
    dashboardLayout: v.optional(v.array(v.string())),
    theme: v.optional(v.string()),
    // The From block used to live here as six columns, allowing exactly one
    // sender per account. migrations.ts:migrateEmbeddedBusinesses moved it into
    // the `businesses` table and dropEmbeddedBusinessColumns cleared the rows.
    // Which business new invoices default to. A pointer rather than an
    // `isDefault` flag on businesses: Convex has no partial unique index, so a
    // flag can drift to multiple-true. One field can only name one row.
    defaultBusinessId: v.optional(v.id("businesses")),
    // Pre-selects the template picker on new invoices. Absent means classic.
    defaultInvoiceTemplate: v.optional(invoiceTemplateValidator),
    // Set when the user chose "Skip for now" on the onboarding customer step,
    // so the wizard stops asking. Never set for the business step: an account
    // without a sender cannot invoice at all.
    onboardingCustomerSkipped: v.optional(v.boolean()),
  }).index("by_clerk_id", ["clerkUserId"]),

  mcpKeys: defineTable({
    userId: v.id("users"),
    digest: v.string(),
  }).index("by_user", ["userId"]).index("by_digest", ["digest"]),

  // The senders you invoice AS. Mirrors `customers` (who you invoice TO).
  businesses: defineTable({
    userId: v.id("users"),
    name: v.string(),
    address: v.optional(v.string()),
    billingAddress: v.optional(v.string()),
    shippingAddress: v.optional(v.string()),
    shippingSameAsBilling: v.optional(v.boolean()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    taxId: v.optional(v.string()),
    message: v.optional(v.string()),
    // Archived rather than deleted: past invoices reference the row, and
    // financial records should not lose their issuer.
    archived: v.optional(v.boolean()),
    // Secret another Scaly user enters to connect to this business. Stored
    // normalised (SCLXXXXXXXX) so the index lookup is exact; formatted for
    // display. Optional only until migrations:backfillConnectCodes has run.
    connectCode: v.optional(v.string()),
    connectCodeRotatedAt: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_connect_code", ["connectCode"]),

  // One row per connected pair of businesses. "a" entered the code, "b" owns it.
  connections: defineTable({
    businessAId: v.id("businesses"),
    businessBId: v.id("businesses"),
    userAId: v.id("users"),
    userBId: v.id("users"),
    // The customer row each side received, describing the other business.
    customerForAId: v.id("customers"),
    customerForBId: v.id("customers"),
    status: v.union(v.literal("active"), v.literal("revoked")),
    revokedByUserId: v.optional(v.id("users")),
    revokedAt: v.optional(v.string()),
  })
    .index("by_user_a", ["userAId"])
    .index("by_user_b", ["userBId"])
    .index("by_business_pair", ["businessAId", "businessBId"]),

  customers: defineTable({
    userId: v.id("users"),
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    billingAddress: v.optional(v.string()),
    shippingAddress: v.optional(v.string()),
    taxId: v.optional(v.string()), // This can serve as GST/VAT ID
    gstNumber: v.optional(v.string()), // Explicit GST number if needed separate from taxId, but let's use taxId or add both? User asked for GST. Let's add gstNumber to be explicit.
    paymentTermsDays: v.optional(v.number()),
    currency: v.optional(v.string()),
    // Whether each address prints on the invoice. Optional and treated as true
    // when absent, so existing customers keep showing both.
    showBillingAddress: v.optional(v.boolean()),
    showShippingAddress: v.optional(v.boolean()),
    // Free-text extra details printed under this customer's Bill To block.
    message: v.optional(v.string()),
    // Set when this customer is another Scaly business reached via a
    // connection. The row is still an ordinary customer for invoicing.
    linkedBusinessId: v.optional(v.id("businesses")),
    connectionId: v.optional(v.id("connections")),
  })
    .index("by_user", ["userId"])
    .index("by_user_name", ["userId", "name"])
    .searchIndex("search_all", {
      searchField: "name",
      filterFields: ["userId"],
    }),

  invoices: defineTable({
    userId: v.id("users"),
    customerId: v.id("customers"),
    // Snapshot fields
    customerName: v.optional(v.string()),
    customerEmail: v.optional(v.string()),
    customerPhone: v.optional(v.string()),
    customerAddress: v.optional(v.string()), // Billing Address
    shippingAddress: v.optional(v.string()),
    customerTaxId: v.optional(v.string()),
    customerGst: v.optional(v.string()),
    // Snapshotted with the addresses, so reprinting an old invoice keeps the
    // visibility it was issued with even if the customer's toggles change.
    showBillingAddress: v.optional(v.boolean()),
    showShippingAddress: v.optional(v.boolean()),
    customerMessage: v.optional(v.string()),

    // Sender snapshot — the "From" block as it was when the invoice was issued.
    // Frozen once the invoice leaves draft (see invoices.update), because an
    // issued invoice is a record, not a live view of the current profile.
    businessId: v.optional(v.id("businesses")),
    fromName: v.optional(v.string()),
    fromAddress: v.optional(v.string()),
    fromEmail: v.optional(v.string()),
    fromPhone: v.optional(v.string()),
    fromTaxId: v.optional(v.string()),
    fromMessage: v.optional(v.string()),

    invoiceNumber: v.string(),
    issueDate: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    currency: v.string(),
    subtotalCents: v.number(),
    taxCents: v.number(),
    discountCents: v.number(),
    totalCents: v.number(),
    // Store USD equivalent for reporting
    totalCentsUSD: v.optional(v.number()),
    reportingCurrency: v.optional(v.string()),
    reportingAmountCents: v.optional(v.number()),
    reportingRate: v.optional(v.number()),
    revisedFromId: v.optional(v.id("invoices")),
    revisedToId: v.optional(v.id("invoices")),
    // Five states, down from seven. `due` and `sent` meant the same thing and
    // `unpaid` overlapped `overdue`, which is why reads previously needed an
    // alias table and why status filtering was subtly wrong.
    //   draft   -> created, not issued
    //   sent    -> issued, awaiting payment
    //   overdue -> issued, past its due date, unpaid
    //   paid    -> settled
    //   void    -> cancelled, retained for the audit trail
    // migrations.ts:collapseInvoiceStatuses remaps legacy due/unpaid rows. If a
    // deploy is rejected for schema mismatch, that migration has not been run.
    status: v.union(
      v.literal("draft"),
      v.literal("sent"),
      v.literal("overdue"),
      v.literal("paid"),
      v.literal("void")
    ),
    note: v.optional(v.string()),
    // Which of the seven looks this invoice renders in. Absent means classic, so
    // rows saved before templates existed need no migration. Frozen once the
    // invoice leaves draft (see invoices.update), like the sender snapshot.
    template: v.optional(invoiceTemplateValidator),
    // Delivery stamp. Set by invoices.send; grants the recipient read access
    // (listReceived/getReceived) and one write (markPaidByRecipient).
    sentToUserId: v.optional(v.id("users")),
    sentToBusinessId: v.optional(v.id("businesses")),
    sentViaConnectionId: v.optional(v.id("connections")),
    sentAt: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_user_invoiceNumber", ["userId", "invoiceNumber"])
    // Drives the daily overdue sweep (invoices.markOverdue) without scanning
    // every user's invoices.
    .index("by_status_dueDate", ["status", "dueDate"])
    // Bounds the dashboard aggregates: receivables read only the unpaid
    // statuses, and month-over-month trends read only the months they need,
    // rather than collecting every invoice the user has ever had.
    .index("by_user_status", ["userId", "status"])
    .index("by_user_issueDate", ["userId", "issueDate"])
    // The receiver's Inbox, newest first. The status index below orders by
    // status before age, so paging through it put old invoices ahead of new ones.
    .index("by_sent_to_user", ["sentToUserId"])
    // Drives the receiver's unpaid count without scanning.
    .index("by_sent_to_user_status", ["sentToUserId", "status"]),

  invoiceLineItems: defineTable({
    invoiceId: v.id("invoices"),
    description: v.string(),
    quantity: v.number(),
    unitPriceCents: v.number(),
    amountCents: v.number(),
  }).index("by_invoice", ["invoiceId"]),

  payments: defineTable({
    userId: v.id("users"),
    payerId: v.optional(v.id("users")),
    invoiceId: v.id("invoices"),
    amountCents: v.number(),
    paidAt: v.string(),
    method: v.optional(v.string()),
    reference: v.optional(v.string()),
    withholdingCents: v.optional(v.number()),
    withholdingRate: v.optional(v.number()),
    withholdingBaseCents: v.optional(v.number()),
    currency: v.optional(v.string()),
    reportingCurrency: v.optional(v.string()),
    reportingAmountCents: v.optional(v.number()),
    reportingRate: v.optional(v.number()),
    payerReportingCurrency: v.optional(v.string()),
    payerReportingAmountCents: v.optional(v.number()),
    payerReportingRate: v.optional(v.number()),
    operationId: v.optional(v.string()),
    requestFingerprint: v.optional(v.string()),
  }).index("by_invoice", ["invoiceId"])
    .index("by_user_operation", ["userId", "operationId"])
    .index("by_user", ["userId"])
    // Revenue analytics only ever looks at a rolling window of months; this
    // keeps it from collecting every payment ever recorded.
    .index("by_user_paidAt", ["userId", "paidAt"])
    .index("by_payer_paidAt", ["payerId", "paidAt"]),

  paymentReports: defineTable({
    invoiceId: v.id("invoices"), userId: v.id("users"), reporterId: v.id("users"),
    amountCents: v.number(), withholdingCents: v.optional(v.number()),
    withholdingRate: v.optional(v.number()), withholdingBaseCents: v.optional(v.number()),
    paidAt: v.string(), method: v.optional(v.string()), reference: v.optional(v.string()),
    operationId: v.string(), requestFingerprint: v.string(),
    currency: v.optional(v.string()),
    reportingCurrency: v.optional(v.string()),
    reportingAmountCents: v.optional(v.number()),
    reportingRate: v.optional(v.number()),
    status: v.union(v.literal("pending"), v.literal("confirmed"), v.literal("rejected")),
    paymentId: v.optional(v.id("payments")),
  }).index("by_invoice", ["invoiceId"]).index("by_reporter_operation", ["reporterId", "operationId"])
    .index("by_reporter_status_paidAt", ["reporterId", "status", "paidAt"])
    // Drives the issuer's "payments reported to you" inbox section and badge.
    .index("by_user_status", ["userId", "status"]),
  invoiceEvents: defineTable({
    invoiceId: v.id("invoices"), userId: v.id("users"), actorId: v.optional(v.id("users")),
    kind: v.string(), detail: v.optional(v.string()), at: v.string(),
  }).index("by_invoice", ["invoiceId"]),
  invoiceOperations: defineTable({
    userId: v.id("users"), operationId: v.string(), fingerprint: v.string(), invoiceId: v.id("invoices"),
  }).index("by_user_operation", ["userId", "operationId"]),
  // Same role as invoiceOperations, for schedules confirmed from a chat draft. A
  // duplicated recurring schedule bills the customer twice every period, so the
  // confirm must be idempotent server-side rather than only debounced in the UI.
  recurringOperations: defineTable({
    userId: v.id("users"), operationId: v.string(), fingerprint: v.string(), recurringId: v.id("recurringInvoices"),
  }).index("by_user_operation", ["userId", "operationId"]),
  aiQuotas: defineTable({ userId: v.id("users"), windowStart: v.number(), count: v.number() }).index("by_user", ["userId"]),

  chatConversations: defineTable({
    userId: v.id("users"),
    conversationId: v.string(),
    title: v.string(),
    lastAt: v.number(),
    messageCount: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_conversation", ["userId", "conversationId"]),

  aiRuns: defineTable({
    userId: v.id("users"),
    kind: v.union(v.literal("invoice_draft"), v.literal("risk_score"), v.literal("reminder_tone"), v.literal("chat")),
    status: v.union(v.literal("pending"), v.literal("completed"), v.literal("failed")),
    model: v.string(),
    input: v.string(),
    output: v.optional(v.string()),
    tokenUsage: v.optional(v.number()),
    error: v.optional(v.string()),
    conversationId: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_user_conversation", ["userId", "conversationId"]),

  recurringInvoices: defineTable({
    userId: v.id("users"),
    customerId: v.id("customers"),
    // Pinned at schedule creation. Without this, changing your default sender
    // would retroactively change who every future occurrence comes from.
    businessId: v.optional(v.id("businesses")),
    // Pinned at schedule creation like businessId. Absent falls back to the
    // owner's defaultInvoiceTemplate at generation time, then classic.
    template: v.optional(invoiceTemplateValidator),
    currency: v.string(),
    taxCents: v.optional(v.number()),
    discountCents: v.optional(v.number()),
    anchorDay: v.optional(v.number()),
    lastError: v.optional(v.string()),
    lineItems: v.array(v.object({
      description: v.string(),
      quantity: v.number(),
      unitPriceCents: v.number(),
    })),
    note: v.optional(v.string()),

    interval: v.union(
      v.literal("weekly"),
      v.literal("monthly"), 
      v.literal("quarterly"), // 3 months
      v.literal("biannually"), // 6 months
      v.literal("yearly")
    ),
    nextRunDate: v.string(), // ISO YYYY-MM-DD
    lastRunDate: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("paused"), v.literal("cancelled")),
  })
  .index("by_user", ["userId"])
  .index("by_status_next_run", ["status", "nextRunDate"]),

  // Per-user invoice sequence. Invoice numbers were previously
  // `INV-${Math.random()*1000000}` generated in three separate places with no
  // uniqueness check — a ~50% chance of collision by the 118th invoice at the
  // form's 10,000-value range, and non-sequential numbering, which most tax
  // jurisdictions do not permit. Convex mutations are serializable, so
  // read-then-increment inside one mutation is atomic.
  invoiceCounters: defineTable({
    userId: v.id("users"),
    prefix: v.string(),
    lastNumber: v.number(),
  }).index("by_user", ["userId"]),

  rates: defineTable({
    currency: v.string(),
    rate: v.number(), // Exchange rate relative to USD (1 USD = rate CURRENCY)
    lastUpdated: v.string(),
  }).index("by_currency", ["currency"]),
});
