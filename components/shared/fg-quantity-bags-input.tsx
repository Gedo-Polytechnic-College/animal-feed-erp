"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { QuantityUnit } from "@/lib/supabase/types";
import { convertQuantity, formatQuantityNumber, isWholeBags, otherUnit, wholeBagQuickPicks } from "@/lib/units/quantity";

/**
 * A finished-goods quantity input that accepts either kg or bags, always
 * resolving to `bags` -- the unit every FG RPC this component feeds
 * (save_sale, create_customer_order, send_transfer, save_batch,
 * record_opening_stock) already stores and expects, unchanged
 * (docs/proposals/stages-and-kg.md, part 2). No server-side change: the
 * conversion is a client-side convenience only.
 *
 * allowFractionalBags=false (Sales, Customer Orders, Transfers-send):
 * a kg entry that doesn't land on a whole bag count never silently
 * resolves -- onBagsChange(null) until the user picks one of the two
 * whole-bag choices either side of it (a sealed bag can't be split).
 * allowFractionalBags=true (Production batch output, Opening stock):
 * resolves immediately, matching the partial-bag reality those two
 * screens already have (e.g. "leftover kg").
 */
export function FgQuantityBagsInput({
  idPrefix,
  quantityId,
  label,
  packKg,
  allowFractionalBags,
  onBagsChange,
}: {
  idPrefix: string;
  /** Overrides the quantity input's id (defaults to `${idPrefix}-quantity`) -- for a field whose pre-existing id a caller must keep. */
  quantityId?: string;
  label: string;
  packKg: number;
  allowFractionalBags: boolean;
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
  const blocked = hasValue && converted !== null && !allowFractionalBags && !isWholeBags(converted.bags);
  const resolvedBags = hasValue && converted !== null && !blocked ? (allowFractionalBags ? converted.bags : Math.round(converted.bags)) : null;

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

  function pickWholeBags(bags: number, kg: number) {
    setEntered(String(unit === "kg" ? kg : bags));
  }

  const other = otherUnit(unit);

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={resolvedQuantityId}>{label} <span aria-hidden>*</span></Label>
      <div className="flex gap-2">
        <Input
          id={resolvedQuantityId}
          type="number"
          min="0"
          step={allowFractionalBags ? "0.001" : "1"}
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

      {blocked && converted && (
        <div className="flex flex-col gap-1.5 rounded-md border border-status-error/40 bg-status-error/5 p-2">
          <p className="text-xs text-status-error">
            {t("app.notWholeNumberOfBagsLabel", { kg: formatQuantityNumber(converted.kg) })}
          </p>
          <div className="flex gap-2">
            {wholeBagQuickPicks(converted.bags, packKg).map((option) => (
              <Button
                key={option.bags}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => pickWholeBags(option.bags, option.kg)}
              >
                {t("app.wholeBagsOptionLabel", { bags: formatQuantityNumber(option.bags), kg: formatQuantityNumber(option.kg) })}
              </Button>
            ))}
          </div>
        </div>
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
