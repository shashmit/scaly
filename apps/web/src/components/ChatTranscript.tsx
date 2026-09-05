import { useEffect, useRef } from "react";
import { proposalTotalCents, type InvoiceProposal, type RecurringProposal } from "../lib/api";
import type { ChatMessageBase } from "../lib/chatMessages";
import { ChatMarkdown } from "./ChatMarkdown";

export interface ChatMessage extends ChatMessageBase {
  /** Set while an AI-drafted invoice is awaiting the user's confirmation. */
  proposal?: InvoiceProposal;
  /** Set while an AI-drafted recurring schedule is awaiting confirmation. */
  recurringProposal?: RecurringProposal;
  /** Set once a schedule actually exists. */
  recurring?: {
    recurringId: string;
    customerName: string;
    interval: RecurringProposal["interval"];
  };
  resolved?: {
    businessId?: string;
    customerId?: string;
    matchedCustomerName?: string;
    matchedBusinessName?: string;
    fuzzy?: boolean;
  };
  /** Set once an invoice actually exists. */
  actions?: {
    invoiceId: string;
    invoiceNumber: string;
    customerName: string;
    title: string;
    totalCents: number;
    currency: string;
  };
}

export interface ChatTranscriptProps {
  messages: ChatMessage[];
  formatCurrency: (cents: number, currency: string) => string;
  confirmingProposal: string | null;
  onConfirmProposal: (
    messageId: string,
    proposal: InvoiceProposal,
    resolved?: ChatMessage["resolved"],
  ) => void;
  onEditProposal: (proposal: InvoiceProposal, resolved?: ChatMessage["resolved"]) => void;
  onDiscardProposal: (messageId: string) => void;
  onConfirmRecurring?: (
    messageId: string,
    proposal: RecurringProposal,
    resolved?: ChatMessage["resolved"],
  ) => void;
  onViewRecurring?: () => void;
  onViewInvoice: (invoiceId: string) => void;
  onEditInvoice: (invoiceId: string) => void;
  onDeleteInvoice: (messageId: string, invoiceId: string, invoiceNumber: string) => void;
  className?: string;
  /** Shown instead of the list when there are no messages. */
  emptyState?: React.ReactNode;
  loadError?: string | null;
  onRetryLoad?: () => void;
}

/**
 * The conversation itself: bubbles, the thinking placeholder, draft invoice
 * cards awaiting a decision, and the actions on invoices that now exist. Both
 * the overview hero and the assistant sheet render this, so a draft looks and
 * behaves the same wherever you meet it.
 */
