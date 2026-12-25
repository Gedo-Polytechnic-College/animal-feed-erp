import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Notification, UserRole } from "@/lib/supabase/types";

/**
 * A notification's reference_type/reference_id names the row that
 * changed, not the screen that shows it. void_requests and returns need
 * one extra hop to the sale they belong to -- the same hop
 * lib/main-admin/waiting.ts's own href mapping makes -- so a
 * notification and its "Waiting for me" entry always land on the same
 * screen. A 'message' notification's reference_id is whichever message
 * was just sent (the root, or Main Admin's reply); everyone else's own
 * conversation is the single flat feed at /messages, so only Main
 * Admin's per-thread page needs the reply resolved back to its root.
 */
export async function resolveNotificationHrefs(
  supabase: Awaited<ReturnType<typeof createClient>>,
  notifications: Notification[],
  viewerRole: UserRole,
): Promise<Map<string, string>> {
  const hrefByNotificationId = new Map<string, string>();

  const messageIds = notifications.filter((n) => n.reference_type === "messages").map((n) => n.reference_id);
  const voidRequestIds = notifications.filter((n) => n.reference_type === "void_requests").map((n) => n.reference_id);
  const returnIds = notifications.filter((n) => n.reference_type === "returns").map((n) => n.reference_id);

  const rootIdByMessageId = new Map<string, string>();
  if (viewerRole === "main_admin" && messageIds.length > 0) {
    const { data } = await supabase.from("messages").select("id, parent_message_id").in("id", messageIds);
    for (const m of data ?? []) rootIdByMessageId.set(m.id, m.parent_message_id ?? m.id);
  }

  const saleIdByVoidRequestId = new Map<string, string>();
  if (voidRequestIds.length > 0) {
    const { data } = await supabase.from("void_requests").select("id, sale_id").in("id", voidRequestIds);
    for (const v of data ?? []) saleIdByVoidRequestId.set(v.id, v.sale_id);
  }

  const saleIdByReturnId = new Map<string, string>();
  if (returnIds.length > 0) {
    const { data } = await supabase
      .from("returns")
      .select("id, void_requests ( sale_id )")
      .in("id", returnIds);
    for (const r of data ?? []) {
      const saleId = (r as unknown as { void_requests: { sale_id: string } | null }).void_requests?.sale_id;
      if (saleId) saleIdByReturnId.set(r.id, saleId);
    }
  }

  for (const n of notifications) {
    let href: string;
    switch (n.reference_type) {
      case "messages":
        href = viewerRole === "main_admin" ? `/messages/${rootIdByMessageId.get(n.reference_id) ?? n.reference_id}` : "/messages";
        break;
      case "purchases":
        href = `/purchases/${n.reference_id}`;
        break;
      case "price_proposals":
        // waiting_for_me only ever goes to Main Admin, for whom
        // /main-management/prices and /prices are the same screen either
        // way; request_decided can also go to Management, who only has
        // /prices in their own nav.
        href = n.type === "request_decided" ? "/prices" : "/main-management/prices";
        break;
      case "void_requests": {
        const saleId = saleIdByVoidRequestId.get(n.reference_id);
        href = saleId ? `/sales/${saleId}` : "/sales";
        break;
      }
      case "stock_adjustments":
        // Same split as price_proposals: the waiting-for-me queue is
        // Main-Admin-only, but the original requester (Seller or
        // Production) can't reach /main-management/stock-resolution.
        href = n.type === "request_decided" ? "/stock-adjustments" : "/main-management/stock-resolution";
        break;
      case "wastage_records":
        href = "/wastage";
        break;
      case "batches":
        href = `/production/batches/${n.reference_id}`;
        break;
      case "returns": {
        const saleId = saleIdByReturnId.get(n.reference_id);
        href = saleId ? `/sales/${saleId}` : "/sales";
        break;
      }
      case "raw_materials":
        href = "/raw-materials/stock";
        break;
      default:
        href = "/notifications";
    }
    hrefByNotificationId.set(n.id, href);
  }

  return hrefByNotificationId;
}
