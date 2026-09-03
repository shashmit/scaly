import type React from "react";
import { useEffect, useRef } from "react";
import { INVOICE_TEMPLATES, resolveTemplateId, type InvoiceTemplateId } from "../templates";
import { SAMPLE_INVOICE_VIEW } from "../templates/sample";

export interface TemplatePickerProps {
  value: string | undefined;
  onChange: (id: InvoiceTemplateId) => void;
  disabled?: boolean;
  disabledHint?: string;
  label?: string;
}

// Thumbnail box in CSS px. The template renders at full A4 width and is
// scaled down with a transform, so the thumbnail is the real template and
// cannot go stale.
const THUMB_WIDTH = 132;
const THUMB_HEIGHT = 176;
const PAGE_WIDTH = 794;
const SCALE = THUMB_WIDTH / PAGE_WIDTH;

export function TemplatePicker({ value, onChange, disabled = false, disabledHint, label = "Template" }: TemplatePickerProps) {
  const selected = resolveTemplateId(value);

  // Roving tabindex (WAI-ARIA radiogroup pattern): tabIndex=0 already follows
  // `selected` on every render, but that alone never moves real DOM focus.
  // `pendingFocusId` records a selection requested via arrow key; once the
  // re-render reflects it, the effect below focuses that thumb. Click-driven
  // or externally-driven selection changes never set `pendingFocusId`, so
  // they never trigger an imperative focus() — a click already focuses its
  // own button natively, and unrelated parent re-renders (where `selected`
  // does not change) don't re-run the effect at all.
  const thumbRefs = useRef<Partial<Record<InvoiceTemplateId, HTMLButtonElement | null>>>({});
  const pendingFocusId = useRef<InvoiceTemplateId | null>(null);

  useEffect(() => {
    if (pendingFocusId.current === selected) {
      thumbRefs.current[selected]?.focus();
      pendingFocusId.current = null;
    }
  }, [selected]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const idx = INVOICE_TEMPLATES.findIndex((t) => t.id === selected);
    let nextId: InvoiceTemplateId | undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      nextId = INVOICE_TEMPLATES[(idx + 1) % INVOICE_TEMPLATES.length].id;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      nextId = INVOICE_TEMPLATES[(idx - 1 + INVOICE_TEMPLATES.length) % INVOICE_TEMPLATES.length].id;
    }
    if (nextId) {
      pendingFocusId.current = nextId;
      onChange(nextId);
    }
  };

  return (
    <div className="template-picker">
      <div className="template-picker__head">
        <span className="field-label">{label}</span>
        {disabled && disabledHint && <span className="template-picker__hint">{disabledHint}</span>}
      </div>
      <div
        className={`template-picker__strip${disabled ? " template-picker__strip--disabled" : ""}`}
        role="radiogroup"
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        {INVOICE_TEMPLATES.map((entry) => {
          const Template = entry.component;
          const isSelected = entry.id === selected;
          return (
            <button
              key={entry.id}
              ref={(el) => {
                thumbRefs.current[entry.id] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              disabled={disabled}
              title={entry.description}
              className={`template-thumb${isSelected ? " template-thumb--selected" : ""}`}
              onClick={() => onChange(entry.id)}
            >
              <span className="template-thumb__frame" style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }} aria-hidden="true">
                <span
                  className="template-thumb__page"
                  style={{ width: PAGE_WIDTH, transform: `scale(${SCALE})` }}
                >
                  <Template view={SAMPLE_INVOICE_VIEW} />
                </span>
              </span>
              <span className="template-thumb__name">{entry.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
