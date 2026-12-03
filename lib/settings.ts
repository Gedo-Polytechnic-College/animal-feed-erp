import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/types";
import type { PasswordPolicy } from "./auth/validators";

export interface AppSettings {
  maxFailedAttempts: number;
  lockoutMinutes: number;
  idleTimeoutMinutes: number;
  passwordResetLinkValidMinutes: number;
  temporaryCredentialExpiryMinutes: number;
  passwordPolicy: PasswordPolicy;
  fiscalYearStartMonth: number | null;
  fiscalYearStartDay: number | null;
}

/** Reads the settings table and shapes it into the approved values (section 16). */
export async function getAppSettings(
  supabase: SupabaseClient<Database>,
): Promise<AppSettings> {
  const { data, error } = await supabase.from("settings").select("key, value");
  if (error) throw error;

  const byKey = new Map(data.map((row) => [row.key, row.value]));
  const num = (key: string, fallback: number) => {
    const v = byKey.get(key);
    return typeof v === "number" ? v : fallback;
  };
  const bool = (key: string, fallback: boolean) => {
    const v = byKey.get(key);
    return typeof v === "boolean" ? v : fallback;
  };

  return {
    maxFailedAttempts: num("sign_in.max_failed_attempts", 3),
    lockoutMinutes: num("sign_in.lockout_minutes", 30),
    idleTimeoutMinutes: num("session.idle_timeout_minutes", 15),
    passwordResetLinkValidMinutes: num("password_reset.link_valid_minutes", 15),
    temporaryCredentialExpiryMinutes: num("temporary_credential.expiry_minutes", 60),
    passwordPolicy: {
      minLength: num("password.min_length", 8),
      requireNumber: bool("password.require_number", true),
    },
    fiscalYearStartMonth: (byKey.get("fiscal_year.start_month") as number | null) ?? null,
    fiscalYearStartDay: (byKey.get("fiscal_year.start_day") as number | null) ?? null,
  };
}
