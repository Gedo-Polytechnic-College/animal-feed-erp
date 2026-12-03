import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/types";
import { mapSettingsRows, type AppSettings } from "./settings-map";

export type { AppSettings };

/** Reads the settings table and shapes it into the approved values (section 16). */
export async function getAppSettings(
  supabase: SupabaseClient<Database>,
): Promise<AppSettings> {
  const { data, error } = await supabase.from("settings").select("key, value");
  if (error) throw error;
  return mapSettingsRows(data);
}
