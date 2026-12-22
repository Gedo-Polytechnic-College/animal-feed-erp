import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { AuditLogRow } from "@/lib/supabase/types";

/**
 * M-16: Management's own audit view -- the `audit_masked` view (0003)
 * already replaces every column on is_salary rows with a fixed "details
 * restricted" placeholder (C38), so this page can render rows exactly
 * like Main Admin/Auditor's unmasked /main-management/audit, with no
 * masking logic of its own to get wrong. Was a stub ("Coming Soon") even
 * though audit_masked has existed, tested, since Phase 0 -- only the
 * page was missing.
 */
export default async function ManagementAuditLogPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: rows } = await supabase
    .from("audit_masked")
    .select("*")
    .order("occurred_at", { ascending: false })
    .limit(200);

  const userIds = Array.from(new Set((rows ?? []).map((r) => r.user_id).filter((id): id is string => !!id)));
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", userIds)
    : { data: [] as { id: string; full_name: string }[] };
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  const list = (rows ?? []) as AuditLogRow[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuManagement.auditLog")}</h1>
      {list.length === 0 ? (
        <EmptyState title={t("app.noAuditLogRows")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.date")}</TableHead>
              <TableHead>{t("roles.user")}</TableHead>
              <TableHead>{t("formLabels.reference")}</TableHead>
              <TableHead>{t("formLabels.notes")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{formatDate(row.occurred_at, locale)}</TableCell>
                <TableCell>
                  {row.user_id ? nameById.get(row.user_id) ?? "—" : "—"}
                  {row.acted_as && <span className="text-foreground/60"> ({row.acted_as})</span>}
                </TableCell>
                <TableCell>
                  {row.action} — {row.record_type}
                  {row.record_id ? ` (${row.record_id.slice(0, 8)})` : ""}
                  {row.is_override && <Badge status="pending">{t("app.adminOverrideLabel")}</Badge>}
                </TableCell>
                <TableCell className="max-w-xs truncate">{row.reason ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
