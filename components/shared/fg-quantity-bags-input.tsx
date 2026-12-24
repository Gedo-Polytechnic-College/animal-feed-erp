"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { QuantityUnit } from "@/lib/supabase/types";
import { convertQuantity, formatQuantityNumber, otherUnit } from "@/lib/units/quantity";

/**
 * A finished-goods quantity input that accepts either kg or bags, always
 * resolving to `bags` -- the unit every FG RPC this component feeds
 * (save_sale, create_customer_order, send_transfer, save_batch,
 * record_opening_stock) already stores and expects, unchanged
 * (docs/proposals/stages-and-kg.md, part 2). No server-side change: the
 * conversion is a client-side convenience only.
 *
 * Fractional bags always resolve immediately -- bags are opened and
 * sold/transferred partially, not just produced or counted that way
 * (docs/proposals/partial-bags.md, which reverses the earlier
 * whole-bag-only rule this component used to enforce for Sales/Orders/
 * Transfers-send). Whether the resolved amount needs a
 * confirm-before-submit step (a non-whole bag count) is decided by the
 * caller, via `isWholeBags` on the value this reports -- this component
 * only ever reports a number or null, never blocks entry itself.
 *
 * `minKg` rejects (resolves to null, with an inline message) any
 * nonzero amount below it -- e.g. 1 for Sales/Orders/Transfers' minimum
 * order. Omit it where no floor applies (Production batch output,
 * Opening stock), where a 0-bags/0-kg value is itself a real,
 * submittable value (e.g. a total-loss batch), not "too small".
 */
export function FgQuantityBagsInput({
  idPrefix,
  quantityId,
  label,
  packKg,
  minKg,
  onBagsChange,
}: {
  idPrefix: string;
  /** Overrides the quantity input's id (defaults to `${idPrefix}-quantity`) -- for a field whose pre-existing id a caller must keep. */
  quantityId?: string;
  label: string;
  packKg: number;
  minKg?: number;
  onBagsChange: (bags: number | null) => void;
}) {
  const t = useTranslations();
  const [entered, setEntered] = useState("");
  const [unit, setUnit] = useState<QuantityUnit>("bags");
  const resolvedQuantityId = quantityId ?? `${idPrefix}-quantity`;

  const parsed = Number(entered);
  // >= 0, not > 0: a 0-bags/0-kg batch output (e.g. a total-loss batch)
  // is a real, submittable value, not "nothing entered yet".
  const hasValue = entered !== "" && Number.isFinite(parsed) && parsed >= 0;
  const converted = hasValue ? convertQuantity(parsed, unit, packKg) : null;
  const belowMinimum = hasValue && converted !== null && minKg !== undefined && converted.kg > 0 && converted.kg < minKg;
  const resolvedBags = hasValue && converted !== null && !belowMinimum ? converted.bags : null;

  // onBagsChange is often a fresh inline closure on every parent render
  // (e.g. `(bags) => updateLine(i, { bags_sent: bags })`) -- putting it in
  // the deps array re-fires this effect every render even when nothing the
  // user did changed, and each firing updates the parent's state, which
  // renders a new closure, which fires again: an infinite loop (caught via
  // CI e2e timeouts on the Sales/Transfers forms that pass such a closure).
  // A ref always calls the latest callback without making it a dep.
  const onBagsChangeRef = useRef(onBagsChange);
  useEffect(() => {
    onBagsChangeRef.current = onBagsChange;
  });
  useEffect(() => {
    onBagsChangeRef.current(resolvedBags);
  }, [resolvedBags]);

  const other = otherUnit(unit);

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={resolvedQuantityId}>{label} <span aria-hidden>*</span></Label>
      <div className="flex gap-2">
        <Input
          id={resolvedQuantityId}
          type="number"
          min="0"
          step="0.001"
          value={entered}
          onChange={(e) => setEntered(e.target.value)}
          className="flex-1"
        />
        <select
          id={`${idPrefix}-unit`}
          aria-label={t("app.quantityUnitLabel")}
          value={unit}
          onChange={(e) => setUnit(e.target.value as QuantityUnit)}
          className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
        >
          <option value="kg">{t("app.unitKg")}</option>
          <option value="bags">{t("app.unitBags")}</option>
        </select>
      </div>

      {belowMinimum && minKg !== undefined && (
        <p className="text-xs text-status-error">
          {t("app.belowMinimumOrderLabel", { minKg: formatQuantityNumber(minKg) })}
        </p>
      )}

      {resolvedBags !== null && converted && (
        <p className="text-xs text-foreground/60">
          {t("app.quantityEqualsLabel", {
            primary: formatQuantityNumber(parsed),
            primaryUnit: unit === "kg" ? t("app.unitKg") : t("app.unitBags"),
            secondary: formatQuantityNumber(other === "kg" ? converted.kg : converted.bags),
            secondaryUnit: other === "kg" ? t("app.unitKg") : t("app.unitBags"),
          })}
        </p>
      )}
    </div>
  );
}
