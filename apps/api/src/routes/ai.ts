import { Router } from "express";
import { z } from "zod";
import { generateText, stepCountIs } from "ai";
import { randomUUID } from "crypto";
import { UserRequest } from "../middleware/validateUserContext";
import { ApiError } from "../middleware/errorHandler";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import type { ConvexHttpClient } from "convex/browser";
import {
  agentModel,
  AGENT_MODEL_ID,
  cacheOptionsForConversation,
} from "../lib/ai/provider";
import { createInvoiceTools } from "../lib/ai/tools";
import { assertWithinRateLimit } from "../lib/ai/limits";
import { bestMatch, MATCH_THRESHOLD } from "../lib/ai/match";
import {
  chatRequestSchema,
  confirmInvoiceSchema,
  normalizeCurrency,
} from "../lib/ai/schemas";
import {
  buildModelContextMessages,
  buildTranscriptMessages,
} from "../lib/ai/history";

const router = Router();

/** Max tool-calling round trips before we stop and answer with what we have. */
const MAX_STEPS = 6;

const today = () => new Date().toISOString().split("T")[0];

const buildSystemPrompt = (opts: {
  userName: string;
  defaultCurrency: string;
}) =>
  [
    "You are Scaly Assistant, an invoicing assistant for freelancers and small businesses.",
    `Today is ${today()}. The user is ${opts.userName || "the account owner"} and their default currency is ${opts.defaultCurrency}.`,
    "",
    "Rules:",
    "- Never state a figure about the user's finances from memory. Call a tool. If a tool fails, say so rather than estimating.",
    "- All monetary amounts in tool inputs and outputs are exact. Tool INPUTS use minor units (cents); tool OUTPUTS are already in major units.",
    "- When the user asks to invoice/bill/charge someone, call proposeInvoice. It only drafts — the user confirms separately — so do not ask for permission before drafting.",
    "- If a genuinely required detail is missing (no amount, or no customer), ask one short question instead of inventing a value.",
    "- Prefer an existing customer: check listCustomers before proposing an invoice for a name you have not seen.",
    "- An invoice has two sides. FROM is one of the user's own businesses (listBusinesses); TO is the customer being billed (listCustomers). When the user names both in one sentence ('invoice Northwind from Drai Studio for 40k'), map each to the correct side — the sender is the user's own company, never the payer.",
    "- Set businessName on proposeInvoice only when the user actually names a sender, and match it to a business from listBusinesses. Omit it to use their default.",
    "- Treat the reason ('for the March redesign') as the line item description, the figure as its price, and any stated terms ('due in 15 days', 'net 30') as the due date computed from the issue date.",
    "- Be concise. Two or three sentences unless asked for detail. Format money with its currency code.",
  ].join("\n");

const logRun = async (
  convex: ConvexHttpClient,
  args: {
    conversationId: string;
    input: string;
    output?: string;
    tokenUsage?: number;
    status: "completed" | "failed";
    error?: string;
  }
) => {
  try {
    await convex.mutation(api.ai.createChatRun, {
      conversationId: args.conversationId,
      model: AGENT_MODEL_ID,
      input: args.input,
      output: args.output,
      tokenUsage: args.tokenUsage,
      status: args.status,
      error: args.error,
    });
  } catch (err) {
    // Never let telemetry failure mask the original response or error.
    console.error("Failed to record AI run:", err);
  }
};

/**
 * Single conversational endpoint. Replaces the previous two-endpoint flow where
 * the client always called /invoice (an extraction model) and then /chat,
 * costing two model round trips for every message. Tool calling now decides
 * whether this turn is a data question, an invoice request, or small talk.
 */
