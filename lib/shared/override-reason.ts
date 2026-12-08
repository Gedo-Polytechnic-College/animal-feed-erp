import { z } from "zod";

/** Shared by every approval dialog that supports an Admin override
 * (purchase approval, price-proposal decision, formula-version approval,
 * void decision). Format/length only -- whether a blank reason is
 * actually required is context-dependent (self-approval vs. not) and
 * stays with each caller; each database function rejects a blank
 * reason independently in the case where it is required (pgTAP 040). */
export const overrideReasonSchema = z.string().trim().max(2000).optional().nullable();
