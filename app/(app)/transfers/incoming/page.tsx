import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { IncomingTransfersClient } from "./incoming-transfers-client";
import type { Transfer, TransferLine, Product } from "@/lib/supabase/types";

/** S-17: incoming transfers for the Seller to confirm. */
export default async function IncomingTransfersPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: transfers }, { data: lines }, { data: products }] = await Promise.all([
    supabase.from("transfers").select("*").order("dispatch_at", { ascending: false }).order("created_at", { ascending: false }).limit(50),
    supabase.from("transfer_lines").select("*"),
    supabase.from("products").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuSeller.incomingTransfers")}</h1>
      <IncomingTransfersClient
        transfers={(transfers ?? []) as Transfer[]}
        lines={(lines ?? []) as TransferLine[]}
        products={(products ?? []) as Product[]}
      />
    </div>
  );
}
