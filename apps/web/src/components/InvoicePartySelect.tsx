import { forwardRef } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

interface InvoicePartySelectProps {
  name: string;
  label: string;
  value?: string;
  placeholder: string;
  options: { _id: string; name?: string }[];
  onValueChange: (value: string) => void;
  onBlur: () => void;
  error?: string;
}

export const InvoicePartySelect = forwardRef<HTMLButtonElement, InvoicePartySelectProps>(
  function InvoicePartySelect({ name, label, value, placeholder, options, onValueChange, onBlur, error }, ref) {
    return (
      <Select name={name} value={value ?? ""} onValueChange={next => {
        // The native form bridge can emit an empty value as async options mount.
        // Only an actual option selection should replace the chosen party.
        if (next) onValueChange(next);
      }} disabled={options.length === 0}>
        <SelectTrigger
          ref={ref}
          className="party-select-trigger"
          aria-label={label}
          aria-invalid={!!error}
          aria-describedby={error ? `${name}-error` : undefined}
          onBlur={onBlur}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent className="party-select-content" position="popper" align="start" sideOffset={6} collisionPadding={12}>
          {options.map(option => (
            <SelectItem key={option._id} value={option._id} textValue={option.name || "Unnamed"} className="party-select-option">
              {option.name || "Unnamed"}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  },
);
