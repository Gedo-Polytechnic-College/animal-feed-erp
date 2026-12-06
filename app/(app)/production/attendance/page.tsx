import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { AttendanceClient } from "./attendance-client";
import type { ProductionWorkerName } from "@/lib/supabase/types";

/** Phase 4.2 item 4: Production picks the salaried workers present
 * today, once; every batch that day uses this list automatically. */
export default async function AttendancePage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: workers }, { data: attendance }] = await Promise.all([
    supabase.from("production_worker_names").select("*").eq("active", true).order("full_name"),
    supabase.from("worker_attendance").select("worker_id").eq("attendance_date", today),
  ]);

  const presentIds = (attendance ?? []).map((a) => a.worker_id as string);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.todaysWorkers")}</h1>
      <AttendanceClient
        workers={(workers ?? []) as ProductionWorkerName[]}
        presentIds={presentIds}
        date={today}
      />
    </div>
  );
}
