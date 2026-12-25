import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import { NewBatchClient } from "./new-batch-client";
import type { Product, Formula, FormulaVersion, FormulaLine, RawMaterial, ProductionWorkerName, Setting } from "@/lib/supabase/types";

/** P-06: record a production batch -- only products with an approved formula can be picked. */
export default async function NewBatchPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: products }, { data: formulas }, { data: versions }, { data: rawMaterials }, { data: attendance }, { data: settingRows }] =
    await Promise.all([
      supabase.from("products").select("*").eq("active", true).order("display_order"),
      supabase.from("formulas").select("*"),
      supabase.from("formula_versions").select("*").eq("state", "approved_latest"),
      supabase.from("raw_materials").select("*"),
      supabase.from("worker_attendance").select("worker_id").eq("attendance_date", getAddisTodayIsoDate()),
      supabase
        .from("settings")
        .select("*")
        .in("key", ["production.variance_limit_percent", "production.normal_loss_percent", "dates.max_backdate_days"]),
    ]);

  const versionIds = (versions ?? []).map((v) => v.id);
  const { data: lines } = versionIds.length
    ? await supabase.from("formula_lines").select("*").in("formula_version_id", versionIds)
    : { data: [] as FormulaLine[] };

  const presentIds = (attendance ?? []).map((a) => a.worker_id as string);
  const { data: workers } = presentIds.length
    ? await supabase.from("production_worker_names").select("*").in("id", presentIds).order("full_name")
    : { data: [] as ProductionWorkerName[] };

  const rowsByKey = new Map(((settingRows ?? []) as Setting[]).map((s) => [s.key, s.value]));
  const varianceLimit = Number(rowsByKey.get("production.variance_limit_percent") ?? 2);
  const normalLossLimit = Number(rowsByKey.get("production.normal_loss_percent") ?? 2);
  const maxBackdateDays = Number(rowsByKey.get("dates.max_backdate_days") ?? 30);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.newProductionBatch")}</h1>
      <NewBatchClient
        products={(products ?? []) as Product[]}
        formulas={(formulas ?? []) as Formula[]}
        versions={(versions ?? []) as FormulaVersion[]}
        lines={(lines ?? []) as FormulaLine[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
        todaysWorkers={(workers ?? []) as ProductionWorkerName[]}
        varianceLimitPercent={varianceLimit}
        normalLossLimitPercent={normalLossLimit}
        maxBackdateDays={maxBackdateDays}
      />
    </div>
  );
}
