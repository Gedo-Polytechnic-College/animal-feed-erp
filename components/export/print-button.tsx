"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Phase 6 item 4: print stylesheet (app/globals.css) + browser Print -> Save as PDF. */
export function PrintButton() {
  const t = useTranslations();
  return (
    <Button variant="outline" size="sm" onClick={() => window.print()} data-no-print>
      <Printer className="h-4 w-4" />
      {t("buttonsAndActions.print")}
    </Button>
  );
}
