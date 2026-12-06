import Link from "next/link";
import type { LucideIcon } from "lucide-react";

/** Phase 4.2 item 8: a big, touch-friendly action tile for a role's home screen. */
export function HomeActionButton({
  href,
  label,
  icon: Icon,
  badge,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      className="relative flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-lg border border-border bg-surface p-4 text-center transition-colors hover:bg-background active:opacity-80"
    >
      {badge !== undefined && badge > 0 && (
        <span className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-status-error px-1.5 text-xs font-semibold text-white">
          {badge}
        </span>
      )}
      <Icon className="h-7 w-7 text-primary" />
      <span className="text-sm font-medium leading-tight">{label}</span>
    </Link>
  );
}
