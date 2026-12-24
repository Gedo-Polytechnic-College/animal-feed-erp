import { formatDate } from "@/lib/i18n/format-date";
import { formatEthiopianDate, toEthiopian } from "@/lib/ethiopian-calendar";

/**
 * docs/proposals/dates-ethiopian-calendar.md 2.2: wraps a stored
 * (Gregorian) date and shows both calendars, e.g.
 * "Dec 24, 2026 (Tahsas 15, 2019)" -- no storage change.
 */
export function EthiopianDateDisplay({
  value,
  language,
}: {
  value: string | Date;
  language: string;
}) {
  const date = typeof value === "string" ? new Date(value) : value;
  const gregorian = formatDate(date, language);
  const ethiopian = formatEthiopianDate(toEthiopian(date), language === "om" ? "om" : "en");
  return (
    <span>
      {gregorian} ({ethiopian})
    </span>
  );
}
