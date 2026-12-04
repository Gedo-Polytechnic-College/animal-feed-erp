"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Product } from "@/lib/supabase/types";

/** Shared "pick a product, then go to its tool" entry screen (F-10/F-14). */
export function ProductPickerClient({ products, hrefTemplate }: { products: Product[]; hrefTemplate: string }) {
  const t = useTranslations();
  const router = useRouter();

  return (
    <Card>
      <CardContent className="flex flex-col gap-2 pt-6">
        <p className="text-sm text-foreground/60">{t("app.chooseProductLabel")}</p>
        <div className="flex flex-wrap gap-2">
          {products.map((p) => (
            <Button
              key={p.id}
              variant="outline"
              onClick={() => router.push(hrefTemplate.replace(":id", p.id))}
            >
              {p.name}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
