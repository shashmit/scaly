import { History, Plus, PanelsTopLeft, Rows3, FolderTree } from "lucide-react";
import { useEffect, useRef } from "react";
import { ChatComposer } from "./components/ChatComposer";
import type { InvoiceAttachment } from "./lib/invoiceAttachment";

export const INVOICE_REUSE_OPTIONS = [
  { id: "design", icon: PanelsTopLeft, title: "Create a similar design", prompt: "Help me create an invoice with a similar design. Recommend the closest template and ask for my new billing details." },
  { id: "structure", icon: Rows3, title: "Reuse the structure", prompt: "Help me reuse this invoice's structure with new data. Ask which business and customer to use, and what the new line items should be." },
  { id: "data", icon: FolderTree, title: "Extract & keep the data", prompt: "Extract the invoice's data into a clear summary in this conversation history. Keep the sender and recipient separate. Do not create or issue a new invoice." },
] as const;

/**
 * The top of the dashboard: who and when, then the figures (`children`), then
 * one line to ask Scaly for something. Money comes before the assistant.
 */
export function DashboardHero({
  greeting, userName, todayDate, actions, children, value, onChange, onSend, sending, suggestions,
  attachment, onAttach, onRemoveAttachment, attachmentError, readingAttachment, history, onNewChat,
}: {
  greeting: string;
  userName: string;
  todayDate: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  onSend: (text?: string) => void;
  sending: boolean;
  suggestions: string[];
  attachment?: InvoiceAttachment | null;
  onAttach?: (file: File) => void;
  onRemoveAttachment?: () => void;
  attachmentError?: string | null;
  readingAttachment?: boolean;
  history?: React.ReactNode;
  onNewChat?: () => void;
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
  const busy = sending || readingAttachment;
  return (
    <>
      <header className="header">
        <div>
          <h1 className="header-title">{greeting}, {userName || "there"}</h1>
          <p className="header-lede">{todayDate}</p>
        </div>
        {actions && <div className="header-actions">{actions}</div>}
      </header>

      {children}

      <section className="ask" aria-labelledby="ask-title">
        <div className="section-head">
          <h2 id="ask-title" className="section-title">Ask Scaly</h2>
          <div className="section-actions">
            {history && <details className="ask-history" ref={historyRef}>
              <summary className="ghostButton"><History size={16} aria-hidden="true" /> History</summary>
              <div className="ask-history-popover" onClick={(event) => {
                const button = (event.target as Element).closest<HTMLButtonElement>(".chat-convo-item");
                if (button && !button.disabled && historyRef.current) historyRef.current.open = false;
              }}>{history}</div>
            </details>}
            {onNewChat && <button type="button" className="ghostButton" onClick={onNewChat} disabled={sending}><Plus size={16} aria-hidden="true" /> New chat</button>}
          </div>
        </div>
        <div className="chat-field">
          <ChatComposer
            value={value}
            onChange={onChange}
            onSend={() => onSend()}
            disabled={sending}
            placeholder={attachment ? "What would you like to do with this invoice?" : "Bill Meridian 12 hours at ₹2,000, or drop an invoice here"}
            attachment={attachment}
            onAttach={onAttach}
            onRemoveAttachment={onRemoveAttachment}
            attachmentError={attachmentError}
            readingAttachment={readingAttachment}
          />
        </div>
        <div className="ask-chips" aria-label="Try asking">
          {suggestions.slice(0, 2).map((suggestion) => <button key={suggestion} className="term-chip" type="button" disabled={busy} onClick={() => onSend(suggestion)}>{suggestion}</button>)}
          {INVOICE_REUSE_OPTIONS.map(({ id, icon: Icon, title, prompt }) => (
            <button key={id} className="term-chip" type="button" disabled={busy} onClick={() => onChange(prompt)}>
              <Icon size={14} aria-hidden="true" />{title}
            </button>
          ))}
        </div>
        <p className="ask-note">Scaly drafts. Nothing is created until you confirm it.</p>
      </section>
    </>
  );
}
