import { History, Plus, ArrowUpRight, PanelsTopLeft, Rows3, FolderTree, MessageSquare } from "lucide-react";
import { useEffect, useRef } from "react";
import { ChatComposer } from "./components/ChatComposer";
import type { InvoiceAttachment } from "./lib/invoiceAttachment";

export const INVOICE_REUSE_OPTIONS = [
  { id: "design", icon: PanelsTopLeft, title: "Create a similar design", description: "Find a look for your next invoice", prompt: "Help me create an invoice with a similar design. Recommend the closest template and ask for my new billing details." },
  { id: "structure", icon: Rows3, title: "Reuse the structure", description: "Keep the format. Add fresh details.", prompt: "Help me reuse this invoice's structure with new data. Ask which business and customer to use, and what the new line items should be." },
  { id: "data", icon: FolderTree, title: "Extract & keep the data", description: "Review the details in your history", prompt: "Extract the invoice's data into a clear summary in this conversation history. Keep the sender and recipient separate. Do not create or issue a new invoice." },
] as const;

export function DashboardHero({
  greeting, userName, todayDate, value, onChange, onSend, sending, suggestions, composerDisabled,
  attachment, onAttach, onRemoveAttachment, attachmentError, readingAttachment,
  children, history, onNewChat, hasConversation = false, hasAnalyzedInvoice = false,
}: {
  greeting: string;
  userName: string;
  todayDate: string;
  value: string;
  onChange: (value: string) => void;
  onSend: (text?: string) => void;
  sending: boolean;
  composerDisabled?: boolean;
  suggestions: string[];
  attachment?: InvoiceAttachment | null;
  onAttach?: (file: File) => void;
  onRemoveAttachment?: () => void;
  attachmentError?: string | null;
  readingAttachment?: boolean;
  children?: React.ReactNode;
  history?: React.ReactNode;
  onNewChat?: () => void;
  hasConversation?: boolean;
  hasAnalyzedInvoice?: boolean;
}) {
  const historyRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (historyRef.current && !historyRef.current.contains(event.target as Node)) historyRef.current.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && historyRef.current?.open) {
        historyRef.current.open = false;
        historyRef.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeOutside); document.removeEventListener("keydown", closeOnEscape); };
  }, []);
  return (
    <section className={`hero-chat${hasConversation ? " hero-chat--active" : ""}`} aria-label="Ask Scaly">
      <div className="dashboard-chat-topbar">
        <span className="dashboard-location"><MessageSquare size={15} aria-hidden="true" /> Workspace <span>/</span> <strong>Overview</strong></span>
        <div className="dashboard-chat-tools">
          {history && <details className="dashboard-history" ref={historyRef}>
            <summary><History size={16} aria-hidden="true" /> History</summary>
            <div className="dashboard-history-popover" onClick={(event) => {
              const button = (event.target as Element).closest<HTMLButtonElement>(".chat-convo-item");
              if (button && !button.disabled && historyRef.current) historyRef.current.open = false;
            }}>{history}</div>
          </details>}
          {onNewChat && <button type="button" className="dashboard-new-chat" onClick={onNewChat} disabled={sending}><Plus size={16} aria-hidden="true" /> New chat</button>}
        </div>
      </div>

      <div className="hero-chat-center">
        <header className="hero-chat-heading">
          <p className="hero-greeting">{greeting}, {userName || "there"}</p>
          <h1 className="header-title">{hasConversation ? <>Let’s work through <em>the details.</em></> : <>Your next invoice<br />starts with <em>a conversation.</em></>}</h1>
          {!hasConversation && <p className="hero-description">Drop in an invoice, borrow its design, or make something new.<br className="hero-desktop-break" /> Tell Scaly what you have in mind.</p>}
        </header>

        {children}

        <div className="hero-chat-card">
          <ChatComposer
            value={value}
            onChange={onChange}
            onSend={() => onSend()}
            disabled={sending || composerDisabled}
            placeholder={attachment ? "What would you like to do with this invoice?" : hasConversation ? "Ask a follow-up, or add another invoice…" : "Ask anything, or drop an invoice here…"}
            attachment={attachment}
            onAttach={onAttach}
            onRemoveAttachment={onRemoveAttachment}
            attachmentError={attachmentError}
            readingAttachment={readingAttachment}
          />
        </div>

        {(!hasConversation || hasAnalyzedInvoice) && <div className="invoice-reuse-options" aria-label="Ways to use an invoice">
          {INVOICE_REUSE_OPTIONS.map(({ id, icon: Icon, title, description, prompt }) => (
            <button key={id} className="invoice-reuse-option" type="button" disabled={sending || readingAttachment}
              onClick={() => hasAnalyzedInvoice ? onSend(prompt) : onChange(prompt)}>
              <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
              <span><strong>{title}</strong><small>{description}</small></span>
              <ArrowUpRight size={14} className="reuse-arrow" aria-hidden="true" />
            </button>
          ))}
        </div>}

        {!hasConversation && suggestions.length > 0 && <div className="hero-chips" aria-label="Try asking">
          <span>Or try</span>
          {suggestions.slice(0, 2).map((suggestion) => <button key={suggestion} className="hero-chip" type="button" disabled={sending || readingAttachment} onClick={() => onSend(suggestion)}>{suggestion}<ArrowUpRight size={12} aria-hidden="true" /></button>)}
        </div>}
        <p className="hero-footnote">{hasConversation ? "Review extracted details before creating an invoice. Your conversation is kept in history." : `A little less paperwork. A little more room to work. · ${todayDate}`}</p>
      </div>
    </section>
  );
}
