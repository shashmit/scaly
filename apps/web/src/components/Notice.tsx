import type { ReactNode } from "react";

/**
 * One inline message style for load failures, warnings and notes. Screens used
 * to print these as bare red text, each a little differently.
 */
export function Notice({ tone = "info", title, children, action }: {
  tone?: "info" | "warning" | "error";
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={`notice notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
      <div className="notice-body">
        {title && <strong className="notice-title">{title}</strong>}
        {children && <div className="notice-text">{children}</div>}
      </div>
      {action && <div className="notice-action">{action}</div>}
    </div>
  );
}
