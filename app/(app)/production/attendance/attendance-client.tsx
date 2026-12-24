"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { setDailyAttendance } from "@/lib/attendance/actions";
import type { ProductionWorkerName } from "@/lib/supabase/types";

/** Phase 4.2 item 4. Calling Save again for today replaces the whole
 * list -- that's how a correction to today's attendance works.
 * canEdit=false (Auditor, nav audit 2026-12-24) renders the same list
 * read-only -- a status badge per worker, no checkbox, no Save button. */
export function AttendanceClient({
  workers,
  presentIds,
  date,
  canEdit,
}: {
  workers: ProductionWorkerName[];
  presentIds: string[];
  date: string;
  canEdit: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState(new Set(presentIds));
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await setDailyAttendance(date, Array.from(selected));
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("menuProduction.todaysWorkers") });
      router.refresh();
    });
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
        {canEdit && <p className="text-sm text-foreground/60">{t("app.attendanceOnceDailyNote")}</p>}
        {workers.length === 0 ? (
          <p className="text-sm text-foreground/60">{t("app.noWorkersYet")}</p>
        ) : canEdit ? (
          <div className="flex flex-col gap-2">
            {workers.map((w) => (
              <label key={w.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selected.has(w.id)} onChange={() => toggle(w.id)} />
                {w.full_name}
              </label>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {workers.map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{w.full_name}</span>
                <Badge status={presentIds.includes(w.id) ? "approved" : "neutral"}>
                  {t(presentIds.includes(w.id) ? "app.attendancePresentLabel" : "app.attendanceAbsentLabel")}
                </Badge>
              </div>
            ))}
          </div>
        )}
        {canEdit && error && <p className="text-sm text-status-error">{error}</p>}
        {canEdit && (
          <Button onClick={handleSave} disabled={isPending} className="w-fit">
            {t("buttonsAndActions.save")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
