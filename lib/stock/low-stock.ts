import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { isRmLowStock } from "./low-stock-rule";

export type LowStockRawMaterial = { id: string; name: string; available_kg: number; min_stock_kg: number };
export type LowStockProduct = { id: string; name: string; pack_kg: number; usable_bags: number; min_stock_bags: number };

/**
 * Phase 4.2 item 2. Your answer: only usable stock counts -- Available
 * kg for a raw material (never Restricted), and production_area +
 * seller_warehouse bags for a product (never Held).
 */
export async function getLowStockWarnings(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<{ rawMaterials: LowStockRawMaterial[]; products: LowStockProduct[] }> {
  const [{ data: materials }, { data: rmStock }, { data: settings }, { data: fgStock }] = await Promise.all([
    supabase.from("raw_materials").select("id, name, min_stock_kg").not("min_stock_kg", "is", null),
    supabase.from("rm_stock_summary").select("raw_material_id, available_kg"),
    supabase
      .from("product_stock_settings")
      .select("product_id, min_stock_bags, products ( name, pack_kg )")
      .not("min_stock_bags", "is", null),
    supabase.from("fg_stock_summary").select("product_id, production_area_bags, seller_warehouse_bags"),
  ]);

  const availableByRm = new Map((rmStock ?? []).map((r) => [r.raw_material_id as string, Number(r.available_kg)]));
  const usableByProduct = new Map(
    (fgStock ?? []).map((f) => [f.product_id as string, Number(f.production_area_bags) + Number(f.seller_warehouse_bags)]),
  );

  const rawMaterials: LowStockRawMaterial[] = (materials ?? [])
    .map((m) => ({
      id: m.id as string,
      name: m.name as string,
      available_kg: availableByRm.get(m.id as string) ?? 0,
      min_stock_kg: Number(m.min_stock_kg),
    }))
    .filter((m) => isRmLowStock(m.available_kg, m.min_stock_kg));

  const products_: LowStockProduct[] = ((settings ?? []) as unknown as { product_id: string; min_stock_bags: number; products: { name: string; pack_kg: number } | null }[])
    .map((s) => ({
      id: s.product_id,
      name: s.products?.name ?? "—",
      pack_kg: s.products?.pack_kg ?? 50,
      usable_bags: usableByProduct.get(s.product_id) ?? 0,
      min_stock_bags: Number(s.min_stock_bags),
    }))
    .filter((p) => p.usable_bags < p.min_stock_bags);

  return { rawMaterials, products: products_ };
}
