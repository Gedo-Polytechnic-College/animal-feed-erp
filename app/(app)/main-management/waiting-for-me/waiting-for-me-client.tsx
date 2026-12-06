"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/states/empty-state";
import type { WaitingItem } from "@/lib/main-admin/waiting";

export function WaitingForMeClient({ items }: { items: WaitingItem[] }) {
  const t = useTranslations();

  if (items.length === 0) {
    return <EmptyState title={t("app.nothingWaitingTitle")} />;
  }

  return (
    <div className="flex flex-col gap-2">
      {items.map((item, i) => (
        <Link
          key={`${item.category}-${item.label}-${i}`}
          href={item.href}
          className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm hover:bg-background"
        >
          <span className="text-foreground/60">{t(`app.waitingCategory.${item.category}`)}</span>
          <span className="font-mono">{item.label}</span>
        </Link>
      ))}
    </div>
  );
}
