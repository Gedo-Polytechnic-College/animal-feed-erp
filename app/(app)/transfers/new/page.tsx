import { createClient } from "@/lib/supabase/server";
import { SendTransferClient } from "./send-transfer-client";
import type { Product } from "@/lib/supabase/types";

export default async function NewTransferPage() {
  const supabase = await createClient();
  const { data: products } = await supabase.from("products").select("*").order("display_order");
  return <SendTransferClient products={(products ?? []) as Product[]} />;
}
