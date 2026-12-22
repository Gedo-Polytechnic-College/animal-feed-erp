"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { setMinimumStockLevel, setRawMaterialBagWeight } from "@/lib/stock/actions";
import { formatQuantityNumber } from "@/lib/units/quantity";
import type { RawMaterial, Product } from "@/lib/supabase/types";

export function StockSettingsClient({
  materials,
  products,
  minByProduct,
}: {
  materials: RawMaterial[];
  products: Product[];
  minByProduct: Record<string, number | null>;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [rmValues, setRmValues] = useState<Record<string, string>>(
    Object.fromEntries(materials.map((m) => [m.id, m.min_stock_kg?.toString() ?? ""])),
  );
  const [bagWeightValues, setBagWeightValues] = useState<Record<string, string>>(
    Object.fromEntries(materials.map((m) => [m.id, m.bag_weight_kg.toString()])),
  );
  const [productValues, setProductValues] = useState<Record<string, string>>(
    Object.fromEntries(products.map((p) => [p.id, minByProduct[p.id]?.toString() ?? ""])),
  );

  function saveRm(id: string) {
    startTransition(async () => {
      const value = rmValues[id];
      await setMinimumStockLevel("raw_material", id, value === "" ? null : Number(value));
      toast({ title: t("menuMainManagement.minimumStockLevels") });
      router.refresh();
    });
  }

  function saveBagWeight(id: string) {
    startTransition(async () => {
      const result = await setRawMaterialBagWeight(id, Number(bagWeightValues[id]));
      if ("error" in result) {
        toast({ title: result.error });
        return;
      }
      toast({ title: t("app.bagWeightKgLabel") });
      router.refresh();
    });
  }

  function saveProduct(id: string) {
    startTransition(async () => {
      const value = productValues[id];
      await setMinimumStockLevel("product", id, value === "" ? null : Number(value));
      toast({ title: t("menuMainManagement.minimumStockLevels") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("formLabels.rawMaterial")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("formLabels.rawMaterial")}</TableHead>
                <TableHead>{t("app.minimumKgLabel")}</TableHead>
                <TableHead />
                <TableHead>{t("app.bagWeightKgLabel")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {materials.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>{m.name}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={rmValues[m.id] ?? ""}
                      onChange={(e) => setRmValues((prev) => ({ ...prev, [m.id]: e.target.value }))}
                      className="max-w-[140px]"
                    />
                  </TableCell>
                  <TableCell>
                    <Button size="sm" onClick={() => saveRm(m.id)} disabled={isPending}>
                      {t("buttonsAndActions.save")}
                    </Button>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={bagWeightValues[m.id] ?? ""}
                      onChange={(e) => setBagWeightValues((prev) => ({ ...prev, [m.id]: e.target.value }))}
                      className="max-w-[140px]"
                    />
                  </TableCell>
                  <TableCell>
                    <Button size="sm" onClick={() => saveBagWeight(m.id)} disabled={isPending}>
                      {t("buttonsAndActions.save")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("formLabels.product")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("formLabels.product")}</TableHead>
                <TableHead>{t("app.minimumBagsLabel")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.name}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={productValues[p.id] ?? ""}
                      onChange={(e) => setProductValues((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      className="max-w-[140px]"
                    />
                    {productValues[p.id] && Number(productValues[p.id]) > 0 && (
                      <p className="mt-1 text-xs text-foreground/60">
                        {t("app.quantityEqualsLabel", {
                          primary: formatQuantityNumber(Number(productValues[p.id]) * p.pack_kg),
                          primaryUnit: t("app.unitKg"),
                          secondary: formatQuantityNumber(Number(productValues[p.id])),
                          secondaryUnit: t("app.unitBags"),
                        })}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button size="sm" onClick={() => saveProduct(p.id)} disabled={isPending}>
                      {t("buttonsAndActions.save")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
