"use client";

import { useRouter } from "next/navigation";
import { setLocale } from "@/lib/i18n/actions";
import type { AppLanguage } from "@/lib/supabase/types";

/** SH-01 to SH-03: EN | AO toggle on sign-in and error pages, before sign-in. */
export function LocaleToggle({ language }: { language: AppLanguage }) {
  const router = useRouter();

  async function handleSetLocale(next: AppLanguage) {
    if (next === language) return;
    await setLocale(next);
    router.refresh();
  }

  return (
    <div className="flex items-center justify-center overflow-hidden rounded-md border border-border text-sm">
      <button
        type="button"
        onClick={() => handleSetLocale("en")}
        className={`px-3 py-1 ${language === "en" ? "bg-primary text-primary-foreground" : ""}`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => handleSetLocale("om")}
        className={`px-3 py-1 ${language === "om" ? "bg-primary text-primary-foreground" : ""}`}
      >
        AO
      </button>
    </div>
  );
}
