"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { toCsv, type CsvColumn, type CsvValue } from "@/lib/export/csv";

/**
 * Phase 6 item 6. Builds the CSV entirely from props already on the page
 * (fetched under the signed-in user's own RLS) -- no new request, so an
 * export can never show more than the screen already does.
 *
 * rows/columns must be plain serializable data -- the page (a Server
 * Component) does its own formatting into these fields before handing
 * them to this Client Component. A column's cell value cannot be a
 * function: Next.js can't pass one across that boundary.
 */
export function ExportCsvButton({
  rows,
  columns,
  filename,
}: {
  rows: Record<string, CsvValue>[];
  columns: CsvColumn[];
  filename: string;
}) {
  const t = useTranslations();

  function handleExport() {
    const csv = toCsv(rows, columns);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <Button variant="outline" size="sm" onClick={handleExport} data-no-print>
      <Download className="h-4 w-4" />
      {t("buttonsAndActions.exportCsv")}
    </Button>
  );
}
