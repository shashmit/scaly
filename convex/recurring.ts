import { v } from "convex/values";
import { mutation, query, internalMutation } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { resolveBusiness, businessSnapshot } from "./businesses";
import { nextInvoiceNumber } from "./lib/invoiceNumber";
import { invoiceTemplateValidator, pickRecurringTemplate } from "./lib/invoiceTemplate";

// Helper to calculate next date using UTC to avoid timezone issues
function calculateNextDate(dateStr: string, interval: string): string {
  const date = new Date(dateStr);
  // Ensure we are working with the date components as provided in the string (YYYY-MM-DD)
  // treating them as UTC to avoid local timezone shifts.
  
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();

  const newDate = new Date(date);

  switch (interval) {
    case "weekly":
      newDate.setUTCDate(day + 7);
      break;
    case "monthly":
      newDate.setUTCMonth(month + 1);
      // Handle month overflow (e.g. Jan 31 -> Feb 28/29 instead of March 2/3)
      if (newDate.getUTCDate() !== day) {
        newDate.setUTCDate(0); // Set to last day of previous month
      }
      break;
    case "quarterly":
      newDate.setUTCMonth(month + 3);
      if (newDate.getUTCDate() !== day) {
        newDate.setUTCDate(0);
      }
      break;
    case "biannually":
      newDate.setUTCMonth(month + 6);
      if (newDate.getUTCDate() !== day) {
        newDate.setUTCDate(0);
      }
      break;
    case "yearly":
      newDate.setUTCFullYear(year + 1);
      // Handle leap year (Feb 29 -> Feb 28 in non-leap year)
      if (month === 1 && day === 29 && newDate.getUTCMonth() !== 1) {
          newDate.setUTCDate(0);
      }
      break;
  }
  
  return newDate.toISOString().split('T')[0];
}

