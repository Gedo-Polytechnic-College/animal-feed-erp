/**
 * Pure helpers mirroring save_batch's own math (0045, generalized to a
 * per-product bag weight by 0130), so P-06 can show the formula guide,
 * live variance, bags-expected and output loss before a round trip to
 * the database, and so both sides are tested the same way.
 */

/** The formula guide in kg for one ingredient (P-06: "bags planned x bag weight x %"). */
export function expectedKg(bagsPlanned: number, inclusionPercent: number, bagWeightKg: number): number {
  return (inclusionPercent / 100) * bagsPlanned * bagWeightKg;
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
export function bagsExpectedFromActualKg(totalActualKg: number, bagWeightKg: number): number {
  return Math.round((totalActualKg / bagWeightKg) * 1000) / 1000;
}

/** Phase 7A item 2: bags_produced * bag weight + any partial-bag leftover. */
export function outputKg(bagsProduced: number, bagWeightKg: number, leftoverKg: number): number {
  return bagsProduced * bagWeightKg + leftoverKg;
}

/** Input kg minus output kg. Not clamped to zero -- measurement slack can make this negative. */
export function lossKg(totalActualKg: number, outputKgValue: number): number {
  return totalActualKg - outputKgValue;
}

export function lossPercent(lossKgValue: number, totalActualKg: number): number {
  if (totalActualKg === 0) return 0;
  return (lossKgValue / totalActualKg) * 100;
}

/** Warning only, mirrors isOutOfVariance -- strictly over the limit. */
export function isOverNormalLoss(lossPercentValue: number, limitPercent: number): boolean {
  return lossPercentValue > limitPercent;
}
