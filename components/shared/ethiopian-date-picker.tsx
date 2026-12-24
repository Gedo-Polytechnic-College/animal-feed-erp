"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  type EthiopianDate,
  ETHIOPIAN_MONTH_NAMES_EN,
  ETHIOPIAN_MONTH_NAMES_OM,
  daysInEthiopianMonth,
  formatEthiopianDate,
  toEthiopian,
  toGregorian,
} from "@/lib/ethiopian-calendar";
import { formatDate, getAddisTodayLocalDate } from "@/lib/i18n/format-date";
import { checkTransactionDate } from "@/lib/shared/transaction-date";

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * docs/proposals/dates-ethiopian-calendar.md 2.1/2.3/2.4: a calendar-grid
 * widget on top of lib/ethiopian-calendar, resolving to a plain Gregorian
 * ISO date string -- no storage change. `mode: "backdate"` mirrors
 * validate_transaction_date (future always disabled; a past day beyond
 * maxBackdateDays disabled; any other past day selectable but shows an
 * inline reason field). `mode: "future-only"` mirrors create_customer_order's
 * opposite rule (past days disabled, no reason field at all).
 */
export function EthiopianDatePicker({
  id,
  value,
  onChange,
  language,
  mode,
  maxBackdateDays = 30,
  reason = "",
  onReasonChange,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  language: string;
  mode: "backdate" | "future-only";
  maxBackdateDays?: number;
  reason?: string;
  onReasonChange?: (reason: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const today = getAddisTodayLocalDate();
  const selected = value ? new Date(value) : today;
  const [viewYear, setViewYear] = useState(() => toEthiopian(selected).year);
  const [viewMonth, setViewMonth] = useState(() => toEthiopian(selected).month);

  const monthNames = language === "om" ? ETHIOPIAN_MONTH_NAMES_OM : ETHIOPIAN_MONTH_NAMES_EN;
  const daysInMonth = daysInEthiopianMonth(viewYear, viewMonth);
  const selectedEthiopian = value ? toEthiopian(selected) : null;

  const dateCheck = value ? checkTransactionDate(selected, reason, { today, maxBackdateDays }) : null;
  const showReasonField =
    mode === "backdate" && dateCheck !== null && !dateCheck.ok && dateCheck.error === "reason_required";
  const isTooFarBack = mode === "backdate" && dateCheck !== null && !dateCheck.ok && dateCheck.error === "too_far_back";

  function isDayDisabled(day: number): boolean {
    const candidate = toGregorian({ year: viewYear, month: viewMonth, day });
    const candidateDaysBack = Math.round(
      (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - candidate.getTime()) /
        (24 * 60 * 60 * 1000),
    );
    if (mode === "future-only") return candidateDaysBack > 0;
    if (candidateDaysBack < 0) return true;
    return candidateDaysBack > maxBackdateDays;
  }

  function selectDay(day: number) {
    const gregorian = toGregorian({ year: viewYear, month: viewMonth, day });
    onChange(toIsoDate(gregorian));
    setOpen(false);
  }

  function goToPrevMonth() {
    if (viewMonth === 1) {
      setViewYear(viewYear - 1);
      setViewMonth(13);
    } else {
      setViewMonth(viewMonth - 1);
    }
  }

  function goToNextMonth() {
    if (viewMonth === 13) {
      setViewYear(viewYear + 1);
      setViewMonth(1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Dialog open={open} onOpenChange={setOpen}>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          {value
            ? `${formatDate(selected, language)} (${formatEthiopianDate(selectedEthiopian as EthiopianDate, language === "om" ? "om" : "en")})`
            : t("app.datePickerSelectDate")}
        </Button>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center justify-between gap-2">
                <Button type="button" variant="outline" onClick={goToPrevMonth} aria-label={t("app.datePickerPrevMonth")}>
                  ‹
                </Button>
                <span>
                  {monthNames[viewMonth - 1]} {viewYear}
                </span>
                <Button type="button" variant="outline" onClick={goToNextMonth} aria-label={t("app.datePickerNextMonth")}>
                  ›
                </Button>
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const isSelected =
                selectedEthiopian?.year === viewYear &&
                selectedEthiopian?.month === viewMonth &&
                selectedEthiopian?.day === day;
              return (
                <Button
                  key={day}
                  type="button"
                  variant={isSelected ? "default" : "outline"}
                  disabled={isDayDisabled(day)}
                  onClick={() => selectDay(day)}
                  className="h-9 w-9 p-0"
                >
                  {day}
                </Button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {showReasonField && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id ?? "ethiopian-date"}-backdate-reason`}>
            {t("app.datePickerBackdateReasonLabel")}
          </Label>
          <textarea
            id={`${id ?? "ethiopian-date"}-backdate-reason`}
            value={reason}
            onChange={(e) => onReasonChange?.(e.target.value)}
            rows={2}
            placeholder={t("app.datePickerBackdateReasonPlaceholder")}
            className="rounded-md border border-border bg-surface p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>
      )}
      {isTooFarBack && (
        <p className="text-sm text-destructive">
          {t("app.datePickerTooFarBack", { days: maxBackdateDays })}
        </p>
      )}
    </div>
  );
}
