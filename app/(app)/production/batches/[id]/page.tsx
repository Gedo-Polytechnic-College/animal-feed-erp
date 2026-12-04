import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { BatchDetailClient } from "./batch-detail-client";
import type { Batch, BatchLine, BatchWorker, Product, RawMaterial, ProductionWorkerName } from "@/lib/supabase/types";

/** P-07: one batch's full record, plus the User-5 variance decision when pending. */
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

  const [{ data: lines }, { data: batchWorkers }, { data: product }, { data: rawMaterials }, { data: workers }, { data: auth }] =
    await Promise.all([
      supabase.from("batch_lines").select("*").eq("batch_id", id),
      supabase.from("batch_workers").select("*").eq("batch_id", id),
      supabase.from("products").select("*").eq("id", batch.product_id).single(),
      supabase.from("raw_materials").select("*"),
      supabase.from("production_worker_names").select("*"),
      supabase.auth.getUser(),
    ]);

  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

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
        canDecide={profile?.role === "main_admin"}
      />
    </div>
  );
}
