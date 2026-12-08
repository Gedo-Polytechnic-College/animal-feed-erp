"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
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
import { EmptyState } from "@/components/states/empty-state";
import { useToast } from "@/hooks/use-toast";
import { createSupplier } from "@/lib/suppliers/actions";
import type { Supplier } from "@/lib/supabase/types";

export function SuppliersClient({
  suppliers,
  canCreateSupplier,
}: {
  suppliers: Supplier[];
  canCreateSupplier: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [town, setTown] = useState("");
  const [kebele, setKebele] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return suppliers.filter((s) => {
      if (search.trim() && !s.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
      if (locationFilter.trim() && !(s.town ?? "").toLowerCase().includes(locationFilter.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [suppliers, search, locationFilter]);

  function openAdd() {
    setName("");
    setPhone("");
    setTown("");
    setKebele("");
    setContactPerson("");
    setFormError(null);
    setFormOpen(true);
  }

  function handleSave() {
    startTransition(async () => {
      const result = await createSupplier({
        name,
        phone: phone || undefined,
        town: town || undefined,
        kebele: kebele || undefined,
        contact_person: contactPerson || undefined,
      });
      if ("error" in result) {
        setFormError(result.error);
        return;
      }
      setFormOpen(false);
      toast({ title: t("buttonsAndActions.save") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder={t("navigationGeneral.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <Input
          placeholder={t("formLabels.townLocation")}
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="max-w-xs"
        />
        {canCreateSupplier && (
          <Button className="ml-auto" onClick={openAdd}>
            {t("app.addSupplier")}
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={t("app.noSuppliersYet")}
          actionLabel={canCreateSupplier ? t("app.addSupplier") : undefined}
          onAction={canCreateSupplier ? openAdd : undefined}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.supplier")}</TableHead>
              <TableHead>{t("formLabels.phone")}</TableHead>
              <TableHead>{t("formLabels.townLocation")}</TableHead>
              <TableHead>{t("statusLabels.active")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((supplier) => (
              <TableRow key={supplier.id}>
                <TableCell>{supplier.name}</TableCell>
                <TableCell>{supplier.phone ?? "—"}</TableCell>
                <TableCell>{supplier.town ?? "—"}</TableCell>
                <TableCell>
                  <Badge status={supplier.active ? "approved" : "neutral"}>
                    {supplier.active ? t("statusLabels.active") : t("statusLabels.inactive")}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/suppliers/${supplier.id}`} className="text-primary underline-offset-4 hover:underline">
                    {t("buttonsAndActions.viewDetails")}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.addSupplier")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="supplier-name">{t("formLabels.supplier")}</Label>
              <Input id="supplier-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="supplier-phone">{t("formLabels.phone")}</Label>
              <Input id="supplier-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+2519XXXXXXXX" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="supplier-town">{t("formLabels.townLocation")}</Label>
              <Input id="supplier-town" value={town} onChange={(e) => setTown(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="supplier-kebele">{t("formLabels.kebeleOrAddress")}</Label>
              <Input id="supplier-kebele" value={kebele} onChange={(e) => setKebele(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="supplier-contact">{t("app.contactPerson")}</Label>
              <Input id="supplier-contact" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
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
    </div>
  );
}