export function ChatTranscript({
  messages,
  formatCurrency,
  confirmingProposal,
  onConfirmProposal,
  onEditProposal,
  onDiscardProposal,
  onConfirmRecurring,
  onViewRecurring,
  onViewInvoice,
  onEditInvoice,
  onDeleteInvoice,
  className = "",
  emptyState,
  loadError,
  onRetryLoad,
}: ChatTranscriptProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Keep the newest message in view without scrolling the page around it.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <div ref={scrollRef} className={`chat-messages ${className}`}>
      {messages.length === 0 && loadError ? (
        <div className="chat-history-error" role="alert">
          <p>{loadError}</p>
          {onRetryLoad && (
            <button className="secondaryButton" type="button" onClick={onRetryLoad}>
              Retry
            </button>
          )}
        </div>
      ) : messages.length === 0 ? emptyState : null}
      {messages.map((message) => (
        <div key={message.id} className={`chat-message chat-message-${message.role}`}>
          <div className="chat-message-bubble">
            {message.pending ? (
              <div className="chat-thinking" role="status" aria-live="polite">
                <span className="chat-thinking-dots" aria-hidden="true"><span /><span /><span /></span>
                <span className="chat-thinking-label">Scaly is thinking</span>
              </div>
            ) : message.role === "assistant" ? (
              message.content && <ChatMarkdown content={message.content} />
            ) : (
              <div className="chat-message-text">{message.content}</div>
            )}

            {message.proposal && (
              <div className="mt-2 rounded-field border border-border bg-card p-3 text-sm text-foreground">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-warning">
                    Draft — not yet created
                  </span>
                  <strong>
                    {message.proposal.businessName
                      ? `${message.proposal.businessName} → ${message.proposal.customerName}`
                      : message.proposal.customerName}
                  </strong>
                </div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {message.proposal.lineItems.map((item, index) => (
                    <li key={index} className="flex justify-between gap-4">
                      <span>
                        {item.description}
                        {item.quantity !== 1 ? ` × ${item.quantity}` : ""}
                      </span>
                      <span className="whitespace-nowrap">
                        {formatCurrency(item.quantity * item.unitPriceCents, message.proposal!.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex justify-between border-t border-border pt-2">
                  <span>Total</span>
                  <strong>{formatCurrency(proposalTotalCents(message.proposal), message.proposal.currency)}</strong>
                </div>
                {message.proposal.dueDate && (
                  <p className="mb-0 mt-1 text-xs text-muted-foreground">Due {message.proposal.dueDate}</p>
                )}
                {/* A loose match is never silent — you see which existing record it landed on. */}
                {message.resolved?.fuzzy && (
                  <p className="mb-0 mt-1 text-xs text-muted-foreground">
                    Matched to{" "}
                    {[message.resolved.matchedBusinessName, message.resolved.matchedCustomerName]
                      .filter(Boolean)
                      .join(" and ")}
                  </p>
                )}
                <div className="chat-message-actions">
                  <button
                    className="primaryButton"
                    type="button"
                    disabled={confirmingProposal === message.id}
                    onClick={() => onConfirmProposal(message.id, message.proposal!, message.resolved)}
                  >
                    {confirmingProposal === message.id ? "Creating..." : "Create invoice"}
                  </button>
                  <button
                    className="secondaryButton"
                    type="button"
                    disabled={confirmingProposal === message.id}
                    onClick={() => onEditProposal(message.proposal!, message.resolved)}
                  >
                    Open in editor
                  </button>
                  <button
                    className="ghostButton"
                    type="button"
                    disabled={confirmingProposal === message.id}
                    onClick={() => onDiscardProposal(message.id)}
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}

            {message.recurringProposal && (
              <div className="mt-2 rounded-field border border-border bg-card p-3 text-sm text-foreground">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-warning">
                    Recurring draft — not yet scheduled
                  </span>
                  <strong>
                    {message.recurringProposal.businessName
                      ? `${message.recurringProposal.businessName} → ${message.recurringProposal.customerName}`
                      : message.recurringProposal.customerName}
                  </strong>
                </div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {message.recurringProposal.lineItems.map((item, index) => (
                    <li key={index} className="flex justify-between gap-4">
                      <span>
                        {item.description}
                        {item.quantity !== 1 ? ` × ${item.quantity}` : ""}
                      </span>
                      <span className="whitespace-nowrap">
                        {formatCurrency(item.quantity * item.unitPriceCents, message.recurringProposal!.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex justify-between border-t border-border pt-2">
                  <span>Each invoice</span>
                  <strong>{formatCurrency(proposalTotalCents(message.recurringProposal), message.recurringProposal.currency)}</strong>
                </div>
                <p className="mb-0 mt-1 text-xs text-muted-foreground">
                  Repeats {message.recurringProposal.interval}
                  {message.recurringProposal.startDate ? `, first invoice on ${message.recurringProposal.startDate}` : ", starting today"}. Each invoice is due 30 days after issue.
                </p>
                {message.resolved?.fuzzy && (
                  <p className="mb-0 mt-1 text-xs text-muted-foreground">
                    Matched to{" "}
                    {[message.resolved.matchedBusinessName, message.resolved.matchedCustomerName]
                      .filter(Boolean)
                      .join(" and ")}
                  </p>
                )}
                <div className="chat-message-actions">
                  <button
                    className="primaryButton"
                    type="button"
                    disabled={confirmingProposal === message.id || !onConfirmRecurring}
                    onClick={() => onConfirmRecurring?.(message.id, message.recurringProposal!, message.resolved)}
                  >
                    {confirmingProposal === message.id ? "Scheduling..." : "Create schedule"}
                  </button>
                  <button
                    className="ghostButton"
                    type="button"
                    disabled={confirmingProposal === message.id}
                    onClick={() => onDiscardProposal(message.id)}
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}

            {message.recurring && onViewRecurring && (
              <div className="chat-message-actions">
                <button className="secondaryButton" type="button" onClick={onViewRecurring}>
                  View schedules
                </button>
              </div>
            )}

            {message.actions && (
              <div className="chat-message-actions">
                <button className="secondaryButton" type="button" onClick={() => onViewInvoice(message.actions!.invoiceId)}>
                  View
                </button>
                <button className="secondaryButton" type="button" onClick={() => onEditInvoice(message.actions!.invoiceId)}>
                  Edit
                </button>
                <button
                  className="secondaryButton"
                  type="button"
                  onClick={() => onDeleteInvoice(message.id, message.actions!.invoiceId, message.actions!.invoiceNumber)}
                  style={{ color: "var(--text-error)", borderColor: "var(--border-error)" }}
                >
                  Delete
                </button>
              </div>
            )}

            {message.notice && (
              <div className={`chat-notice chat-notice-${message.notice.variant}`} role="status">
                {message.notice.variant === "success" ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                ) : message.notice.variant === "error" ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                )}
                <span>{message.notice.text}</span>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
