import { createClient } from "@/lib/supabase/server";
import { SendTransferClient } from "./send-transfer-client";
import type { Product } from "@/lib/supabase/types";

export default async function NewTransferPage() {
  const supabase = await createClient();
  const [{ data: products }, { data: settingRows }] = await Promise.all([
    supabase.from("products").select("*").order("display_order"),
    supabase.from("settings").select("*").eq("key", "dates.max_backdate_days"),
  ]);
  const maxBackdateDays = Number(settingRows?.[0]?.value ?? 30);
  return <SendTransferClient products={(products ?? []) as Product[]} maxBackdateDays={maxBackdateDays} />;
}
