import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { WorkersClient } from "./workers-client";
import type { Worker } from "@/lib/supabase/types";

/** MM-09: User 5 only. Source of User 2's worker picker once Phase 3 builds it. */
export default async function WorkerListPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: workers } = await supabase
    .from("workers")
    .select("*")
    .order("full_name");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuMainManagement.workerList")}</h1>
      </div>
      <WorkersClient workers={(workers ?? []) as Worker[]} />
    </div>
  );
}
