import { useEffect, useRef } from "react";
import { ArrowUp } from "lucide-react";

/** A growing chat input where Enter sends and Shift+Enter adds a line. */
export function ChatComposer({
  value,
  onChange,
  onSend,
  disabled,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  return (
    <div className="chat-composer">
      <textarea
        ref={ref}
        rows={1}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        aria-label="Message Scaly"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onSend();
          }
        }}
      />
      <button
        className="chat-composer-send"
        type="button"
        aria-label="Send"
        onClick={onSend}
        disabled={disabled || !value.trim()}
      >
        <ArrowUp size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
