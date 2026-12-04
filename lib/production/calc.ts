/**
 * Pure helpers mirroring save_batch's own math (0045), so P-06 can show the
 * formula guide, live variance and bags-expected before a round trip to the
 * database, and so both sides are tested the same way.
 */

/** The formula guide in kg for one ingredient (P-06: "bags planned x 50 x %"). */
export function expectedKg(bagsPlanned: number, inclusionPercent: number): number {
  return (inclusionPercent / 100) * bagsPlanned * 50;
}

export function variancePercent(actualKg: number, expectedKgValue: number): number {
  if (expectedKgValue === 0) return 0;
  return (Math.abs(actualKg - expectedKgValue) / expectedKgValue) * 100;
}

/** Q14: strictly over the limit -- exactly at the limit still completes normally. */
export function isOutOfVariance(actualKg: number, expectedKgValue: number, limitPercent: number): boolean {
  return variancePercent(actualKg, expectedKgValue) > limitPercent;
}

/** Q15: "batch kg" = the actual kg used, not the originally planned bags. */
export function bagsExpectedFromActualKg(totalActualKg: number): number {
  return Math.round((totalActualKg / 50) * 1000) / 1000;
}
