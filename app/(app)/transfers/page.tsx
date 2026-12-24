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
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  // Nav audit (2026-12-24): same leak as production/batches -- harmless
  // while only Production/Main Admin (both send_transfer-allowed) could
  // reach this page, a real one once Auditor gets a nav link here too.
  const canCreate = profile?.role === "production" || profile?.role === "main_admin";

  const [{ data: transfers }, { data: lines }, { data: products }] = await Promise.all([
    supabase.from("transfers").select("*").order("created_at", { ascending: false }),
    supabase.from("transfer_lines").select("*"),
    supabase.from("products").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuProduction.transfers")}</h1>
        {canCreate && (
          <Button asChild>
            <Link href="/transfers/new">{t("menuProduction.createTransfer")}</Link>
          </Button>
        )}
      </div>
      <TransfersListClient
        transfers={(transfers as Transfer[] | null) ?? []}
        lines={(lines as TransferLine[] | null) ?? []}
        products={(products as Product[] | null) ?? []}
      />
    </div>
  );
}
