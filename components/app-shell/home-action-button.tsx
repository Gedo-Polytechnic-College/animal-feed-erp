import Link from "next/link";
import { useId } from "react";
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
  const badgeId = useId();
  const hasBadge = badge !== undefined && badge > 0;

  return (
    <div className="relative">
      <Link
        href={href}
        // The badge count must not live inside the <Link> at all: any
        // descendant text, sr-only or not, is folded into the link's
        // own accessible NAME ("6 Waiting for Me" instead of "Waiting
        // for Me") -- found running e2e against CI, where badges are
        // reliably non-zero partway through the suite (dev's own
        // badges happen to sit at 0 most of the time, which is why this
        // never showed up testing by hand there). The count is still
        // real information for screen-reader users, so rather than
        // hiding it outright, it's exposed as the link's accessible
        // DESCRIPTION (aria-describedby pointing to a sibling, not a
        // child) instead of folded into its name.
        aria-describedby={hasBadge ? badgeId : undefined}
        className="flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-lg border border-border bg-surface p-4 text-center transition-colors hover:bg-background active:opacity-80"
      >
        {hasBadge && (
          <span
            aria-hidden="true"
            className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-status-error px-1.5 text-xs font-semibold text-white"
          >
            {badge}
          </span>
        )}
        <Icon className="h-7 w-7 text-primary" />
        <span className="text-sm font-medium leading-tight">{label}</span>
      </Link>
      {hasBadge && (
        <span id={badgeId} className="sr-only">
          {badge} pending
        </span>
      )}
    </div>
  );
}
