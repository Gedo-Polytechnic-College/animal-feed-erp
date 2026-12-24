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
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  // Nav audit (2026-12-24): the checkboxes + Save button rendered
  // unconditionally before the Auditor could reach this page -- a real
  // write-control leak once it gets a nav link here too (0075 already
  // grants it worker_attendance_select_auditor, read-only).
  const canEdit = profile?.role === "production" || profile?.role === "main_admin";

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
        canEdit={canEdit}
      />
    </div>
  );
}