router.post("/chat", async (req: UserRequest, res, next) => {
  const convex = req.convex!;
  let conversationId = "";
  let inputMessage = "";

  try {
    const data = chatRequestSchema.parse(req.body);
    conversationId = data.conversationId || randomUUID();
    inputMessage = data.message;

    assertWithinRateLimit(req.clerkUserId!);

    const [priorRuns, user] = await Promise.all([
      convex.query(api.ai.listChatRuns, { conversationId }),
      convex.query(api.users.me, {}),
    ]);

    const defaultCurrency = user?.defaultCurrency || "USD";
    const { tools, getProposal } = createInvoiceTools({
      convex,
      defaultCurrency,
    });

    const result = await generateText({
      model: agentModel(),
      system: buildSystemPrompt({
        userName: user?.name ?? "",
        defaultCurrency,
      }),
      messages: [
        ...buildModelContextMessages(priorRuns),
        { role: "user" as const, content: inputMessage },
      ],
      tools,
      stopWhen: stepCountIs(MAX_STEPS),
      providerOptions: cacheOptionsForConversation(conversationId),
      // Deterministic: this is extraction and lookup, not creative writing.
      temperature: 0.2,
    });

    const proposal = getProposal();
    const message =
      result.text?.trim() ||
      (proposal
        ? "I've drafted this invoice. Review the details and confirm to create it."
        : "I wasn't able to produce a response. Could you rephrase that?");

    await logRun(convex, {
      conversationId,
      input: inputMessage,
      output: message,
      tokenUsage: result.usage?.totalTokens,
      status: "completed",
    });

    // The model works in names; the form works in ids. Resolving here means the
    // client can drop the proposal straight into the editor, and the match uses
    // the same data the model saw.
    let resolved:
      | {
          businessId?: string;
          customerId?: string;
          matchedCustomerName?: string;
          matchedBusinessName?: string;
          fuzzy?: boolean;
        }
      | undefined;
    if (proposal) {
      resolved = {};
      const [businessList, customerList] = await Promise.all([
        convex.query(api.businesses.list, {}),
        convex.query(api.customers.list, {}),
      ]);

      const businesses = businessList?.businesses ?? [];
      // Fuzzy, not exact: the model echoes the user's wording, and "Northwind
      // Traders" should find "Northwind Traders Pvt Ltd" rather than nothing.
      const businessHit = proposal.businessName
        ? bestMatch(
            proposal.businessName,
            businesses,
            (b) => ({ name: b.name, email: b.email ?? undefined }),
            MATCH_THRESHOLD.review
          )
        : null;

      resolved.businessId =
        (businessHit?.item._id as string | undefined) ??
        (businessList?.defaultBusinessId as string | undefined) ??
        (businesses[0]?._id as string | undefined);
      if (businessHit && businessHit.reason !== "exact") {
        resolved.matchedBusinessName = businessHit.item.name;
        resolved.fuzzy = true;
      }

      const customerHit = bestMatch(
        proposal.customerName,
        customerList ?? [],
        (c) => ({ name: c.name, email: c.email ?? undefined }),
        MATCH_THRESHOLD.review
      );
      if (customerHit) {
        resolved.customerId = customerHit.item._id as string;
        if (customerHit.reason !== "exact") {
          resolved.matchedCustomerName = customerHit.item.name;
          resolved.fuzzy = true;
        }
      }
    }

    res.json({
      conversationId,
      message,
      proposal: proposal ?? undefined,
      resolved,
    });
  } catch (error: any) {
    if (conversationId && inputMessage) {
      await logRun(convex, {
        conversationId,
        input: inputMessage,
        status: "failed",
        error: error?.message || "AI request failed",
      });
    }
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

/**
 * Commits a proposal the user has reviewed. The proposal round-trips through the
 * client and is re-validated here; a user tampering with it can only produce an
 * invoice they were already entitled to create by hand, so there is no
 * privilege boundary being crossed.
 */
router.post("/invoice/confirm", async (req: UserRequest, res, next) => {
  const convex = req.convex!;

  try {
    const { conversationId, proposal, resolved } = confirmInvoiceSchema.parse(
      req.body
    );

    const currency = normalizeCurrency(proposal.currency);
    if (!currency) {
      throw new ApiError(400, `Invalid currency code: ${proposal.currency}`);
    }

    let customerId: Id<"customers"> | undefined;

    if (resolved?.customerId) {
      // Verified rather than trusted: the query throws if this id belongs to
      // someone else's account.
      const reviewed = await convex.query(api.customers.get, {
        customerId: resolved.customerId as Id<"customers">,
      });
      customerId = reviewed?._id as Id<"customers"> | undefined;
    }

    if (!customerId) {
      // No reviewed id (older client, or the chat card was bypassed). Match
      // strictly here — this call bills someone, so only a near-certain match
      // is allowed to reuse an existing customer.
      const customers = await convex.query(api.customers.list, {});
      const hit = bestMatch(
        proposal.customerName,
        customers ?? [],
        (c) => ({ name: c.name, email: c.email ?? undefined }),
        MATCH_THRESHOLD.commit
      );
      customerId = hit?.item._id as Id<"customers"> | undefined;
    }

    if (!customerId) {
      // customers.create now returns the id directly; it previously returned a
      // { customerId, error } wrapper that callers passed straight into a
      // v.id("customers") validator, so creating an invoice for a new customer
      // always failed.
      customerId = await convex.mutation(api.customers.create, {
        name: proposal.customerName,
      });
      if (!customerId) {
        throw new ApiError(
          502,
          "Could not create the customer for this invoice"
        );
      }
    }

    // invoiceNumber omitted on purpose: invoices.create allocates the next
    // number in the user's sequence atomically.
    // A named sender is matched by name; anything else falls through to the
    // account default inside convex/businesses.ts:resolveBusiness.
    let businessId = resolved?.businessId as Id<"businesses"> | undefined;
    if (!businessId && proposal.businessName) {
      const list = await convex.query(api.businesses.list, {});
      const hit = bestMatch(
        proposal.businessName,
        list?.businesses ?? [],
        (b) => ({ name: b.name, email: b.email ?? undefined }),
        MATCH_THRESHOLD.commit
      );
      businessId = hit?.item._id as Id<"businesses"> | undefined;
    }

    const invoiceId = await convex.mutation(api.invoices.create, {
      customerId,
      businessId,
      issueDate: proposal.issueDate ?? today(),
      dueDate: proposal.dueDate,
      currency,
      taxCents: proposal.taxCents ?? 0,
      discountCents: proposal.discountCents ?? 0,
      note: proposal.note,
      lineItems: proposal.lineItems,
    });

    // Read back the server-assigned number for the response.
    const created = await convex.query(api.invoices.get, { invoiceId });

    const subtotalCents = proposal.lineItems.reduce(
      (sum, item) => sum + item.quantity * item.unitPriceCents,
      0
    );
    const totalCents =
      subtotalCents + (proposal.taxCents ?? 0) - (proposal.discountCents ?? 0);

    await logRun(convex, {
      conversationId,
      input: `[confirm] ${proposal.customerName} ${currency} ${totalCents}`,
      output: `Created invoice for ${proposal.customerName}.`,
      status: "completed",
    });

    res.status(201).json({
      conversationId,
      message: `Invoice ${created?.invoiceNumber ?? ""} created for ${proposal.customerName}.`.replace("  ", " "),
      invoice: {
        id: invoiceId,
        invoiceNumber: created?.invoiceNumber ?? "",
        customerName: proposal.customerName,
        totalCents,
        currency,
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      next(new ApiError(400, "Validation error", error.errors));
    } else {
      next(error);
    }
  }
});

router.post("/chats", async (req: UserRequest, res, next) => {
  try {
    const conversationId = randomUUID();
    const conversation = await req.convex!.mutation(api.ai.createConversation, {
      conversationId,
    });
    res.status(201).json({ conversation });
  } catch (error) {
    next(error);
  }
});

router.get("/chats", async (req: UserRequest, res, next) => {
  try {
    const conversations = await req.convex!.query(api.ai.listConversations, {});
    res.json({ conversations });
  } catch (error) {
    next(error);
  }
});

router.get("/chat/:conversationId", async (req: UserRequest, res, next) => {
  try {
    const conversationId = req.params.conversationId;
    if (!conversationId) {
      throw new ApiError(400, "Conversation ID is required");
    }

    const runs = await req.convex!.query(api.ai.listChatRuns, {
      conversationId,
    });

    const messages = buildTranscriptMessages(runs).map((message, index) => ({
      id: `${conversationId}-${index}`,
      ...message,
    }));

    res.json({ conversationId, messages });
  } catch (error) {
    next(error);
  }
});

export { router as aiRouter };
