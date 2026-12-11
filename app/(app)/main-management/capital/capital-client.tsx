"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { recordCapitalMovement } from "@/lib/finance/actions";
import type { CapitalMovement, CapitalMovementType } from "@/lib/supabase/types";

const MOVEMENT_TYPES: CapitalMovementType[] = ["contribution", "withdrawal", "loan"];
const TYPE_KEY: Record<CapitalMovementType, string> = {
  contribution: "app.capitalMovementTypeContribution",
  withdrawal: "app.capitalMovementTypeWithdrawal",
  loan: "app.capitalMovementTypeLoan",
};

export function CapitalClient({ movements }: { movements: CapitalMovement[] }) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [movementType, setMovementType] = useState<CapitalMovementType>(MOVEMENT_TYPES[0]);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleRecord() {
    setError(null);
    startTransition(async () => {
      const result = await recordCapitalMovement(movementType, Number(amount), date, note || null);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setAmount("");
      setNote("");
      toast({ title: t("app.capitalMovementRecorded") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("app.capitalFormTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="capital-type">{t("app.capitalMovementTypeLabel")} <span aria-hidden>*</span></Label>
            <select
              id="capital-type"
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as CapitalMovementType)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {MOVEMENT_TYPES.map((m) => (
                <option key={m} value={m}>{t(TYPE_KEY[m])}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="capital-amount">{t("app.amountLabel")} <span aria-hidden>*</span></Label>
            <Input id="capital-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="capital-date">{t("formLabels.date")} <span aria-hidden>*</span></Label>
            <Input id="capital-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="capital-note">{t("formLabels.notes")}</Label>
            <Input id="capital-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2">
            <Button onClick={handleRecord} disabled={isPending || !amount}>{t("app.recordButton")}</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("app.capitalHistoryTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {movements.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noTransactionsYet")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("app.capitalMovementTypeLabel")}</TableHead>
                  <TableHead>{t("app.amountLabel")}</TableHead>
                  <TableHead>{t("formLabels.notes")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>{m.movement_date}</TableCell>
                    <TableCell>{t(TYPE_KEY[m.movement_type])}</TableCell>
                    <TableCell>{m.amount}</TableCell>
                    <TableCell>{m.note ?? ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
