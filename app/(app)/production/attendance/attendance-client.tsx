"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { setDailyAttendance } from "@/lib/attendance/actions";
import type { ProductionWorkerName } from "@/lib/supabase/types";

/** Phase 4.2 item 4. Calling Save again for today replaces the whole
 * list -- that's how a correction to today's attendance works. */
export function AttendanceClient({
  workers,
  presentIds,
  date,
}: {
  workers: ProductionWorkerName[];
  presentIds: string[];
  date: string;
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
        <p className="text-sm text-foreground/60">{t("app.attendanceOnceDailyNote")}</p>
        {workers.length === 0 ? (
          <p className="text-sm text-foreground/60">{t("app.noWorkersYet")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {workers.map((w) => (
              <label key={w.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selected.has(w.id)} onChange={() => toggle(w.id)} />
                {w.full_name}
              </label>
            ))}
          </div>
        )}
        {error && <p className="text-sm text-status-error">{error}</p>}
        <Button onClick={handleSave} disabled={isPending} className="w-fit">
          {t("buttonsAndActions.save")}
        </Button>
      </CardContent>
    </Card>
  );
}
