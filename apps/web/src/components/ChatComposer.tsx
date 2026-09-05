import { useEffect, useRef, useState } from "react";
import { ArrowUp, Paperclip, FileText, X } from "lucide-react";
import type { InvoiceAttachment } from "../lib/invoiceAttachment";

/** A growing chat input where Enter sends and Shift+Enter adds a line. */
export function ChatComposer({
  value,
  onChange,
  onSend,
  disabled,
  placeholder,
  attachment,
  onAttach,
  onRemoveAttachment,
  attachmentError,
  readingAttachment,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled?: boolean;
  placeholder?: string;
  attachment?: InvoiceAttachment | null;
  onAttach?: (file: File) => void;
  onRemoveAttachment?: () => void;
  attachmentError?: string | null;
  readingAttachment?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const blocked = disabled || readingAttachment;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const resize = () => {
      const styles = getComputedStyle(element);
      element.style.height = "auto";
      const height = value ? element.scrollHeight : parseFloat(styles.minHeight);
      element.style.height = `${Math.min(height, parseFloat(styles.maxHeight))}px`;
    };
    resize();
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth !== width) {
        width = element.clientWidth;
        resize();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);

  return (
    <div className={`chat-composer${onAttach ? " chat-composer--document" : ""}${dragging ? " chat-composer--dragging" : ""}`}
      onDragOver={onAttach ? (event) => { event.preventDefault(); if (!blocked) setDragging(true); } : undefined}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
      onDrop={onAttach ? (event) => {
        event.preventDefault();
        setDragging(false);
        if (!blocked && event.dataTransfer.files[0]) onAttach(event.dataTransfer.files[0]);
      } : undefined}
    >
      {attachment && (
        <div className="composer-attachment">
          <span className="composer-file-icon"><FileText size={20} aria-hidden="true" /></span>
          <span><strong>{attachment.name}</strong><small>Ready to analyze</small></span>
          <button type="button" className="composer-remove" onClick={onRemoveAttachment} disabled={blocked} aria-label="Remove invoice attachment"><X size={16} /></button>
        </div>
      )}
      {onAttach && <>
        <input ref={fileRef} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden aria-label="Invoice document" disabled={blocked}
          onChange={(event) => {
            if (event.target.files?.[0]) onAttach(event.target.files[0]);
            event.target.value = "";
          }} />
        <button className="composer-attach" type="button" onClick={() => fileRef.current?.click()} disabled={blocked} aria-label="Attach invoice" title="Attach invoice · PDF or image · up to 4 MB">
          <Paperclip size={18} aria-hidden="true" />
        </button>
      </>}
      <textarea
        ref={ref}
        rows={1}
        value={value}
        placeholder={placeholder}
        disabled={blocked}
        maxLength={1800}
        aria-label="Message Scaly"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (!blocked && (value.trim() || attachment)) onSend();
          }
        }}
      />
      <button
        className="chat-composer-send"
        type="button"
        aria-label="Send"
        onClick={onSend}
        disabled={blocked || (!value.trim() && !attachment)}
      >
        <ArrowUp size={18} aria-hidden="true" />
      </button>
      {readingAttachment && <p className="composer-file-hint" role="status">Reading file…</p>}
      {attachmentError && <p className="composer-error" role="alert">{attachmentError}</p>}
    </div>
  );
}
