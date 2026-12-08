"use server";

import { requireRole } from "@/lib/auth/require-role";
import {
  sendMessageSchema,
  markMessageReadSchema,
  type SendMessageFormValues,
  type MarkMessageReadFormValues,
} from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** C9: Users 1-4 and Main Admin may message; the auditor is never a
 * sender (send_message, 0083, rejects it at the role check too). */
const MESSAGING_ROLES = ["seller", "production", "formula", "management", "main_admin"] as const;

export async function sendMessage(input: SendMessageFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = sendMessageSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole([...MESSAGING_ROLES]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("send_message", {
    p_body: v.body,
    p_recipient_ids: v.recipient_ids,
    p_parent_message_id: v.parent_message_id ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

export async function markMessageRead(input: MarkMessageReadFormValues): Promise<ActionResult> {
  const parsed = markMessageReadSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole([...MESSAGING_ROLES]);

  const { error } = await supabase.rpc("mark_message_read", { p_message_id: parsed.data.message_id });
  if (error) return { error: error.message };
  return { ok: true };
}
