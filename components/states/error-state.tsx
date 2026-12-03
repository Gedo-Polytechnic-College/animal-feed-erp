"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** SH-12: data could not load; retry reloads. */
export function ErrorState({
  title,
  description,
  retryLabel,
  onRetry,
}: {
  title: string;
  description?: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border p-10 text-center">
      <AlertTriangle className="h-10 w-10 text-status-error" />
      <p className="font-medium">{title}</p>
      {description && <p className="text-sm text-foreground/60">{description}</p>}
      <Button size="sm" variant="outline" onClick={onRetry} className="mt-2">
        {retryLabel}
      </Button>
    </div>
  );
}
