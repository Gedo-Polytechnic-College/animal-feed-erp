import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { FormulaLine, FormulaVersion, ProfileName, RawMaterial } from "@/lib/supabase/types";

/** F-03/F-16: the approved formula is locked -- read-only, with %s and totals. */
export default async function FormulaDetailPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: callerProfile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canEditFormula = callerProfile?.role === "formula" || callerProfile?.role === "main_admin";

  const { data: product } = await supabase.from("products").select("*").eq("id", productId).single();
  if (!product) notFound();

  const { data: formula } = await supabase.from("formulas").select("*").eq("product_id", productId).maybeSingle();

  const { data: versions } = formula
    ? await supabase
        .from("formula_versions")
        .select("*")
        .eq("formula_id", formula.id)
        .order("version_no", { ascending: false })
    : { data: [] as FormulaVersion[] };

  const versionList = (versions ?? []) as FormulaVersion[];
  const latest = versionList.find((v) => v.state === "approved_latest");
  const draft = versionList.find((v) => v.state === "draft");

  const { data: lines } = latest
    ? await supabase.from("formula_lines").select("*").eq("formula_version_id", latest.id).order("inclusion_percent", { ascending: false })
    : { data: [] as FormulaLine[] };
  const lineList = (lines ?? []) as FormulaLine[];

  const { data: rawMaterials } = await supabase.from("raw_materials").select("*");
  const rmById = new Map(((rawMaterials ?? []) as RawMaterial[]).map((rm) => [rm.id, rm]));

  // Formula (and every other non-main_admin/auditor role) has no RLS
  // select on profiles beyond its own row -- this narrow view is
  // id/full_name only, see 0138.
  let approver: ProfileName | null = null;
  if (latest?.approved_by) {
    const { data } = await supabase.from("profile_names").select("*").eq("id", latest.approved_by).single();
    approver = data as ProfileName | null;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{product.name}</h1>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/formulas/versions">{t("menuFormulaManager.versionHistory")}</Link>
          </Button>
          {canEditFormula && (draft ? (
            <Button asChild>
              <Link href={`/formulas/${productId}/builder?version=${draft.id}`}>{t("app.continueEditingDraft")}</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href={`/formulas/${productId}/builder`}>{t("app.createNewVersion")}</Link>
            </Button>
          ))}
        </div>
      </div>

      {!latest ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-foreground/60">
            {t("app.noFormulaYet")}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>{t("app.approvedVersionLabel", { n: latest.version_no })}</CardTitle>
            <Badge status="approved">{t("menuFormulaManager.approvedFormula")}</Badge>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.rawMaterial")}</TableHead>
                  <TableHead>{t("app.inclusionPercentLabel")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lineList.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell>{rmById.get(line.raw_material_id)?.name ?? "—"}</TableCell>
                    <TableCell>{Number(line.inclusion_percent).toFixed(3)}%</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-semibold">{t("formLabels.total")}</TableCell>
                  <TableCell className="font-semibold">
                    {lineList.reduce((sum, l) => sum + Number(l.inclusion_percent), 0).toFixed(3)}%
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <div className="flex flex-col gap-1 text-sm text-foreground/60">
              <p>
                {t("app.approvedByOnLabel", {
                  who: approver?.full_name ?? t("app.unknownUser"),
                  when: latest.approved_at ? formatDate(latest.approved_at, locale) : "—",
                })}
              </p>
              {latest.approval_reason && (
                <p>
                  {t("app.overrideReason")}: {latest.approval_reason}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {draft && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("statusLabels.draft")}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-foreground/60">
              {t("app.draftWaitingLabel", { n: draft.version_no })}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
