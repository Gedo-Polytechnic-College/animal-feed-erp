import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Profile, UserRole } from "@/lib/supabase/types";

/**
 * Server-action-layer role check (spec section 6: menu, server action,
 * then RLS -- each independently). Mirrors the allowed-roles list each
 * table's RLS policies use, so a rejection here and a rejection at the
 * database always agree.
 */
export async function requireRole(allowed: UserRole[]): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  profile: Profile;
}> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Not authenticated");

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", auth.user.id)
    .single();
  if (!profile || !allowed.includes(profile.role)) {
    throw new Error("Forbidden");
  }
  return { supabase, profile: profile as Profile };
}
