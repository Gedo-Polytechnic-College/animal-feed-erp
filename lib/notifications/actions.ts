"use server";

import { z } from "zod";
import { requireRole } from "@/lib/auth/require-role";

type ActionResult<T = { ok: true }> = { error: string } | T;

const markNotificationReadSchema = z.object({
  notification_id: z.string().uuid(),
});

/** /notifications is a universal page (nav-config.ts) and
 * mark_notification_read (0083) only requires a non-null role, same as
 * every other role -- it is a no-op for a notification that isn't the
 * caller's own, never an error. */
export async function markNotificationRead(input: { notification_id: string }): Promise<ActionResult> {
  const parsed = markNotificationReadSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["seller", "production", "formula", "management", "main_admin", "auditor"]);

  const { error } = await supabase.rpc("mark_notification_read", {
    p_notification_id: parsed.data.notification_id,
  });
  if (error) return { error: error.message };
  return { ok: true };
}
