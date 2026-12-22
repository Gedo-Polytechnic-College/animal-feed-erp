import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { AuditLogRow } from "@/lib/supabase/types";

/**
 * MM-23 / Phase 6 item 7: the full, unmasked audit log -- Main Admin reads
 * it exactly as before (M-16's masked audit_masked view is Management's
 * own screen at /audit-log -- app/(app)/audit-log/page.tsx -- unaffected
 * here); the Auditor reads the same unmasked rows, including is_salary ones,
 * per section 17 ("unlike User 4 ... this role sees per-worker figures").
 * Most recent 200 rows -- this screen is not in the Phase 6 export list.
 */
export default async function AuditLogPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: rows } = await supabase
    .from("audit_log")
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
      <h1 className="text-xl font-semibold">{t("menuMainManagement.auditUserActivity")}</h1>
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
