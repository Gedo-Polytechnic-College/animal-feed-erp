import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** Status is always shown in text as well as colour (design doc section 2). */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
  {
    variants: {
      status: {
        approved: "bg-status-approved/10 text-status-approved",
        pending: "bg-status-pending/10 text-status-pending",
        error: "bg-status-error/10 text-status-error",
        info: "bg-status-info/10 text-status-info",
        restricted: "bg-status-restricted/10 text-status-restricted",
        neutral: "bg-foreground/10 text-foreground/70",
      },
    },
    defaultVariants: { status: "neutral" },
  },
);

interface BadgeProps extends React.ComponentProps<"span">, VariantProps<typeof badgeVariants> {}

function Badge({ className, status, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ status, className }))} {...props} />;
}

export { Badge, badgeVariants };
