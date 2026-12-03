import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { IngredientForm } from "../ingredient-form";
import type { RawMaterial } from "@/lib/supabase/types";

export default async function EditIngredientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: rawMaterial } = await supabase
    .from("raw_materials")
    .select("*")
    .eq("id", id)
    .single();

  if (!rawMaterial) notFound();

  return <IngredientForm rawMaterial={rawMaterial as RawMaterial} />;
}
