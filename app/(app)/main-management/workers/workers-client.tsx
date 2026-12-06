"use client";

import { useMemo, useState, useTransition } from "react";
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
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { createWorker, setWorkerActive, updateWorker } from "@/lib/workers/actions";
import type { Worker } from "@/lib/supabase/types";

export function WorkersClient({
  workers,
  canWrite,
  presentIds,
}: {
  workers: Worker[];
  canWrite: boolean;
  presentIds: string[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Worker | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Worker | null>(null);

  const filtered = useMemo(() => {
    return workers.filter((w) => {
      if (statusFilter === "active" && !w.active) return false;
      if (statusFilter === "inactive" && w.active) return false;
      if (search.trim() && !w.full_name.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [workers, search, statusFilter]);

  function openAdd() {
    setEditing(null);
    setFullName("");
    setPhone("");
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(worker: Worker) {
    setEditing(worker);
    setFullName(worker.full_name);
    setPhone(worker.phone ?? "");
    setFormError(null);
    setFormOpen(true);
  }

  function handleSave() {
    startTransition(async () => {
      const input = { full_name: fullName, phone: phone || undefined };
      const result = editing
        ? await updateWorker(editing.id, input)
        : await createWorker(input);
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
      const result = await setWorkerActive(toggleTarget.id, !toggleTarget.active);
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
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder={t("navigationGeneral.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
        >
          <option value="all">{t("dashboardAndReports.all")}</option>
          <option value="active">{t("statusLabels.active")}</option>
          <option value="inactive">{t("statusLabels.inactive")}</option>
        </select>
        {canWrite && (
          <Button className="ml-auto" onClick={openAdd}>
            {t("app.addWorker")}
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={t("app.noWorkersYet")} actionLabel={canWrite ? t("app.addWorker") : undefined} onAction={canWrite ? openAdd : undefined} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.fullName")}</TableHead>
              <TableHead>{t("formLabels.phone")}</TableHead>
              <TableHead>{t("statusLabels.active")}</TableHead>
              <TableHead>{t("menuProduction.todaysWorkers")}</TableHead>
              {canWrite && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((worker) => (
              <TableRow key={worker.id}>
                <TableCell>{worker.full_name}</TableCell>
                <TableCell>{worker.phone ?? "—"}</TableCell>
                <TableCell>
                  <Badge status={worker.active ? "approved" : "neutral"}>
                    {worker.active ? t("statusLabels.active") : t("statusLabels.inactive")}
                  </Badge>
                </TableCell>
                <TableCell>
                  {presentIds.includes(worker.id) && <Badge status="approved">{t("statusLabels.active")}</Badge>}
                </TableCell>
                {canWrite && (
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEdit(worker)}>
                        {t("buttonsAndActions.edit")}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setToggleTarget(worker)}>
                        {worker.active ? t("app.deactivateAccount") : t("app.activateAccount")}
                      </Button>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? t("app.editWorker") : t("app.addWorker")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="worker-name">{t("formLabels.fullName")}</Label>
              <Input id="worker-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="worker-phone">{t("formLabels.phone")}</Label>
              <Input
                id="worker-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+2519XXXXXXXX"
              />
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
        title={toggleTarget?.active ? t("app.deactivateAccount") : t("app.activateAccount")}
        description={toggleTarget?.full_name ?? ""}
        confirmLabel={t("buttonsAndActions.confirm")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={handleToggleActive}
        confirming={isPending}
      />
    </div>
  );
}
