/**
 * Pure helpers mirroring approve_version's own total check (0041), so the
 * builder (F-06/F-08) can show the live total and disable Approve before a
 * round trip to the database, and so both sides are tested the same way.
 */
export function sumInclusionPercent(lines: { inclusion_percent: number }[]): number {
  return Math.round(lines.reduce((sum, l) => sum + l.inclusion_percent, 0) * 1000) / 1000;
}

/** C5: exactly 100.000%, not "close enough". */
export function isFormulaTotalValid(lines: { inclusion_percent: number }[]): boolean {
  return sumInclusionPercent(lines) === 100;
}
