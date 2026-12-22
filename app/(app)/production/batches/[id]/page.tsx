import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { BatchDetailClient } from "./batch-detail-client";
import type { Batch, BatchLine, BatchWorker, Product, RawMaterial, ProductionWorkerName } from "@/lib/supabase/types";

/** P-07: one batch's full record, including any over-limit flag (0091). */
export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: batch } = await supabase.from("batches").select("*").eq("id", id).single();
  if (!batch) notFound();

  const [{ data: lines }, { data: batchWorkers }, { data: product }, { data: rawMaterials }, { data: workers }] =
    await Promise.all([
      supabase.from("batch_lines").select("*").eq("batch_id", id),
      supabase.from("batch_workers").select("*").eq("batch_id", id),
      supabase.from("products").select("*").eq("id", batch.product_id).single(),
      supabase.from("raw_materials").select("*"),
      supabase.from("production_worker_names").select("*"),
    ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">
        {t("menuProduction.batchDetails")} — {(product as Product | null)?.name ?? "—"}
      </h1>
      <BatchDetailClient
        batch={batch as Batch}
        lines={(lines ?? []) as BatchLine[]}
        batchWorkers={(batchWorkers ?? []) as BatchWorker[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
        workers={(workers ?? []) as ProductionWorkerName[]}
        packKg={(product as Product | null)?.pack_kg ?? 50}
      />
    </div>
  );
}
