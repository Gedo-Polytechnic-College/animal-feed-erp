import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * C9: a non-admin composer must address their message to Main Admin's
 * profile id, but profiles_select_own (0001) only lets a non-admin read
 * their own profile row -- there is no RLS path for them to look up
 * anyone else's id, including Main Admin's. get_main_admin_id (0088) is
 * a narrow, read-only SECURITY DEFINER function for exactly this, same
 * as every other cross-role need in this phase.
 */
export async function getMainAdminId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_main_admin_id");
  return data ?? null;
}
