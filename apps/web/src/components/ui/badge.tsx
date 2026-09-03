import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Replaces the legacy `.status-pill.*` classes. Mapping from the status classes
// the API returns (see getStatusClass in apps/api/src/routes/invoices.ts):
//   paid -> success   overdue -> danger   unpaid -> warning
//   sent -> info      draft/cancelled -> muted
const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-1 font-mono text-[0.68rem] font-medium uppercase tracking-[0.04em] transition-colors focus:outline-none focus:ring-[3px] focus:ring-ring/25",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline: "border border-border text-foreground",
        success: "bg-success-soft text-success",
        warning: "bg-warning-soft text-warning",
        danger: "bg-danger-soft text-danger",
        info: "bg-info-soft text-info",
        brand: "bg-brand-soft text-brand",
        muted: "bg-secondary text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export type BadgeVariant = NonNullable<
  VariantProps<typeof badgeVariants>["variant"]
>

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
