"use server";

import { z } from "zod";
import { requireRole } from "@/lib/auth/require-role";

type ActionResult<T = { ok: true }> = { error: string } | T;

const setDailyAttendanceSchema = z.object({
  date: z.string().min(1, "A date is required."),
  worker_ids: z.array(z.string().uuid()),
});

/** Phase 4.2 item 4: set_daily_attendance (0068). Replaces the whole
 * day's list -- calling it again for today is how Production corrects it. */
export async function setDailyAttendance(date: string, workerIds: string[]): Promise<ActionResult> {
  const parsed = setDailyAttendanceSchema.safeParse({ date, worker_ids: workerIds });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["production", "main_admin"]);
  const { error } = await supabase.rpc("set_daily_attendance", {
    p_date: parsed.data.date,
    p_worker_ids: parsed.data.worker_ids,
  });
  if (error) return { error: error.message };
  return { ok: true };
}
