import type React from "react";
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

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const idx = INVOICE_TEMPLATES.findIndex((t) => t.id === selected);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(INVOICE_TEMPLATES[(idx + 1) % INVOICE_TEMPLATES.length].id);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(INVOICE_TEMPLATES[(idx - 1 + INVOICE_TEMPLATES.length) % INVOICE_TEMPLATES.length].id);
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
