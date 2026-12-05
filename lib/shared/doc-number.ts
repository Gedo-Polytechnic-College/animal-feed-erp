/** Phase 4.1: S-0001, P-0001, T-0001 -- pads to 4 digits, grows past it naturally. */
export function formatDocNumber(prefix: "S" | "P" | "T", n: number): string {
  return `${prefix}-${String(n).padStart(4, "0")}`;
}
