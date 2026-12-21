import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { TransfersListClient } from "./transfers-list-client";
import type { Transfer, TransferLine, Product } from "@/lib/supabase/types";

/** P-14: every transfer this compound has sent, newest first. */
export default async function TransfersPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: transfers }, { data: lines }, { data: products }] = await Promise.all([
    supabase.from("transfers").select("*").order("created_at", { ascending: false }),
    supabase.from("transfer_lines").select("*"),
    supabase.from("products").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuProduction.transfers")}</h1>
        <Button asChild>
          <Link href="/transfers/new">{t("menuProduction.createTransfer")}</Link>
        </Button>
      </div>
      <TransfersListClient
        transfers={(transfers as Transfer[] | null) ?? []}
        lines={(lines as TransferLine[] | null) ?? []}
        products={(products as Product[] | null) ?? []}
      />
    </div>
  );
}
