import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { WorkersClient } from "./workers-client";
import type { Worker } from "@/lib/supabase/types";

/** MM-09: Main Admin writes. Phase 4.2 item 6: Management may also open
 * this page, read-only, and never sees salaries (worker_pay is not
 * fetched here at all, and RLS blocks management from it anyway). */
export default async function WorkerListPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canWrite = profile?.role === "main_admin";

  const today = new Date().toISOString().slice(0, 10);
  const [{ data: workers }, { data: attendance }] = await Promise.all([
    supabase.from("workers").select("*").order("full_name"),
    supabase.from("worker_attendance").select("worker_id").eq("attendance_date", today),
  ]);
  const presentIds = (attendance ?? []).map((a) => a.worker_id as string);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuMainManagement.workerList")}</h1>
      </div>
      <WorkersClient workers={(workers ?? []) as Worker[]} canWrite={canWrite} presentIds={presentIds} />
    </div>
  );
}