export const create = mutation({
  args: {
    customerId: v.id("customers"),
    businessId: v.optional(v.id("businesses")),
    template: v.optional(invoiceTemplateValidator),
    currency: v.string(),
    lineItems: v.array(v.object({
      description: v.string(),
      quantity: v.number(),
      unitPriceCents: v.number(),
    })),
    note: v.optional(v.string()),
    interval: v.union(
      v.literal("weekly"),
      v.literal("monthly"),
      v.literal("quarterly"),
      v.literal("biannually"),
      v.literal("yearly")
    ),
    startDate: v.optional(v.string()), // YYYY-MM-DD, defaults to today
    generateFirstImmediately: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const today = new Date().toISOString().split('T')[0];
    const startDate = args.startDate || today;

    // Pinned now, not resolved per occurrence: otherwise changing the account
    // default would retroactively change who future invoices come from.
    const pinnedBusiness = await resolveBusiness(ctx.db, user, args.businessId);
    // Pinned now for the same reason as the business.
    const pinnedTemplate = pickRecurringTemplate(args.template, user.defaultInvoiceTemplate);

    const recurringId = await ctx.db.insert("recurringInvoices", {
      userId: user._id,
      customerId: args.customerId,
      businessId: pinnedBusiness._id,
      template: pinnedTemplate,
      currency: args.currency,
      lineItems: args.lineItems,
      note: args.note,
      interval: args.interval,
      nextRunDate: startDate,
      status: "active",
    });

    // Check if we should generate the first invoice immediately
    // If generateFirstImmediately is explicitly true, we do it.
    // Otherwise, we fallback to the date logic:
    // We compare the date strings directly.
    // We allow the start date to be up to 24 hours in the future (relative to server UTC time)
    // to accommodate users in timezones ahead of UTC (e.g. Australia, Japan, NZ).
    
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const shouldGenerateImmediately = args.generateFirstImmediately || startDate <= tomorrow;

    let invoiceId = null;

    if (shouldGenerateImmediately) {
      console.log(`Generating immediate invoice for recurring ${recurringId} (Start: ${startDate}, Cutoff: ${tomorrow})`);
      
      // 1. Get Customer Details
      const customer = await ctx.db.get(args.customerId);
      if (!customer) {
        throw new Error("Customer not found");
      }

      // 2. Generate Invoice Number
      // Next number in the user's sequence. Was a random value that could
      // collide with an existing invoice and was not sequential.
      const invoiceNumber = await nextInvoiceNumber(ctx.db, user._id);

      // 3. Calculate Totals
      let subtotalCents = 0;
      args.lineItems.forEach(item => {
        subtotalCents += item.quantity * item.unitPriceCents;
      });
      const taxCents = 0;
      const discountCents = 0;
      const totalCents = subtotalCents + taxCents - discountCents;

      // 4. Create Invoice
      invoiceId = await ctx.db.insert("invoices", {
        userId: user._id,
        customerId: args.customerId,
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        customerAddress: customer.billingAddress,
        shippingAddress: customer.shippingAddress,
        customerTaxId: customer.taxId,
        customerGst: customer.gstNumber,
        showBillingAddress: customer.showBillingAddress ?? true,
        showShippingAddress: customer.showShippingAddress ?? true,
        customerMessage: customer.message,
        ...businessSnapshot(pinnedBusiness),

        invoiceNumber,
        issueDate: startDate,
        dueDate: new Date(new Date(startDate).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        currency: args.currency,
        subtotalCents,
        taxCents,
        discountCents,
        totalCents,
        status: "draft",
        note: args.note,
        template: pinnedTemplate,
      });

      // 5. Create Invoice Line Items
      for (const item of args.lineItems) {
        await ctx.db.insert("invoiceLineItems", {
          invoiceId,
          description: item.description,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          amountCents: item.quantity * item.unitPriceCents,
        });
      }

      // 6. Update Recurring Record
      const nextDate = calculateNextDate(startDate, args.interval);
      await ctx.db.patch(recurringId, {
        lastRunDate: startDate,
        nextRunDate: nextDate,
      });
    } else {
      console.log(`Skipping immediate generation. Start: ${startDate}, Cutoff: ${tomorrow} (UTC)`);
    }

    return { recurringId, invoiceId };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("recurringInvoices")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
  },
});

export const update = mutation({
  args: {
    id: v.id("recurringInvoices"),
    interval: v.optional(v.union(
      v.literal("weekly"),
      v.literal("monthly"),
      v.literal("quarterly"),
      v.literal("biannually"),
      v.literal("yearly")
    )),
    nextRunDate: v.optional(v.string()),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"), v.literal("cancelled"))),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const recurring = await ctx.db.get(args.id);
    if (!recurring) throw new Error("Recurring invoice not found");

    if (recurring.userId !== user._id) {
        throw new Error("Unauthorized");
    }

    const updates: any = {};
    if (args.interval) updates.interval = args.interval;
    if (args.nextRunDate) updates.nextRunDate = args.nextRunDate;
    if (args.status) updates.status = args.status;
    if (args.note !== undefined) updates.note = args.note;

    await ctx.db.patch(args.id, updates);
  },
});

export const remove = mutation({
  args: {
    id: v.id("recurringInvoices"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const recurring = await ctx.db.get(args.id);
    if (!recurring) throw new Error("Recurring invoice not found");

    if (recurring.userId !== user._id) {
        throw new Error("Unauthorized");
    }

    await ctx.db.delete(args.id);
  },
});

export const processRecurring = internalMutation({
  args: {},
  handler: async (ctx) => {
    // Use tomorrow as cutoff to handle timezone differences (users ahead of UTC)
    const now = new Date();
    now.setDate(now.getDate() + 1);
    const cutoffDate = now.toISOString().split('T')[0];
    
    console.log(`Processing recurring invoices due on or before ${cutoffDate}`);
    
    // Find all active recurring invoices due cutoffDate or earlier
    const dueInvoices = await ctx.db
      .query("recurringInvoices")
      .withIndex("by_status_next_run", (q) => 
        q.eq("status", "active").lte("nextRunDate", cutoffDate)
      )
      .collect();

    let generated = 0;
    let failed = 0;

    for (const recurring of dueInvoices) {
      // Resolve the next run date BEFORE any writes.
      //
      // `nextRunDate` is stored unvalidated (the create route accepts any
      // string), and a malformed value makes calculateNextDate throw inside
      // toISOString(). Two things follow: without isolation one bad schedule
      // aborted the entire mutation, so NO user received recurring invoices that
      // day — every day, until someone found the row by hand. And because a
      // Convex mutation is a single transaction, catching the throw *after*
      // inserting would leave an invoice whose schedule never advanced,
      // regenerating it daily. Validating up front skips a bad schedule cleanly.
      let nextDate: string;
      try {
        nextDate = calculateNextDate(recurring.nextRunDate, recurring.interval);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
          throw new Error(`produced invalid next date "${nextDate}"`);
        }
      } catch (err) {
        failed += 1;
        console.error(
          `processRecurring: skipping schedule ${recurring._id} — nextRunDate="${recurring.nextRunDate}" interval="${recurring.interval}"`,
          err
        );
        continue;
      }

      // 1. Get Customer Details (for snapshot)
      const customer = await ctx.db.get(recurring.customerId);
      if (!customer) {
          console.log(`Customer ${recurring.customerId} not found for recurring invoice ${recurring._id}`);
          continue;
      }

      // 1b. The sender pinned on the schedule. Skipping is deliberate: issuing an
      // invoice with no From block would be worse than not issuing it, and the
      // schedule stays active so it retries once the business is restored.
      const business = recurring.businessId
        ? await ctx.db.get(recurring.businessId)
        : null;
      if (!business || business.userId !== recurring.userId) {
          console.log(
            `processRecurring: skipping schedule ${recurring._id} — pinned business ${recurring.businessId} is missing`
          );
          failed += 1;
          continue;
      }

      // The schedule's pin, else the owner's current default, else classic.
      const owner = await ctx.db.get(recurring.userId);
      const template = pickRecurringTemplate(recurring.template, owner?.defaultInvoiceTemplate);

      // 2. Generate Invoice Number
      // Next number in the user's sequence. Was a random value that could
      // collide with an existing invoice and was not sequential.
      const invoiceNumber = await nextInvoiceNumber(ctx.db, recurring.userId);

      // 3. Calculate Totals
      let subtotalCents = 0;
      recurring.lineItems.forEach(item => {
        subtotalCents += item.quantity * item.unitPriceCents;
      });
      const taxCents = 0;
      const discountCents = 0;
      const totalCents = subtotalCents + taxCents - discountCents;

      // 4. Create Invoice
      const invoiceId = await ctx.db.insert("invoices", {
        userId: recurring.userId,
        customerId: recurring.customerId,
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        customerAddress: customer.billingAddress,
        shippingAddress: customer.shippingAddress,
        customerTaxId: customer.taxId,
        customerGst: customer.gstNumber,
        showBillingAddress: customer.showBillingAddress ?? true,
        showShippingAddress: customer.showShippingAddress ?? true,
        customerMessage: customer.message,
        ...businessSnapshot(business),

        invoiceNumber,
        issueDate: recurring.nextRunDate,
        dueDate: new Date(new Date(recurring.nextRunDate).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        currency: recurring.currency,
        subtotalCents,
        taxCents,
        discountCents,
        totalCents,
        status: "draft", // Created as draft so user can review/send
        note: recurring.note,
        template,
      });

      // 5. Create Invoice Line Items
      for (const item of recurring.lineItems) {
        await ctx.db.insert("invoiceLineItems", {
          invoiceId,
          description: item.description,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          amountCents: item.quantity * item.unitPriceCents,
        });
      }

      // 6. Update Recurring Record (nextDate was validated above)
      await ctx.db.patch(recurring._id, {
        lastRunDate: recurring.nextRunDate,
        nextRunDate: nextDate,
      });
      generated += 1;
    }

    console.log(
      `processRecurring: generated ${generated}, failed ${failed}, of ${dueInvoices.length} due`
    );
    return { generated, failed };
  },
});
