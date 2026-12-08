import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Message } from "@/lib/supabase/types";

export type ThreadSummary = {
  rootId: string;
  senderId: string;
  senderName: string;
  recipientNames: string[];
  preview: string;
  lastAt: string;
  unread: boolean;
};

/**
 * Main Admin's /messages is a list of every root message (messages_select
 * lets main_admin see all of them, by design -- C9 makes Main Admin the
 * messaging hub). Every other role only ever has one conversation (with
 * Main Admin), shown as a flat feed instead -- see page.tsx, which never
 * calls this. "unread" and "preview" are approximated from the root
 * message and Main Admin's own unread recipient rows, not a full
 * latest-reply scan, to keep this to a handful of batched queries.
 */
export async function getThreadsForMainAdmin(
  supabase: Awaited<ReturnType<typeof createClient>>,
  myId: string,
): Promise<ThreadSummary[]> {
  const { data: roots } = await supabase
    .from("messages")
    .select("*")
    .is("parent_message_id", null)
    .order("created_at", { ascending: false });
  const rootRows = (roots ?? []) as Message[];
  if (rootRows.length === 0) return [];

  const rootIds = rootRows.map((r) => r.id);

  const [{ data: unreadRows }, { data: recipientRows }] = await Promise.all([
    supabase
      .from("message_recipients")
      .select("message_id, messages ( parent_message_id )")
      .eq("recipient_id", myId)
      .is("read_at", null),
    supabase.from("message_recipients").select("message_id, recipient_id").in("message_id", rootIds),
  ]);

  const unreadRootIds = new Set<string>();
  for (const row of unreadRows ?? []) {
    const parent = (row as unknown as { messages: { parent_message_id: string | null } | null }).messages
      ?.parent_message_id;
    unreadRootIds.add(parent ?? row.message_id);
  }

  const recipientIdsByRoot = new Map<string, string[]>();
  for (const row of recipientRows ?? []) {
    const list = recipientIdsByRoot.get(row.message_id) ?? [];
    list.push(row.recipient_id);
    recipientIdsByRoot.set(row.message_id, list);
  }

  const participantIds = Array.from(
    new Set([...rootRows.map((r) => r.sender_id), ...Array.from(recipientIdsByRoot.values()).flat()]),
  );
  const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", participantIds);
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));

  return rootRows.map((r) => ({
    rootId: r.id,
    senderId: r.sender_id,
    senderName: nameById.get(r.sender_id) ?? r.sender_id,
    recipientNames: (recipientIdsByRoot.get(r.id) ?? []).map((id) => nameById.get(id) ?? id),
    preview: r.body,
    lastAt: r.created_at,
    unread: unreadRootIds.has(r.id),
  }));
}

export type ThreadMessage = Message & { senderName: string; recipientIds: string[]; recipientNames: string[] };

/** The root plus its direct replies only (single-level -- Main Admin's
 * reply box always targets the root, never a reply-to-a-reply). */
export async function getThreadDetail(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rootId: string,
): Promise<ThreadMessage[] | null> {
  const { data: root } = await supabase.from("messages").select("*").eq("id", rootId).is("parent_message_id", null).maybeSingle();
  if (!root) return null;

  const { data: replies } = await supabase
    .from("messages")
    .select("*")
    .eq("parent_message_id", rootId)
    .order("created_at", { ascending: true });

  const allMessages = [root as Message, ...((replies ?? []) as Message[])];
  const messageIds = allMessages.map((m) => m.id);

  const [{ data: recipientRows }, { data: profiles }] = await Promise.all([
    supabase.from("message_recipients").select("message_id, recipient_id").in("message_id", messageIds),
    (async () => {
      const senderIds = allMessages.map((m) => m.sender_id);
      return supabase.from("profiles").select("id, full_name").in("id", senderIds);
    })(),
  ]);

  const recipientIdsByMessage = new Map<string, string[]>();
  for (const row of recipientRows ?? []) {
    const list = recipientIdsByMessage.get(row.message_id) ?? [];
    list.push(row.recipient_id);
    recipientIdsByMessage.set(row.message_id, list);
  }

  const allRecipientIds = Array.from(recipientIdsByMessage.values()).flat();
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));
  if (allRecipientIds.some((id) => !nameById.has(id))) {
    const { data: extraProfiles } = await supabase.from("profiles").select("id, full_name").in("id", allRecipientIds);
    for (const p of extraProfiles ?? []) nameById.set(p.id, p.full_name);
  }

  return allMessages.map((m) => ({
    ...m,
    senderName: nameById.get(m.sender_id) ?? m.sender_id,
    recipientIds: recipientIdsByMessage.get(m.id) ?? [],
    recipientNames: (recipientIdsByMessage.get(m.id) ?? []).map((id) => nameById.get(id) ?? id),
  }));
}

export type FeedMessage = Message & { fromMe: boolean; unread: boolean };

/**
 * Users 1-4 only ever have one conversation (with Main Admin), so their
 * /messages is this single chronological feed -- every message they
 * sent plus every message they received -- rather than a thread list.
 */
export async function getMyFeed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  myId: string,
): Promise<FeedMessage[]> {
  const [{ data: sent }, { data: recipientRows }] = await Promise.all([
    supabase.from("messages").select("*").eq("sender_id", myId),
    supabase.from("message_recipients").select("read_at, messages ( * )").eq("recipient_id", myId),
  ]);

  const byId = new Map<string, FeedMessage>();
  for (const m of (sent ?? []) as Message[]) {
    byId.set(m.id, { ...m, fromMe: true, unread: false });
  }
  for (const row of recipientRows ?? []) {
    const message = (row as unknown as { read_at: string | null; messages: Message | null }).messages;
    if (!message) continue;
    byId.set(message.id, { ...message, fromMe: false, unread: row.read_at === null });
  }

  return Array.from(byId.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
}
