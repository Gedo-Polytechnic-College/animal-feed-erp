"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { localizedLabel } from "@/lib/i18n/localized-label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { createProduct, updateProduct, setProductActive } from "@/lib/products/actions";
import type { Product, AnimalCategory, AnimalBreedType, AnimalStage } from "@/lib/supabase/types";

export function ProductsListClient({
  products,
  categories,
  breedTypes,
  stages,
  productIdsWithBatches,
}: {
  products: Product[];
  categories: AnimalCategory[];
  breedTypes: AnimalBreedType[];
  stages: AnimalStage[];
  productIdsWithBatches: string[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const categoryByCode = new Map(categories.map((c) => [c.code, c]));
  const breedTypeByCode = new Map(breedTypes.map((b) => [b.code, b]));
  const stageByCode = new Map(stages.map((s) => [s.code, s]));

  const categoryLabel = (code: string) => {
    const c = categoryByCode.get(code);
    return c ? localizedLabel(c, locale) : "—";
  };
  const breedTypeLabel = (code: string | null) => {
    const b = code ? breedTypeByCode.get(code) : undefined;
    return b ? localizedLabel(b, locale) : "—";
  };
  const stageLabel = (code: string | null) => {
    const s = code ? stageByCode.get(code) : undefined;
    return s ? localizedLabel(s, locale) : "—";
  };

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [descriptionKey, setDescriptionKey] = useState("");
  const [packKg, setPackKg] = useState("");
  const [categoryCode, setCategoryCode] = useState("");
  const [breedTypeCode, setBreedTypeCode] = useState("");
  const [stageCode, setStageCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Product | null>(null);

  const breedTypesForCategory = useMemo(
    () => breedTypes.filter((b) => b.animal_category_code === categoryCode && b.active),
    [breedTypes, categoryCode],
  );
  const stagesForCategory = useMemo(
    () => stages.filter((s) => s.animal_category_code === categoryCode && s.active),
    [stages, categoryCode],
  );

  const packKgLocked = editing !== null && productIdsWithBatches.includes(editing.id);

  function openAdd() {
    setEditing(null);
    setName("");
    setDescriptionKey("");
    setPackKg("");
    setCategoryCode(categories[0]?.code ?? "");
    setBreedTypeCode("");
    setStageCode("");
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setName(product.name);
    setDescriptionKey(product.description_key);
    setPackKg(String(product.pack_kg));
    setCategoryCode(product.animal_category_code);
    setBreedTypeCode(product.animal_breed_type_code ?? "");
    setStageCode(product.animal_stage_code ?? "");
    setFormError(null);
    setFormOpen(true);
  }

  function handleSave() {
    startTransition(async () => {
      const input = {
        name,
        description_key: descriptionKey,
        pack_kg: Number(packKg),
        animal_category_code: categoryCode,
        animal_breed_type_code: breedTypeCode || null,
        animal_stage_code: stageCode || null,
      };
      const result = editing ? await updateProduct(editing.id, input) : await createProduct(input);
      if ("error" in result) {
        setFormError(result.error);
        return;
      }
      setFormOpen(false);
      toast({ title: t("buttonsAndActions.save") });
      router.refresh();
    });
  }

  function handleToggleActive() {
    if (!toggleTarget) return;
    startTransition(async () => {
      const result = await setProductActive(toggleTarget.id, !toggleTarget.active);
      setToggleTarget(null);
      if ("error" in result) {
        toast({ title: result.error, variant: "destructive" });
        return;
      }
      toast({ title: t("buttonsAndActions.save") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={openAdd}>{t("app.addProductLabel")}</Button>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.productName")}</TableHead>
            <TableHead>{t("app.animalCategoryLabel")}</TableHead>
            <TableHead>{t("app.animalBreedTypeLabel")}</TableHead>
            <TableHead>{t("app.animalStageLabel")}</TableHead>
            <TableHead>{t("app.bagWeightKgLabel")}</TableHead>
            <TableHead>{t("statusLabels.active")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((product) => (
            <TableRow key={product.id}>
              <TableCell>{product.name}</TableCell>
              <TableCell>{categoryLabel(product.animal_category_code)}</TableCell>
              <TableCell>{breedTypeLabel(product.animal_breed_type_code)}</TableCell>
              <TableCell>{stageLabel(product.animal_stage_code)}</TableCell>
              <TableCell>{product.pack_kg}</TableCell>
              <TableCell>
                <Badge status={product.active ? "approved" : "neutral"}>
                  {product.active ? t("statusLabels.active") : t("statusLabels.inactive")}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => openEdit(product)}>
                    {t("buttonsAndActions.edit")}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setToggleTarget(product)}>
                    {product.active ? t("app.deactivateProductLabel") : t("app.activateProductLabel")}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? t("app.editProductLabel") : t("app.addProductLabel")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="product-name">{t("formLabels.productName")}</Label>
              <Input id="product-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="product-description-key">{t("app.descriptionKeyLabel")}</Label>
              <Input id="product-description-key" value={descriptionKey} onChange={(e) => setDescriptionKey(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="product-pack-kg">{t("app.bagWeightKgLabel")}</Label>
              <Input
                id="product-pack-kg"
                type="number"
                min="1"
                step="1"
                value={packKg}
                onChange={(e) => setPackKg(e.target.value)}
                disabled={packKgLocked}
              />
              {packKgLocked && <p className="text-xs text-foreground/60">{t("app.bagWeightLockedNote")}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="product-category">{t("app.animalCategoryLabel")}</Label>
              <select
                id="product-category"
                value={categoryCode}
                onChange={(e) => {
                  setCategoryCode(e.target.value);
                  setBreedTypeCode("");
                  setStageCode("");
                }}
                className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
              >
                {categories.filter((c) => c.active).map((c) => (
                  <option key={c.code} value={c.code}>
                    {localizedLabel(c, locale)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="product-breed-type">{t("app.animalBreedTypeLabel")}</Label>
              <select
                id="product-breed-type"
                value={breedTypeCode}
                onChange={(e) => setBreedTypeCode(e.target.value)}
                className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
              >
                <option value="">—</option>
                {breedTypesForCategory.map((b) => (
                  <option key={b.code} value={b.code}>
                    {localizedLabel(b, locale)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="product-stage">{t("app.animalStageLabel")}</Label>
              <select
                id="product-stage"
                value={stageCode}
                onChange={(e) => setStageCode(e.target.value)}
                className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
              >
                <option value="">—</option>
                {stagesForCategory.map((s) => (
                  <option key={s.code} value={s.code}>
                    {localizedLabel(s, locale)}
                  </option>
                ))}
              </select>
              {stagesForCategory.length === 0 && <p className="text-xs text-foreground/60">{t("app.animalStageNoneNote")}</p>}
            </div>
            {formError && <p className="text-sm text-status-error">{formError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
            <Button onClick={handleSave} disabled={isPending}>
              {t("buttonsAndActions.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={toggleTarget !== null}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={toggleTarget?.active ? t("app.deactivateProductLabel") : t("app.activateProductLabel")}
        description={toggleTarget?.name ?? ""}
        confirmLabel={t("buttonsAndActions.confirm")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={handleToggleActive}
        confirming={isPending}
      />
    </div>
  );
}
